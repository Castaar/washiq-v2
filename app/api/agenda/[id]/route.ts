import { NextRequest, NextResponse } from 'next/server';
import { dbConnect } from '@/lib/db/mongoose';
import { AgendaEvent } from '@/lib/models';
import { getSessionFromRequest } from '@/lib/session';
import { canAccessSite, canModify } from '@/lib/permissions';
import { afterResponse } from '@/lib/push';
import { remindAgenda, tomorrowInBrussels } from '@/lib/agenda-reminder';
import { agendaFields, serializeAgendaEvent, type AgendaInput } from '@/lib/agenda';

// An owner/developer may change or remove any item of their carwashes; anyone else only
// the ones they created themselves.
async function findModifiable(req: NextRequest, id: string) {
  const session = await getSessionFromRequest(req);
  if (!session) return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
  await dbConnect();
  const doc = await AgendaEvent.findById(id);
  if (!doc) return { error: NextResponse.json({ error: 'Not found' }, { status: 404 }) };
  if (!canAccessSite(session, String(doc.site_id)) || !canModify(session, doc.created_by)) {
    return { error: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) };
  }
  return { doc, session };
}

// PATCH /api/agenda/[id] — change an agenda item (all fields are sent)
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { doc, session, error } = await findModifiable(req, (await params).id);
  if (error) return error;
  const fields = agendaFields((await req.json()) as AgendaInput);
  if (!fields) return NextResponse.json({ error: 'Vul alle verplichte velden in' }, { status: 400 });
  doc.set(fields);
  await doc.save();
  // Moved to tomorrow, maybe after the daily reminder ran
  if (fields.date.toISOString().slice(0, 10) === tomorrowInBrussels()) afterResponse(remindAgenda({ id: String(doc._id), exclude: session.userId }));
  return NextResponse.json(serializeAgendaEvent(doc.toObject()));
}

// DELETE /api/agenda/[id]
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { doc, error } = await findModifiable(req, (await params).id);
  if (error) return error;
  await doc.deleteOne();
  return NextResponse.json({ ok: true });
}
