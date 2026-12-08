import { IntegrationDay, SiteIntegration } from '@/lib/models';
import { addDays, brusselsDay } from '@/lib/integrations';
import { waterOverview } from '@/lib/water';

export interface LiveUsage {
  waterLiters: number; // today so far
  waterUntilHour: number | null; // Shayp reports per finished hour
  washes: number; // today so far (MyCarwash, linked programs)
  litersPerWash: number | null; // today; null while there are no washes yet
  avgLitersPerWash: number | null; // typical day of the last 30 (median, so a leak day doesn't skew it)
  updatedAt: string | null; // latest fetch of either source (ISO)
  wellWater: boolean; // a typical wash uses (almost) no city water: runs on well water
}

// Water per wasbeurt today, from the Shayp meter (account API, reported during the
// day) and the MyCarwash counters. Water lags up to an hour behind the counters, so
// the figure is a close estimate during the day. Null without both koppelingen.
export async function liveUsage(siteId: string): Promise<LiveUsage | null> {
  const [water, wash] = await Promise.all([
    SiteIntegration.findOne({ site_id: siteId, provider: 'shayp', enabled: true, external_id: { $ne: '' } }).select('_id').lean(),
    SiteIntegration.findOne({ site_id: siteId, provider: 'mycarwash', enabled: true, external_id: { $ne: '' } }).select('program_map').lean(),
  ]);
  if (!water || !wash) return null;

  const today = brusselsDay(new Date());
  const [w, m] = await Promise.all([
    IntegrationDay.findOne({ site_id: siteId, provider: 'shayp', date: today }).select('water_liters water_hours_known fetched_at').lean(),
    IntegrationDay.findOne({ site_id: siteId, provider: 'mycarwash', date: today }).select('counters fetched_at').lean(),
  ]);
  const linked = new Set(((wash.program_map as { number: number; program_id?: unknown }[] | undefined) ?? [])
    .filter((p) => p.program_id).map((p) => p.number));
  const washes = ((m?.counters as { number: number; controller?: number; pos?: number }[] | undefined) ?? [])
    .filter((c) => linked.has(c.number))
    .reduce((s, c) => s + (c.controller || c.pos || 0), 0);

  const yesterday = addDays(today, -1);
  const past = await waterOverview(siteId, addDays(today, -30), yesterday);
  // Median of the daily liters per wasbeurt: one day with a leak would pull a plain
  // average far up and make every normal day look low
  const perDay = past.days.filter((d) => d.washes && d.washes > 0).map((d) => d.total / (d.washes as number)).sort((a, b) => a - b);
  const mid = Math.floor(perDay.length / 2);
  const avgLitersPerWash = perDay.length === 0 ? null : Math.round(perDay.length % 2 ? perDay[mid] : (perDay[mid - 1] + perDay[mid]) / 2);
  // A typical wasbeurt uses (almost) no city water: the carwash runs on well water
  // (Ninove); the meter only shows the little city water that is used
  const wellWater = avgLitersPerWash !== null && avgLitersPerWash < 2;

  // Only today's figures from the account API carry the reported hours. None reported
  // yet: nothing to show, except on well water, where a day without city water is
  // normal (the tank stays with 0 L and the well-water note)
  const hoursKnown = !!w && !!w.water_hours_known;
  if (!hoursKnown && !wellWater) return null;
  const waterLiters = hoursKnown ? ((w!.water_liters as number) ?? 0) : 0;

  // No city water today and the last 3 days either: the carwash runs on other water
  const last3 = past.days.slice(-3);
  if (!wellWater && waterLiters === 0 && last3.length === 3 && last3.every((d) => d.total === 0)) return null;

  const times = [hoursKnown ? w!.fetched_at : null, m?.fetched_at].filter(Boolean).map((d) => new Date(d as Date).getTime());
  return {
    waterLiters,
    waterUntilHour: hoursKnown ? ((w!.water_hours_known as number) ?? null) : null,
    washes,
    litersPerWash: washes > 0 ? Math.round(waterLiters / washes) : null,
    avgLitersPerWash,
    wellWater,
    updatedAt: times.length ? new Date(Math.max(...times)).toISOString() : null,
  };
}
