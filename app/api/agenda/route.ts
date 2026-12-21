import { NextRequest, NextResponse } from 'next/server';
import { dbConnect } from '@/lib/db/mongoose';
import { AgendaEvent } from '@/lib/models';
import { getSessionFromRequest } from '@/lib/session';
import { canAccessSite } from '@/lib/permissions';
import { afterResponse } from '@/lib/push';
import { remindAgenda, tomorrowInBrussels } from '@/lib/agenda-reminder';
import { agendaFields, serializeAgendaEvent, type AgendaInput } from '@/lib/agenda';

// GET /api/agenda?siteId=xxx&from=YYYY-MM-DD&to=YYYY-MM-DD
export async function GET(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const siteId = req.nextUrl.searchParams.get('siteId');
  const fromParam = req.nextUrl.searchParams.get('from');
  const toParam = req.nextUrl.searchParams.get('to');
  if (!siteId) return NextResponse.json({ error: 'siteId required' }, { status: 400 });
  // Items can hold a customer's name and phone number
  if (!canAccessSite(session, siteId)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  await dbConnect();

  const from = fromParam ? new Date(fromParam) : new Date();
  if (!fromParam) from.setDate(from.getDate() - 1);
  const to = toParam ? new Date(toParam) : new Date(from);
  if (!toParam) to.setDate(to.getDate() + 14);

  const docs = await AgendaEvent.find({ site_id: siteId, date: { $gte: from, $lte: to } })
    .sort({ date: 1, time: 1 })
    .lean();

  return NextResponse.json(docs.map((d) => serializeAgendaEvent(d as Record<string, unknown>)));
}

// POST /api/agenda — add an agenda item (any logged-in role, e.g. an employee
// noting an appointment they booked for a customer)
export async function POST(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = (await req.json()) as AgendaInput & { siteId?: string };
  const fields = agendaFields(body);
  if (!body.siteId || !fields) return NextResponse.json({ error: 'Vul alle verplichte velden in' }, { status: 400 });
  if (!canAccessSite(session, body.siteId)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  await dbConnect();
  const doc = await AgendaEvent.create({
    ...fields,
    site_id: body.siteId,
    created_by: session.userId,
    created_by_name: session.name,
  });

  // The daily reminder may already have run: tell people about tomorrow right away
  if (body.date === tomorrowInBrussels()) afterResponse(remindAgenda({ id: String(doc._id), exclude: session.userId }));

  return NextResponse.json(serializeAgendaEvent(doc.toObject()), { status: 201 });
}
