import { NextRequest, NextResponse } from 'next/server';
import type { Types } from 'mongoose';
import { dbConnect } from '@/lib/db/mongoose';
import { Planning, User, Verlof } from '@/lib/models';
import { getSessionFromRequest } from '@/lib/session';
import { isManager } from '@/lib/permissions';
import { afterResponse, sendPushToUser } from '@/lib/push';
import { brusselsDay } from '@/lib/integrations';
import { APPROVED, colleagueIds, overlappingLeave, serializeVerlof } from '@/lib/verlof';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const fmt = (day: string) => day.split('-').reverse().join('/');

// GET /api/verlof?from=YYYY-MM-DD&to=YYYY-MM-DD — approved leave overlapping the range,
// plus one's own requests (managers: every request)
export async function GET(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const from = req.nextUrl.searchParams.get('from') ?? '';
  const to = req.nextUrl.searchParams.get('to') ?? '';

  await dbConnect();

  const manager = isManager(session);
  const filter: Record<string, unknown> = {};
  if (DAY.test(from) && DAY.test(to)) {
    // Overlaps the range: starts before range end AND ends after range start.
    filter.start_date = { $lte: new Date(to) };
    filter.end_date = { $gte: new Date(from) };
  }
  if (session.role !== 'developer') filter.user_id = { $in: [...await colleagueIds(session.siteIds), session.userId] };
  if (!manager) filter.$or = [APPROVED, { user_id: session.userId }];

  const docs = await Verlof.find(filter).sort({ start_date: 1 }).lean();
  return NextResponse.json(docs.map((d) => serializeVerlof(d as Record<string, unknown>, { userId: session.userId, manager })));
}

// POST /api/verlof — a manager enters leave for someone (approved right away); an employee
// or technician requests their own, which a manager then approves or refuses
export async function POST(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = (await req.json()) as {
    userId?: string;
    userName?: string;
    startDate?: string;
    endDate?: string;
    note?: string;
  };
  const manager = isManager(session);
  const userId = manager ? body.userId : session.userId;
  const { startDate = '', endDate = '' } = body;

  if (!userId || !DAY.test(startDate) || !DAY.test(endDate)) {
    return NextResponse.json({ error: 'userId, startDate and endDate required' }, { status: 400 });
  }
  if (endDate < startDate) {
    return NextResponse.json({ error: 'De einddatum ligt voor de begindatum.', code: 'volgorde' }, { status: 400 });
  }

  await dbConnect();
  const start = new Date(startDate);
  const end = new Date(endDate);
  const user = await User.findById(userId).select('name site_ids').lean();
  if (!user) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const siteIds = ((user.site_ids as Types.ObjectId[]) ?? []).map(String);
  if (session.role === 'owner' && !siteIds.some((id) => session.siteIds.includes(id))) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  if (!manager) {
    if (startDate < brusselsDay(new Date())) {
      return NextResponse.json({ error: 'Kies een datum vanaf vandaag.', code: 'verleden' }, { status: 400 });
    }
    const own = await Verlof.exists({ user_id: userId, status: { $ne: 'geweigerd' }, start_date: { $lte: end }, end_date: { $gte: start } });
    if (own) return NextResponse.json({ error: 'Je hebt in deze periode al verlof of een aanvraag.', code: 'eigen' }, { status: 409 });
    const taken = await overlappingLeave(userId, siteIds, start, end);
    if (taken.length > 0) {
      const names = [...new Set(taken.map((v) => v.user_name as string))].join(', ');
      return NextResponse.json({ error: `In deze periode heeft ${names} al verlof.`, code: 'bezet', names }, { status: 409 });
    }
  }

  const doc = await Verlof.create({
    user_id: userId,
    user_name: (user.name as string) ?? body.userName ?? '',
    start_date: start,
    end_date: end,
    note: (body.note ?? '').trim().slice(0, 500),
    status: manager ? 'goedgekeurd' : 'aangevraagd',
    created_by: session.userId,
    created_by_name: session.name,
  });

  // Approved right away: shifts already planned in that period no longer apply
  if (manager) await Planning.deleteMany({ user_id: userId, date: { $gte: start, $lte: end } });

  if (!manager) {
    const period = startDate === endDate ? fmt(startDate) : `${fmt(startDate)} tot ${fmt(endDate)}`;
    afterResponse(User.find({ is_active: true, $or: [{ role: 'developer' }, { role: 'owner', site_ids: { $in: siteIds } }], is_demo: { $ne: true } }).select('_id').lean()
      .then((managers) => Promise.allSettled(managers.map((m) => sendPushToUser(String(m._id), {
        title: 'Verlofaanvraag',
        body: `${user.name} vraagt verlof: ${period}`,
        url: `/planning?week=${startDate}`,
      })))));
  }

  return NextResponse.json(serializeVerlof(doc.toObject(), { userId: session.userId, manager }), { status: 201 });
}
