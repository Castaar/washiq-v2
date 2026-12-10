import type { Types } from 'mongoose';
import { User, Verlof, type VerlofStatus } from '@/lib/models';

// Leave: entered by a manager (approved right away) or requested by an employee or
// technician. A request is refused when a colleague already has approved leave then.

export interface VerlofItem {
  id: string;
  userId: string;
  userName: string;
  startDate: string;
  endDate: string;
  note: string;
  status: VerlofStatus;
  days: number | null; // set by the owner; null = counted automatically
}

// Only approved leave counts in the planning (records from before the status existed
// were all entered by a manager)
export const APPROVED = { status: { $nin: ['aangevraagd', 'geweigerd'] } };

// The note can hold a private reason: only for managers and the person themselves
export function serializeVerlof(d: Record<string, unknown>, viewer: { userId: string; manager: boolean }): VerlofItem {
  const userId = (d.user_id as Types.ObjectId).toString();
  return {
    id: (d._id as Types.ObjectId).toString(),
    userId,
    userName: (d.user_name as string) ?? '',
    startDate: (d.start_date as Date).toISOString().slice(0, 10),
    endDate: (d.end_date as Date).toISOString().slice(0, 10),
    note: viewer.manager || userId === viewer.userId ? ((d.note as string) ?? '') : '',
    status: (d.status as VerlofStatus) ?? 'goedgekeurd',
    days: viewer.manager || userId === viewer.userId ? ((d.days as number | null | undefined) ?? null) : null,
  };
}

// Everyone who shares at least one carwash with these sites
export async function colleagueIds(siteIds: string[]): Promise<string[]> {
  const users = await User.find({ site_ids: { $in: siteIds }, is_demo: { $ne: true } }).select('_id').lean();
  return users.map((u) => String(u._id));
}

// Approved leave of colleagues that overlaps start..end (both inclusive)
export async function overlappingLeave(userId: string, siteIds: string[], start: Date, end: Date) {
  return Verlof.find({
    ...APPROVED,
    user_id: { $in: (await colleagueIds(siteIds)).filter((id) => id !== userId) },
    start_date: { $lte: end },
    end_date: { $gte: start },
  }).sort({ start_date: 1 }).lean();
}
