import { NextRequest, NextResponse } from 'next/server';
import { dbConnect } from '@/lib/db/mongoose';
import { CheckoutReminderSent } from '@/lib/models';
import { forgottenCheckouts } from '@/lib/checkout';
import { sendPushToUser } from '@/lib/push';

// GET /api/cron/checkout-reminder/[hour] — called several times a day by Vercel Cron. The plan
// runs each entry once a day and keeps one schedule per path, so every hour (UTC) in
// vercel.json has its own path; the hour itself is not used. Whoever is still checked in after
// their shift gets one push per arrival; for a jobstudent it goes to who registered them.
export async function GET(req: NextRequest) {
  // Fail closed: without CRON_SECRET configured, refuse every request.
  const authHeader = req.headers.get('authorization');
  if (!process.env.CRON_SECRET || authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  await dbConnect();
  const results: { name: string; sent: boolean }[] = [];
  for (const f of await forgottenCheckouts(new Date())) {
    try {
      await CheckoutReminderSent.create({ log_id: f.logId });
    } catch {
      results.push({ name: f.name, sent: false }); // unique index hit: already reminded
      continue;
    }
    const since = f.since.toLocaleTimeString('nl-BE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Brussels' });
    await sendPushToUser(f.userId, f.named
      ? { title: `${f.name} is nog niet uitgecheckt`, body: `Ingecheckt om ${since}. Vergeten? Registreer het vertrek in het logboek.`, url: `/logboek?site=${f.siteId}` }
      : { title: 'Je bent nog niet uitgecheckt', body: `Je bent ingecheckt sinds ${since}. Ben je het uitchecken vergeten? Werk je nog, dan hoef je niets te doen.`, url: `/logboek?site=${f.siteId}` },
    ).catch(() => {});
    results.push({ name: f.name, sent: true });
  }
  return NextResponse.json({ ok: true, results });
}
