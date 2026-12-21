import { NextRequest, NextResponse } from 'next/server';
import { dbConnect } from '@/lib/db/mongoose';
import { AttendanceLog } from '@/lib/models';
import { getSessionFromRequest } from '@/lib/session';
import { canManageSite } from '@/lib/permissions';
import { brusselsInstant } from '@/lib/dates';
import { deletePhotos } from '@/lib/photos';
import { brusselsDay } from '@/lib/attendance-hours';

// PATCH /api/attendance/[id] { time: 'HH:MM' } — a manager corrects the time of anyone's
// registration, on the same day. It may not pass another registration of that
// person (e.g. a departure before the arrival) or lie in the future.
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSessionFromRequest(req);
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { time } = (await req.json()) as { time?: string };
  if (typeof time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    return NextResponse.json({ error: 'Ongeldig uur' }, { status: 400 });
  }

  await dbConnect();
  const log = await AttendanceLog.findById((await params).id);
  if (!log) return NextResponse.json({ error: 'Niet gevonden' }, { status: 404 });
  if (!canManageSite(session, String(log.site_id))) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const from = log.timestamp as Date;
  const to = brusselsInstant(brusselsDay(from), `${time}:00`);
  if (to.getTime() > Date.now()) return NextResponse.json({ error: 'Uur ligt in de toekomst', code: 'toekomst' }, { status: 400 });

  // Named people have no account: they are on the account of whoever registered them
  const isEmployee = (log.person_type ?? 'employee') === 'employee';
  const passed = await AttendanceLog.exists({
    _id: { $ne: log._id },
    ...(isEmployee
      ? { person_type: { $nin: ['technician_extern', 'jobstudent', 'extern_werknemer'] }, user_id: log.user_id }
      : { person_type: log.person_type, user_name: log.user_name }),
    timestamp: to < from ? { $gte: to, $lte: from } : { $gte: from, $lte: to },
  });
  if (passed) return NextResponse.json({ error: 'Vertrek moet na aankomst liggen', code: 'volgorde' }, { status: 400 });

  log.timestamp = to;
  await log.save();
  return NextResponse.json({ timestamp: to.toISOString() });
}

// DELETE /api/attendance/[id] — undo a wrongly logged check-in/check-out.
// Owner/developer can remove any entry; anyone else only their own.
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getSessionFromRequest(req);
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  await dbConnect();
  const { id } = await params;

  const log = await AttendanceLog.findById(id);
  if (!log) return NextResponse.json({ error: 'Niet gevonden' }, { status: 404 });

  const isOwner = session.role === 'owner' || session.role === 'developer';
  if (!isOwner && log.user_id.toString() !== session.userId) {
    return NextResponse.json({ error: 'Je kan enkel je eigen registraties verwijderen.' }, { status: 403 });
  }

  await AttendanceLog.findByIdAndDelete(id);
  // An external company's arrival holds the whole visit: its departure and photos go too
  await AttendanceLog.deleteMany({ visit_id: log._id });
  await deletePhotos(log.photos);
  return NextResponse.json({ ok: true });
}
