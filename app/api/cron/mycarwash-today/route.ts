import { NextRequest, NextResponse } from 'next/server';
import { dbConnect } from '@/lib/db/mongoose';
import { IntegrationConnection, SiteIntegration } from '@/lib/models';
import { brusselsDay, isShaypAccountApi, syncDays } from '@/lib/integrations';
import { waterAlerts } from '@/lib/water-alerts';

// GET /api/cron/mycarwash-today — today's figures so far, for every linked carwash:
// MyCarwash counters, and water from Shayp meters on the account API (login; the
// public API only serves data 12 hours late). Once the night is in (from 07:00), a
// water meter that ran all night triggers the "water stopt niet" push the same day.
// Called every few hours by an external scheduler (the Vercel plan allows only one
// cron run per day). Counters rise during the day and restart at 0 the next day; the
// daily integrations-sync fetches the finished day again the next afternoon.
export async function GET(req: NextRequest) {
  const authHeader = req.headers.get('authorization');
  // Fail closed: without CRON_SECRET configured, refuse every request.
  if (!process.env.CRON_SECRET || authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  await dbConnect();
  const today = brusselsDay(new Date());
  const shaypAccountConnIds = new Set((await IntegrationConnection.find({ provider: 'shayp' }).select('provider username').lean())
    .filter((c) => isShaypAccountApi(c as never)).map((c) => String(c._id)));
  const all = await SiteIntegration.find({ enabled: true, external_id: { $ne: '' } }).lean();
  const links = all.filter((l) => l.provider === 'mycarwash' || (l.provider === 'shayp' && shaypAccountConnIds.has(String(l.connection_id))));
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Brussels', hour: '2-digit', hour12: false }).format(new Date())) % 24;
  const results: { site: string; provider: string; ok: boolean; alerts?: number; error?: string }[] = [];
  for (const l of links) {
    const site = String(l.site_id);
    try {
      await syncDays(l as never, [today]);
      const alerts = l.provider === 'shayp' && hour >= 7 ? await waterAlerts(site, [today], { onlyContinuous: true }) : undefined;
      await SiteIntegration.updateOne({ _id: l._id }, { $set: { last_synced_at: new Date(), last_error: '' } });
      results.push({ site, provider: l.provider as string, ok: true, alerts });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      await SiteIntegration.updateOne({ _id: l._id }, { $set: { last_error: msg } });
      results.push({ site, provider: l.provider as string, ok: false, error: msg });
    }
  }
  return NextResponse.json({ ok: true, day: today, results });
}
