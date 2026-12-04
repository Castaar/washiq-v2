import { NextRequest, NextResponse } from 'next/server';
import { dbConnect } from '@/lib/db/mongoose';
import { getSessionFromRequest } from '@/lib/session';
import { canManageSite } from '@/lib/permissions';
import { liveUsage } from '@/lib/live-usage';

// GET /api/live-usage?siteId= — water per wasbeurt today (owner/developer), polled by
// the dashboard's water tank every 15 minutes.
export async function GET(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  const siteId = req.nextUrl.searchParams.get('siteId') ?? '';
  if (!session || !canManageSite(session, siteId)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  await dbConnect();
  return NextResponse.json(await liveUsage(siteId), { headers: { 'Cache-Control': 'no-store' } });
}
