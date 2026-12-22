import { NextRequest, NextResponse } from 'next/server';
import { dbConnect } from '@/lib/db/mongoose';
import { remindAgendaToday } from '@/lib/agenda-reminder';

// GET /api/cron/agenda-today — called once early in the morning by Vercel Cron: what is on
// today's agenda, to the owners and whoever works that day.
export async function GET(req: NextRequest) {
  // Fail closed: without CRON_SECRET configured, refuse every request.
  const authHeader = req.headers.get('authorization');
  if (!process.env.CRON_SECRET || authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  await dbConnect();
  return NextResponse.json({ ok: true, agenda: await remindAgendaToday() });
}
