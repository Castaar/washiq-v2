import { AttendanceLog, Planning, Site, User } from '@/lib/models';
import { brusselsInstant } from '@/lib/dates';
import { buildSessions } from '@/lib/attendance-hours';

export interface OverviewSite { id: string; name: string }

export interface OverviewRow {
  userId: string;
  name: string;
  contractHours: number | null; // per month
  planned: Record<string, number>; // per site id
  worked: Record<string, number>; // per site id (logboek, breaks excluded)
  plannedTotal: number;
  workedTotal: number;
  plannedDays: number;
  weekendDays: number; // planned weekend days in the period
}

export interface PlanningOverview {
  from: string; // YYYY-MM-DD (inclusive)
  to: string; // YYYY-MM-DD (inclusive)
  sites: OverviewSite[];
  rows: OverviewRow[];
}

const round2 = (n: number) => Math.round(n * 100) / 100;

function shiftHours(start: string, end: string): number {
  const [sh, sm] = (start || '0:0').split(':').map(Number);
  const [eh, em] = (end || '0:0').split(':').map(Number);
  return Math.max(0, (eh * 60 + em - sh * 60 - sm) / 60);
}

function nextDay(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

// Planned and worked hours per employee and carwash for one period, over every
// carwash the owner manages: the same period for both, so they can be compared.
// Worked hours count for the carwash where the shift started (as in the logboek).
export async function planningOverview(siteIds: string[], from: string, to: string): Promise<PlanningOverview> {
  const [siteDocs, users, shifts] = await Promise.all([
    Site.find({ _id: { $in: siteIds } }).select('_id name').sort({ name: 1 }).lean(),
    User.find({ role: 'employee', is_active: true, is_demo: { $ne: true } }).select('_id name contract_hours site_ids').lean(),
    Planning.find({ site_id: { $in: siteIds }, date: { $gte: new Date(`${from}T00:00:00Z`), $lte: new Date(`${to}T23:59:59Z`) } })
      .select('user_id site_id date start_time end_time').lean(),
  ]);
  const siteSet = new Set(siteIds);
  const logs = await AttendanceLog.find({
    timestamp: { $gte: brusselsInstant(from, '00:00:00'), $lt: brusselsInstant(nextDay(to), '00:00:00') },
    person_type: 'employee',
    site_id: { $in: siteIds },
  }).select('user_id site_id timestamp type').lean();

  const rows = new Map<string, OverviewRow>();
  const rowOf = (id: string, name: string, contract: number | null) => {
    if (!rows.has(id)) rows.set(id, { userId: id, name, contractHours: contract, planned: {}, worked: {}, plannedTotal: 0, workedTotal: 0, plannedDays: 0, weekendDays: 0 });
    return rows.get(id)!;
  };
  // Employees of these carwashes, plus anyone planned or logged there
  const userById = new Map(users.map((u) => [String(u._id), u]));
  for (const u of users) {
    if (((u.site_ids as unknown[]) ?? []).some((s) => siteSet.has(String(s)))) {
      rowOf(String(u._id), (u.name as string) ?? '', (u.contract_hours as number | null) ?? null);
    }
  }

  const days = new Map<string, Set<string>>();
  const weekends = new Map<string, Set<string>>();
  for (const s of shifts) {
    const id = String(s.user_id);
    const u = userById.get(id);
    if (!u) continue;
    const r = rowOf(id, (u.name as string) ?? '', (u.contract_hours as number | null) ?? null);
    const site = String(s.site_id);
    const h = shiftHours(s.start_time as string, s.end_time as string);
    r.planned[site] = round2((r.planned[site] ?? 0) + h);
    r.plannedTotal = round2(r.plannedTotal + h);
    const day = new Date(s.date as Date).toISOString().slice(0, 10);
    if (!days.has(id)) days.set(id, new Set());
    days.get(id)!.add(day);
    const dow = new Date(`${day}T00:00:00Z`).getUTCDay();
    if (dow === 0 || dow === 6) {
      if (!weekends.has(id)) weekends.set(id, new Set());
      weekends.get(id)!.add(day);
    }
  }

  const logsByUser = new Map<string, typeof logs>();
  for (const l of logs) {
    const id = String(l.user_id);
    if (!logsByUser.has(id)) logsByUser.set(id, []);
    logsByUser.get(id)!.push(l);
  }
  for (const [id, list] of logsByUser) {
    const u = userById.get(id);
    if (!u) continue;
    const r = rowOf(id, (u.name as string) ?? '', (u.contract_hours as number | null) ?? null);
    for (const s of buildSessions(list as never)) {
      if (!s.end || !siteSet.has(s.startSite)) continue;
      r.worked[s.startSite] = round2((r.worked[s.startSite] ?? 0) + s.hours);
      r.workedTotal = round2(r.workedTotal + s.hours);
    }
  }
  for (const r of rows.values()) {
    r.plannedDays = days.get(r.userId)?.size ?? 0;
    r.weekendDays = weekends.get(r.userId)?.size ?? 0;
  }

  return {
    from,
    to,
    sites: siteDocs.map((s) => ({ id: String(s._id), name: (s.name as string) ?? '' })),
    rows: [...rows.values()].sort((a, b) => a.name.localeCompare(b.name)),
  };
}
