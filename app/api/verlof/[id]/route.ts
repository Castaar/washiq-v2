import { NextRequest, NextResponse } from 'next/server';
import type { Types } from 'mongoose';
import { dbConnect } from '@/lib/db/mongoose';
import { User, Verlof } from '@/lib/models';
import { getSessionFromRequest, type SessionPayload } from '@/lib/session';
import { isManager } from '@/lib/permissions';
import { afterResponse, sendPushToUser } from '@/lib/push';
import { clearShiftsFor, serializeVerlof } from '@/lib/verlof';
import { validDays } from '@/lib/leave-days';

const fmt = (d: Date) => d.toISOString().slice(0, 10).split('-').reverse().join('/');

// Owners handle the leave of people who work on one of their carwashes
async function manages(session: SessionPayload, userId: unknown): Promise<boolean> {
  if (session.role === 'developer') return true;
  if (session.role !== 'owner') return false;
  const user = await User.findById(userId).select('site_ids').lean();
  // A removed account has no carwash left to check: its leave can still be cleaned up
  return !user || ((user.site_ids as Types.ObjectId[]) ?? []).some((s) => session.siteIds.includes(String(s)));
}

// PATCH /api/verlof/[id] { days } — change how many leave days it counts for (null = count
// automatically).
// PATCH /api/verlof/[id] { endDate } — sickness or other absence lasts longer or shorter,
// e.g. a new doctor's certificate.
// PATCH /api/verlof/[id] { status } — approve or refuse a request. Shifts already planned
// in approved leave are removed, and the requester gets a notification.
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSessionFromRequest(req);
  if (!session || !isManager(session)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const { status, days, endDate } = (await req.json()) as { status?: string; days?: number | null; endDate?: string };
  if (days === undefined && endDate === undefined && status !== 'goedgekeurd' && status !== 'geweigerd') {
    return NextResponse.json({ error: 'Ongeldige status' }, { status: 400 });
  }

  await dbConnect();
  const { id } = await params;
  const current = await Verlof.findById(id).select('user_id start_date end_date start_time kind').lean();
  if (!current) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (!(await manages(session, current.user_id))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  if (endDate !== undefined) {
    const valid = typeof endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(endDate) && !Number.isNaN(Date.parse(endDate))
      && endDate >= (current.start_date as Date).toISOString().slice(0, 10);
    if (!valid || current.start_time || !['ziek', 'afwezig'].includes(current.kind as string)) {
      return NextResponse.json({ error: 'Ongeldige einddatum' }, { status: 400 });
    }
    const changed = await Verlof.findByIdAndUpdate(id, { $set: { end_date: new Date(endDate) } }, { new: true });
    if (!changed) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    await clearShiftsFor(changed.toObject());
    return NextResponse.json(serializeVerlof(changed.toObject(), { userId: session.userId, manager: true }));
  }

  if (days !== undefined) {
    const length = Math.round(((current.end_date as Date).getTime() - (current.start_date as Date).getTime()) / 864e5) + 1;
    if (days !== null && !validDays(days, length)) {
      return NextResponse.json({ error: 'Ongeldig aantal dagen' }, { status: 400 });
    }
    const changed = await Verlof.findByIdAndUpdate(id, { $set: { days } }, { new: true });
    if (!changed) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    return NextResponse.json(serializeVerlof(changed.toObject(), { userId: session.userId, manager: true }));
  }

  // Only an open request: two managers deciding at once, the first one counts
  const doc = await Verlof.findOneAndUpdate(
    { _id: id, status: 'aangevraagd' },
    { $set: { status, decided_by_name: session.name, decided_at: new Date() } },
    { new: true },
  );
  if (!doc) return NextResponse.json({ error: 'Deze aanvraag is al behandeld.' }, { status: 409 });

  if (status === 'goedgekeurd') {
    await clearShiftsFor(doc.toObject());
  }

  const start = fmt(doc.start_date as Date);
  const end = fmt(doc.end_date as Date);
  afterResponse(sendPushToUser(String(doc.user_id), {
    title: status === 'goedgekeurd' ? 'Verlof goedgekeurd' : 'Verlof geweigerd',
    body: doc.start_time ? `${start} van ${doc.start_time} tot ${doc.end_time}` : start === end ? start : `${start} tot ${end}`,
    url: '/planning',
  }));

  return NextResponse.json(serializeVerlof(doc.toObject(), { userId: session.userId, manager: true }));
}

// DELETE /api/verlof/[id] — managers remove any leave; others withdraw their own open request
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSessionFromRequest(req);
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  await dbConnect();
  const { id } = await params;
  const doc = await Verlof.findById(id);
  if (!doc) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const ownRequest = String(doc.user_id) === session.userId && doc.status === 'aangevraagd';
  if (!ownRequest && !(await manages(session, doc.user_id))) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  await doc.deleteOne();
  return NextResponse.json({ ok: true });
}
