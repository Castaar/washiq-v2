import { NextRequest, NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { dbConnect } from '@/lib/db/mongoose';
import { AttendanceLog, VISIT_STATUSES, type VisitStatus } from '@/lib/models';
import { getSessionFromRequest } from '@/lib/session';
import { canAccessSite, canManageSite } from '@/lib/permissions';
import { deletePhotos, storePhotos } from '@/lib/photos';
import { visitInstant, visitTimesError } from '@/lib/visit-times';
import { findDeparture, notifyVisit, serializeVisit, type VisitLog } from '@/lib/visits';

const STATUS_TEXT: Record<VisitStatus, string> = { opgelost: 'Opgelost', op_te_volgen: 'Op te volgen', niet_ok: 'Niet ok' };

async function findVisit(req: NextRequest, id: string) {
  const session = await getSessionFromRequest(req);
  if (!session) return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
  await dbConnect();
  const doc = mongoose.isValidObjectId(id) ? await AttendanceLog.findOne({ _id: id, person_type: 'technician_extern' }) : null;
  if (!doc) return { error: NextResponse.json({ error: 'Not found' }, { status: 404 }) };
  if (!canAccessSite(session, String(doc.site_id))) return { error: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) };
  const log = doc.toObject() as unknown as VisitLog;
  const departure = doc.type === 'opening' ? await findDeparture(log) : log;
  return { session, doc, departure };
}

// PATCH /api/visits/[id] — anyone on the site:
//   { status, note, photos } — how the visit went (any of these)
//   { depart: true }         — the company leaves now
// Managers also:
//   { arrivalDate, arrival, departureDate, departure } — correct the times; an empty
//   departure means they are still there
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const found = await findVisit(req, (await params).id);
  if (found.error) return found.error;
  const { session, doc } = found;
  let { departure } = found;
  const siteId = String(doc.site_id);
  const isArrival = doc.type === 'opening';
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;

  const departureBase = {
    site_id: doc.site_id, user_id: session.userId, user_name: doc.user_name, type: 'sluiting',
    person_type: 'technician_extern', registered_by_name: session.name, visit_id: doc._id,
  };

  // Times first: nothing is saved when they are wrong
  if (body.arrival !== undefined) {
    if (!isArrival || !canManageSite(session, siteId)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    const arrivedAt = visitInstant(body.arrivalDate, body.arrival);
    const departedAt = body.departure ? visitInstant(body.departureDate, body.departure) : null;
    const wrong = visitTimesError(arrivedAt, departedAt, !!body.departure);
    if (wrong) return NextResponse.json({ error: 'Ongeldig uur', code: wrong }, { status: 400 });
    doc.timestamp = arrivedAt!;
    if (departure && !departedAt) {
      if (departure.note) doc.note = [doc.note, departure.note].filter(Boolean).join(' · ');
      await AttendanceLog.deleteOne({ _id: departure._id });
      departure = null;
    } else if (departure && departedAt) {
      departure = (await AttendanceLog.findByIdAndUpdate(departure._id, { $set: { timestamp: departedAt, visit_id: doc._id } }, { new: true }).lean()) as unknown as VisitLog;
    } else if (departedAt) {
      departure = (await AttendanceLog.create({ ...departureBase, timestamp: departedAt })).toObject() as unknown as VisitLog;
    }
  }

  if (typeof body.note === 'string') {
    doc.note = body.note.trim().slice(0, 1000);
    // Older visits can have a second note on the departure; the form shows them as one
    if (isArrival && departure?.note) {
      departure = (await AttendanceLog.findByIdAndUpdate(departure._id, { $set: { note: '' } }, { new: true }).lean()) as unknown as VisitLog;
    }
  }
  if (body.status === '' || VISIT_STATUSES.includes(body.status as VisitStatus)) doc.visit_status = body.status as VisitStatus | '';

  let removed: string[] = [];
  if (Array.isArray(body.photos)) {
    const before: string[] = doc.photos ?? [];
    // Links only when they already belong to this visit; new photos come in as data URLs
    const wanted = body.photos.filter((p): p is string => typeof p === 'string' && (p.startsWith('data:') || before.includes(p))).slice(0, 5);
    doc.photos = await storePhotos(wanted, siteId, 'bezoek');
    removed = before.filter((p) => !doc.photos.includes(p));
  }
  await doc.save();
  if (removed.length > 0) await deletePhotos(removed);

  if (body.depart === true && isArrival && !departure) {
    departure = (await AttendanceLog.create({ ...departureBase, timestamp: new Date() })).toObject() as unknown as VisitLog;
    const status = doc.visit_status ? STATUS_TEXT[doc.visit_status as VisitStatus] : '';
    notifyVisit(siteId, String(doc._id), session.userId, `${doc.user_name} is vertrokken`, [status, (doc.note ?? '').slice(0, 200)].filter(Boolean).join(' · ') || `Afgemeld door ${session.name}`);
  }

  const log = doc.toObject() as unknown as VisitLog;
  return NextResponse.json(isArrival ? serializeVisit(log, departure) : serializeVisit(null, log));
}

// DELETE /api/visits/[id] — a wrong registration: managers, or whoever registered it
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const found = await findVisit(req, (await params).id);
  if (found.error) return found.error;
  const { session, doc, departure } = found;
  if (!canManageSite(session, String(doc.site_id)) && String(doc.user_id) !== session.userId) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  await AttendanceLog.deleteMany({ _id: { $in: [doc._id, ...(departure ? [departure._id] : [])] } });
  await deletePhotos(doc.photos);
  return NextResponse.json({ ok: true });
}
