import type { Types } from 'mongoose';
import { AttendanceLog, Planning } from '@/lib/models';
import { pairVisits, type VisitLog } from '@/lib/visits';
import { brusselsDay, buildSessions } from '@/lib/attendance-hours';
import { brusselsInstant } from '@/lib/dates';

// People who are still checked in although their work day is over: 15 minutes after the end
// of their last planned shift that day, or after 10 hours when nothing was planned (always
// so for a jobstudent or external worker, who has no account).
const GRACE_MS = 15 * 60e3;
const UNPLANNED_MS = 10 * 36e5;
const WINDOW_MS = 16 * 36e5; // buildSessions doesn't count a longer shift either

export interface ForgottenCheckout {
  logId: string; // the arrival that is still open
  siteId: string;
  userId: string; // whose account it is on; for a named person: who registered them
  name: string;
  named: boolean;
  since: Date;
}

type LeanLog = { _id: Types.ObjectId; user_id: Types.ObjectId; user_name?: string; person_type?: string; site_id: Types.ObjectId; timestamp: Date; type: string };

const isNamed = (l: LeanLog) => l.person_type === 'jobstudent' || l.person_type === 'extern_werknemer';

// The arrivals of the last hours without a departure; external companies are not in here
async function openArrivals(now: Date, userId?: string): Promise<LeanLog[]> {
  const logs = await AttendanceLog.find({
    timestamp: { $gte: new Date(now.getTime() - WINDOW_MS), $lte: now },
    person_type: { $nin: userId ? ['technician_extern', 'jobstudent', 'extern_werknemer'] : ['technician_extern'] },
    ...(userId ? { user_id: userId } : {}),
  }).select('user_id user_name person_type site_id timestamp type').sort({ timestamp: 1 }).lean() as unknown as LeanLog[];

  const byPerson = new Map<string, LeanLog[]>();
  for (const l of logs) {
    const key = isNamed(l) ? `${l.person_type}:${(l.user_name ?? '').trim().toLowerCase()}` : String(l.user_id);
    byPerson.set(key, [...(byPerson.get(key) ?? []), l]);
  }

  const open: LeanLog[] = [];
  for (const personLogs of byPerson.values()) {
    const last = buildSessions(personLogs).at(-1);
    const arrival = last && !last.end ? personLogs.find((l) => String(l._id) === last.startId) : undefined;
    if (arrival) open.push(arrival);
  }
  return open;
}

export interface OpenCheckin { siteId: string; name: string; since: Date }

// Everyone still checked in, external companies included, whether their shift is over or not
export async function openCheckins(now: Date): Promise<OpenCheckin[]> {
  const [people, visitLogs] = await Promise.all([
    openArrivals(now),
    AttendanceLog.find({ timestamp: { $gte: new Date(now.getTime() - WINDOW_MS), $lte: now }, person_type: 'technician_extern' }).lean(),
  ]);
  const bySite = new Map<string, VisitLog[]>();
  for (const l of visitLogs as unknown as VisitLog[]) bySite.set(String(l.site_id), [...(bySite.get(String(l.site_id)) ?? []), l]);
  const visits = [...bySite].flatMap(([siteId, logs]) => pairVisits(logs)
    .filter((v) => v.arrivedAt && !v.departedAt)
    .map((v) => ({ siteId, name: v.person ? `${v.person} (${v.company})` : v.company, since: new Date(v.arrivedAt!) })));
  return [...people.map((l) => ({ siteId: String(l.site_id), name: l.user_name ?? '', since: l.timestamp })), ...visits]
    .sort((a, b) => a.since.getTime() - b.since.getTime());
}

export async function forgottenCheckouts(now: Date, userId?: string): Promise<ForgottenCheckout[]> {
  const open = await openArrivals(now, userId);
  if (open.length === 0) return [];

  const dayOf = (l: LeanLog) => brusselsDay(l.timestamp);
  const shifts = await Planning.find({
    user_id: { $in: open.filter((l) => !isNamed(l)).map((l) => l.user_id) },
    date: { $in: [...new Set(open.map(dayOf))].map((d) => new Date(d)) },
  }).select('user_id date end_time').lean();

  return open.filter((l) => {
    const day = dayOf(l);
    const end = isNamed(l) ? undefined : shifts
      .filter((s) => String(s.user_id) === String(l.user_id) && (s.date as Date).toISOString().slice(0, 10) === day && /^\d{2}:\d{2}$/.test(s.end_time as string))
      .map((s) => s.end_time as string).sort().at(-1);
    const plannedEnd = end ? brusselsInstant(day, `${end}:00`).getTime() : 0;
    const due = plannedEnd > l.timestamp.getTime() ? plannedEnd + GRACE_MS : l.timestamp.getTime() + UNPLANNED_MS;
    return now.getTime() >= due;
  }).map((l) => ({
    logId: String(l._id),
    siteId: String(l.site_id),
    userId: String(l.user_id),
    name: l.user_name ?? '',
    named: isNamed(l),
    since: l.timestamp,
  }));
}
