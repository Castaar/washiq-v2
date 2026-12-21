import { NextRequest, NextResponse } from 'next/server';
import { dbConnect } from '@/lib/db/mongoose';
import { AttendanceLog, Supplier, VISIT_STATUSES, type VisitStatus } from '@/lib/models';
import { getSessionFromRequest } from '@/lib/session';
import { canAccessSite, canManageSite } from '@/lib/permissions';
import { isVaguePersonName } from '@/lib/person-name';
import { storePhotos } from '@/lib/photos';
import { visitInstant, visitTimesError } from '@/lib/visit-times';
import { notifyVisit, serializeVisit, visitName, type VisitLog } from '@/lib/visits';

const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

// POST /api/visits — an external company arrives. Anyone on the site registers it at the
// current time; a manager may give the arrival (and departure) time, also for an earlier day.
// The company is one of the suppliers (supplierId) or a typed name.
export async function POST(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const siteId = clean(body.siteId, 24);
  if (!session || !canAccessSite(session, siteId)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  await dbConnect();
  const supplierId = clean(body.supplierId, 24);
  const supplier = /^[a-f0-9]{24}$/i.test(supplierId)
    ? await Supplier.findOne({ _id: supplierId, site_ids: siteId }).select('name').lean()
    : null;
  const company = (supplier?.name as string | undefined) ?? clean(body.company, 120);
  if (!company || (!supplier && isVaguePersonName(company))) {
    return NextResponse.json({ error: 'Vul de naam van de firma in', code: 'naam' }, { status: 400 });
  }

  const manager = canManageSite(session, siteId);
  const now = new Date();
  const arrivedAt = manager && body.arrival ? visitInstant(body.arrivalDate, body.arrival) : now;
  const departedAt = manager && body.departure ? visitInstant(body.departureDate, body.departure) : null;
  const wrong = visitTimesError(arrivedAt, departedAt, !!(manager && body.departure));
  if (wrong) return NextResponse.json({ error: 'Ongeldig uur', code: wrong }, { status: 400 });

  const person = clean(body.person, 80);
  const status = VISIT_STATUSES.includes(body.status as VisitStatus) ? (body.status as VisitStatus) : '';
  const photos = await storePhotos((Array.isArray(body.photos) ? body.photos : []).filter((p) => typeof p === 'string' && p.startsWith('data:')).slice(0, 5), siteId, 'bezoek');
  const common = {
    site_id: siteId,
    user_id: session.userId,
    user_name: visitName(company, person),
    person_type: 'technician_extern',
    registered_by_name: session.name,
  };
  const arrival = await AttendanceLog.create({
    ...common, type: 'opening', timestamp: arrivedAt, note: clean(body.note, 1000),
    supplier_id: supplier ? supplier._id : null, company, person, visit_status: status, photos,
  });
  const departure = departedAt
    ? await AttendanceLog.create({ ...common, type: 'sluiting', timestamp: departedAt, visit_id: arrival._id })
    : null;

  // Entered afterwards: nobody needs a notification for that
  if (!(manager && body.arrival)) {
    notifyVisit(siteId, String(arrival._id), session.userId, `${common.user_name} is aangekomen`, clean(body.note, 200) || `Aangemeld door ${session.name}`);
  }
  return NextResponse.json(
    serializeVisit(arrival.toObject() as unknown as VisitLog, departure ? (departure.toObject() as unknown as VisitLog) : null),
    { status: 201 },
  );
}
