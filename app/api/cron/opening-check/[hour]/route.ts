import { NextRequest, NextResponse } from 'next/server';
import { dbConnect } from '@/lib/db/mongoose';
import { checkAllOpenings } from '@/lib/opening-alert';

// GET /api/cron/opening-check/[hour] — safety net for the opening alert: when its queue
// message didn't arrive, this still tells the owners that nobody has checked in, only later.
// The plan keeps one schedule per path, so each hour (UTC) has its own; the hour isn't used.
export async function GET(req: NextRequest) {
  // Fail closed: without CRON_SECRET configured, refuse every request.
  const authHeader = req.headers.get('authorization');
  if (!process.env.CRON_SECRET || authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  await dbConnect();
  return NextResponse.json({ ok: true, opening: await checkAllOpenings(new Date()) });
}
