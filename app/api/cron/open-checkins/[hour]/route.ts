import { NextRequest, NextResponse } from 'next/server';
import { dbConnect } from '@/lib/db/mongoose';
import { OpenCheckinsSent, Site, User } from '@/lib/models';
import { openCheckins } from '@/lib/checkout';
import { brusselsDay } from '@/lib/attendance-hours';
import { sendPushToUser } from '@/lib/push';

const EVENING_HOUR = 20; // in Belgium

// GET /api/cron/open-checkins/[hour] — every evening after 20:00 each owner gets one push with
// everyone still checked in at their carwashes: staff, technicians, jobstudents and external
// companies. Cron times are in UTC, so vercel.json calls it at 18:00 (summer) and 19:00
// (winter), each on its own path; the call at the wrong hour does nothing.
export async function GET(req: NextRequest) {
  // Fail closed: without CRON_SECRET configured, refuse every request.
  const authHeader = req.headers.get('authorization');
  if (!process.env.CRON_SECRET || authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const now = new Date();
  const time = (d: Date) => d.toLocaleTimeString('nl-BE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Brussels' });
  if (Number(time(now).slice(0, 2)) !== EVENING_HOUR) return NextResponse.json({ ok: true, skipped: time(now) });

  await dbConnect();
  const open = await openCheckins(now);
  if (open.length === 0) return NextResponse.json({ ok: true, open: 0, sent: 0 });

  const [sites, owners] = await Promise.all([
    Site.find({ _id: { $in: open.map((o) => o.siteId) } }).select('name').lean(),
    User.find({ role: 'owner', is_active: true, is_demo: { $ne: true }, site_ids: { $in: open.map((o) => o.siteId) } }).select('site_ids').lean(),
  ]);
  const siteName = new Map(sites.map((s) => [String(s._id), s.name as string]));
  let sent = 0;
  for (const owner of owners) {
    const mine = open.filter((o) => (owner.site_ids as unknown[]).some((id) => String(id) === o.siteId));
    try {
      await OpenCheckinsSent.create({ user_id: owner._id, date: brusselsDay(now) });
    } catch {
      continue; // unique index hit: already told today
    }
    await sendPushToUser(String(owner._id), {
      title: `Nog ingecheckt: ${mine.length}`,
      body: mine.map((o) => `${o.name}, ${siteName.get(o.siteId) ?? ''}, sinds ${time(o.since)}`).join('\n').slice(0, 900),
      url: `/logboek?site=${mine[0].siteId}`,
    }).catch(() => {});
    sent++;
  }
  return NextResponse.json({ ok: true, open: open.length, sent });
}
