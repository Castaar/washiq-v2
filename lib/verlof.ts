import type { Types } from 'mongoose';
import { Planning, User, Verlof, type AbsenceKind, type VerlofStatus } from '@/lib/models';
import { leavesOverlap } from '@/lib/leave-days';

// Leave: entered by a manager (approved right away) or requested by an employee or
// technician. A request is refused when a colleague already has approved leave then.

export interface VerlofItem {
  id: string;
  userId: string;
  userName: string;
  startDate: string;
  endDate: string;
  startTime: string; // HH:MM for leave of a few hours, '' for whole days
  endTime: string;
  note: string;
  kind: AbsenceKind;
  status: VerlofStatus;
  days: number | null; // set by the owner; null = counted automatically
}

// Only approved leave counts in the planning (records from before the status existed
// were all entered by a manager)
export const APPROVED = { status: { $nin: ['aangevraagd', 'geweigerd'] } };

// Leave only, not sickness or other absence (records from before the kind existed are leave)
export const LEAVE_ONLY = { kind: { $nin: ['ziek', 'afwezig'] } };

// Colleagues only see that someone is absent, never that they are sick. The note can hold a
// private reason: only for managers and the person themselves.
export function serializeVerlof(d: Record<string, unknown>, viewer: { userId: string; manager: boolean }): VerlofItem {
  const userId = (d.user_id as Types.ObjectId).toString();
  const kind = (d.kind as AbsenceKind) ?? 'verlof';
  return {
    id: (d._id as Types.ObjectId).toString(),
    userId,
    userName: (d.user_name as string) ?? '',
    startDate: (d.start_date as Date).toISOString().slice(0, 10),
    endDate: (d.end_date as Date).toISOString().slice(0, 10),
    startTime: (d.start_time as string) ?? '',
    endTime: (d.end_time as string) ?? '',
    note: viewer.manager || userId === viewer.userId ? ((d.note as string) ?? '') : '',
    kind: kind === 'ziek' && !viewer.manager && userId !== viewer.userId ? 'afwezig' : kind,
    status: (d.status as VerlofStatus) ?? 'goedgekeurd',
    days: viewer.manager || userId === viewer.userId ? ((d.days as number | null | undefined) ?? null) : null,
  };
}

// Everyone who shares at least one carwash with these sites
export async function colleagueIds(siteIds: string[]): Promise<string[]> {
  const users = await User.find({ site_ids: { $in: siteIds }, is_demo: { $ne: true } }).select('_id').lean();
  return users.map((u) => String(u._id));
}

export interface LeavePeriod { startDate: string; endDate: string; startTime: string; endTime: string }

const isoDay = (d: unknown) => (d as Date).toISOString().slice(0, 10);
const periodOf = (d: Record<string, unknown>): LeavePeriod => ({
  startDate: isoDay(d.start_date), endDate: isoDay(d.end_date), startTime: (d.start_time as string) ?? '', endTime: (d.end_time as string) ?? '',
});

// Leave matching the filter that overlaps the period (dates inclusive)
export async function leaveDuring(filter: Record<string, unknown>, period: LeavePeriod) {
  const docs = await Verlof.find({
    ...filter,
    start_date: { $lte: new Date(period.endDate) },
    end_date: { $gte: new Date(period.startDate) },
  }).sort({ start_date: 1 }).lean();
  return docs.filter((d) => leavesOverlap(periodOf(d as Record<string, unknown>), period));
}

// Approved leave of colleagues in that period
export async function overlappingLeave(userId: string, siteIds: string[], period: LeavePeriod) {
  return leaveDuring({
    ...APPROVED,
    ...LEAVE_ONLY,
    user_id: { $in: (await colleagueIds(siteIds)).filter((id) => id !== userId) },
  }, period);
}

// The shifts planned during a leave, at every carwash
export async function shiftsDuring(leave: Record<string, unknown>) {
  const { startTime, endTime } = periodOf(leave);
  return Planning.find({
    user_id: leave.user_id,
    date: { $gte: leave.start_date, $lte: leave.end_date },
    ...(startTime && endTime ? { start_time: { $lt: endTime }, end_time: { $gt: startTime } } : {}),
  }).lean();
}

// Approved leave: whole days remove the shifts planned then. Leave of a few hours only
// takes those hours out, which can leave a part before and a part after it.
export async function clearShiftsFor(leave: Record<string, unknown>): Promise<void> {
  const { startTime, endTime } = periodOf(leave);
  for (const shift of await shiftsDuring(leave)) {
    const before = !!startTime && shift.start_time < startTime;
    const after = !!endTime && shift.end_time > endTime;
    if (before) {
      await Planning.updateOne({ _id: shift._id }, { $set: { end_time: startTime } });
      if (after) {
        await Planning.create({ ...shift, _id: undefined, start_time: endTime });
      }
    } else if (after) {
      await Planning.updateOne({ _id: shift._id }, { $set: { start_time: endTime } });
    } else {
      await Planning.deleteOne({ _id: shift._id });
    }
  }
}
