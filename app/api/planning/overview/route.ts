import { NextRequest, NextResponse } from 'next/server';
import { dbConnect } from '@/lib/db/mongoose';
import { Site } from '@/lib/models';
import { getSessionFromRequest } from '@/lib/session';
import { planningOverview } from '@/lib/planning-overview';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

// GET /api/planning/overview?from=YYYY-MM-DD&to=YYYY-MM-DD — planned vs worked hours
// per employee and carwash over all carwashes of this owner (owner/developer only).
export async function GET(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session || (session.role !== 'owner' && session.role !== 'developer')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  const from = req.nextUrl.searchParams.get('from') ?? '';
  const to = req.nextUrl.searchParams.get('to') ?? '';
  if (!DAY.test(from) || !DAY.test(to) || from > to) return NextResponse.json({ error: 'Ongeldige periode' }, { status: 400 });
  await dbConnect();
  const siteIds = session.role === 'developer'
    ? (await Site.find({}).select('_id').lean()).map((s) => String(s._id))
    : session.siteIds;
  return NextResponse.json(await planningOverview(siteIds, from, to), { headers: { 'Cache-Control': 'no-store' } });
}
