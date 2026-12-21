import type { Types } from 'mongoose';
import { AttendanceLog, User, type VisitStatus } from '@/lib/models';
import { afterResponse, sendPushToUser } from '@/lib/push';

// Visits by external companies and technicians. A visit is the pair of attendance logs
// (person_type technician_extern) the logbook and dashboard already show: the arrival
// carries the company, status, note and photos, the departure points to it with visit_id.
// Logs from before visit_id existed are paired by name.

export interface VisitItem {
  id: string; // the arrival log (the departure log when no arrival was registered)
  company: string;
  person: string;
  supplierId: string;
  arrivedAt: string | null;
  departedAt: string | null;
  status: VisitStatus | '';
  note: string;
  photos: string[];
  registeredByName: string;
}

export interface VisitLog {
  _id: Types.ObjectId;
  site_id: Types.ObjectId;
  user_id?: Types.ObjectId;
  user_name?: string;
  type: string;
  timestamp: Date;
  note?: string;
  supplier_id?: Types.ObjectId | null;
  company?: string;
  person?: string;
  visit_status?: string;
  photos?: string[];
  visit_id?: Types.ObjectId | null;
  registered_by_name?: string;
}

const MAX_VISITS = 500;
const EXTERN = 'technician_extern';
const nameKey = (l: VisitLog) => (l.user_name ?? '').trim().toLowerCase();

export const visitName = (company: string, person: string) => (person ? `${person} – ${company}` : company);

export function serializeVisit(arrival: VisitLog | null, departure: VisitLog | null): VisitItem {
  const main = (arrival ?? departure)!;
  return {
    id: String(main._id),
    company: main.company || main.user_name || '',
    person: main.person ?? '',
    supplierId: main.supplier_id ? String(main.supplier_id) : '',
    arrivedAt: arrival ? new Date(arrival.timestamp).toISOString() : null,
    departedAt: departure ? new Date(departure.timestamp).toISOString() : null,
    status: (main.visit_status as VisitStatus) || '',
    note: [...new Set([arrival?.note, departure?.note].filter(Boolean))].join(' · '),
    photos: main.photos ?? [],
    registeredByName: main.registered_by_name ?? '',
  };
}

// Newest first
export function pairVisits(logs: VisitLog[]): VisitItem[] {
  const sorted = [...logs].sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());
  const linked = new Map(sorted.filter((l) => l.visit_id).map((l) => [String(l.visit_id), l]));
  const openByName = new Map<string, VisitLog>(); // arrivals still waiting for an unlinked departure
  const departureOf = new Map<string, VisitLog>();
  const arrivals: VisitLog[] = [];
  const orphans: VisitLog[] = [];
  for (const l of sorted) {
    if (l.type === 'opening') {
      arrivals.push(l);
      const departure = linked.get(String(l._id));
      if (departure) departureOf.set(String(l._id), departure);
      else openByName.set(nameKey(l), l);
    } else if (l.type === 'sluiting' && !l.visit_id) {
      const arrival = openByName.get(nameKey(l));
      if (arrival) {
        departureOf.set(String(arrival._id), l);
        openByName.delete(nameKey(l));
      } else {
        orphans.push(l);
      }
    }
  }
  return [
    ...arrivals.map((a) => serializeVisit(a, departureOf.get(String(a._id)) ?? null)),
    ...orphans.map((d) => serializeVisit(null, d)),
  ].sort((a, b) => (b.arrivedAt ?? b.departedAt ?? '').localeCompare(a.arrivedAt ?? a.departedAt ?? ''));
}

export async function loadVisits(siteId: string): Promise<VisitItem[]> {
  const logs = await AttendanceLog.find({ site_id: siteId, person_type: EXTERN })
    .sort({ timestamp: -1 }).limit(MAX_VISITS * 2).lean();
  return pairVisits(logs as unknown as VisitLog[]).slice(0, MAX_VISITS);
}

// The departure that belongs to an arrival, also when it was logged without visit_id
export async function findDeparture(arrival: VisitLog): Promise<VisitLog | null> {
  const linked = await AttendanceLog.findOne({ visit_id: arrival._id }).lean();
  if (linked) return linked as unknown as VisitLog;
  const logs = await AttendanceLog.find({
    site_id: arrival.site_id, person_type: EXTERN, user_name: arrival.user_name, visit_id: null,
    timestamp: { $gt: arrival.timestamp },
  }).sort({ timestamp: 1 }).limit(1).lean();
  const next = logs[0] as unknown as VisitLog | undefined;
  return next?.type === 'sluiting' ? next : null;
}

// Only owners of the carwash and developers are told who comes and goes
export function notifyVisit(siteId: string, visitId: string, byUserId: string, title: string, body: string): void {
  afterResponse(User.find({ is_active: true, is_demo: { $ne: true }, $or: [{ role: 'developer' }, { site_ids: siteId, role: 'owner' }] })
    .select('_id').lean()
    .then((users) => Promise.allSettled(users
      .filter((u) => String(u._id) !== byUserId)
      .map((u) => sendPushToUser(String(u._id), { title, body, url: `/bezoeken?site=${siteId}&item=${visitId}` }))))
    .catch(() => {}));
}
