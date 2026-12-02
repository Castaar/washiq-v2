import { NextRequest, NextResponse } from 'next/server';
import { dbConnect } from '@/lib/db/mongoose';
import { SiteIntegration } from '@/lib/models';
import { brusselsDay, syncDays } from '@/lib/integrations';

// GET /api/cron/mycarwash-today — today's MyCarwash counters so far, for every linked
// carwash. Called every few hours by an external scheduler (the Vercel plan allows only
// one cron run per day). The counters rise during the day and restart at 0 the next
// day; the daily integrations-sync fetches the finished day again the next afternoon.
export async function GET(req: NextRequest) {
  const authHeader = req.headers.get('authorization');
  // Fail closed: without CRON_SECRET configured, refuse every request.
  if (!process.env.CRON_SECRET || authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  await dbConnect();
  const today = brusselsDay(new Date());
  const links = await SiteIntegration.find({ provider: 'mycarwash', enabled: true, external_id: { $ne: '' } }).lean();
  const results: { site: string; ok: boolean; error?: string }[] = [];
  for (const l of links) {
    const site = String(l.site_id);
    try {
      await syncDays(l as never, [today]);
      await SiteIntegration.updateOne({ _id: l._id }, { $set: { last_synced_at: new Date(), last_error: '' } });
      results.push({ site, ok: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      await SiteIntegration.updateOne({ _id: l._id }, { $set: { last_error: msg } });
      results.push({ site, ok: false, error: msg });
    }
  }
  return NextResponse.json({ ok: true, day: today, results });
}
