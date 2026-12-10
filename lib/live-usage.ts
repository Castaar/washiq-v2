import { IntegrationDay, SiteIntegration } from '@/lib/models';
import { addDays, brusselsDay } from '@/lib/integrations';
import { linkedPrograms, MIN_WASHES_PER_DAY, washesOf, waterOverview } from '@/lib/water';

export interface LiveUsage {
  day: string; // YYYY-MM-DD
  isToday: boolean;
  measured: boolean; // false: no water measurement on that (past) day
  waterLiters: number; // that day (today: so far)
  waterUntilHour: number | null; // today: Shayp reports per finished hour
  washes: number; // that day (MyCarwash, linked programs)
  litersPerWash: number | null; // null without a measurement or with too few washes to divide by
  avgLitersPerWash: number | null; // typical day of the 30 before (median, so a leak day doesn't skew it)
  avgLitersPerDay: number | null; // water on a typical day of the 30 before (median)
  updatedAt: string | null; // today: latest fetch of either source (ISO)
  wellWater: boolean; // a typical wash uses (almost) no city water: runs on well water
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return Math.round(s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2);
}

// Glosiv Water Control: water per wasbeurt on one day (default today), from the Shayp
// meter (account API, reported during the day) and the MyCarwash counters. Water lags up
// to an hour behind the counters, so today's figure is a close estimate. Null without
// both koppelingen, and for a day in the future.
export async function liveUsage(siteId: string, viewedDay?: string): Promise<LiveUsage | null> {
  const today = brusselsDay(new Date());
  const day = viewedDay ?? today;
  if (day > today) return null;
  const isToday = day === today;

  const [water, wash] = await Promise.all([
    SiteIntegration.exists({ site_id: siteId, provider: 'shayp', enabled: true, external_id: { $ne: '' } }),
    SiteIntegration.exists({ site_id: siteId, provider: 'mycarwash', enabled: true, external_id: { $ne: '' } }),
  ]);
  if (!water || !wash) return null;

  const [w, m, linked, past] = await Promise.all([
    IntegrationDay.findOne({ site_id: siteId, provider: 'shayp', date: day }).select('water_liters water_hours_known fetched_at').lean(),
    IntegrationDay.findOne({ site_id: siteId, provider: 'mycarwash', date: day }).select('counters fetched_at').lean(),
    linkedPrograms(siteId),
    waterOverview(siteId, addDays(day, -30), addDays(day, -1)),
  ]);
  const washes = washesOf(m?.counters as Parameters<typeof washesOf>[0], linked);

  // Median of the daily liters per wasbeurt: one day with a leak would pull a plain
  // average far up and make every normal day look low
  const busyDays = past.days.filter((d) => (d.washes ?? 0) >= MIN_WASHES_PER_DAY);
  const avgLitersPerWash = median(busyDays.map((d) => d.total / (d.washes as number)));
  const avgLitersPerDay = median(busyDays.map((d) => d.total));
  // A typical wasbeurt uses (almost) no city water: the carwash runs on well water
  // (Ninove); the meter only shows the little city water that is used
  const wellWater = avgLitersPerWash !== null && avgLitersPerWash < 2;

  // Only today's figures from the account API carry the reported hours. None reported
  // yet: nothing to show, except on well water, where a day without city water is
  // normal (the tank stays with 0 L and the well-water note)
  const measured = !!w && (!isToday || !!w.water_hours_known);
  if (isToday && !measured && !wellWater) return null;
  const waterLiters = measured ? ((w!.water_liters as number) ?? 0) : 0;

  // No city water today and the last 3 days either: the carwash runs on other water
  const last3 = past.days.slice(-3);
  if (isToday && !wellWater && waterLiters === 0 && last3.length === 3 && last3.every((d) => d.total === 0)) return null;

  const known = measured || wellWater;
  const times = isToday ? [measured ? w!.fetched_at : null, m?.fetched_at].filter(Boolean).map((d) => new Date(d as Date).getTime()) : [];
  return {
    day,
    isToday,
    measured: known,
    waterLiters,
    waterUntilHour: isToday && measured ? ((w!.water_hours_known as number) ?? null) : null,
    washes,
    litersPerWash: known && washes >= MIN_WASHES_PER_DAY ? Math.round(waterLiters / washes) : null,
    avgLitersPerWash,
    avgLitersPerDay,
    wellWater,
    updatedAt: times.length ? new Date(Math.max(...times)).toISOString() : null,
  };
}
