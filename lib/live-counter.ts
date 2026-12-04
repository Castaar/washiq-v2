import { IntegrationDay, Site, SiteIntegration, WeeklyEntry } from '@/lib/models';
import { brusselsDay } from '@/lib/integrations';

export interface LiveCounter {
  value: number; // current (continuous) tellerstand
  base: number; // last tellerstand from the ingave (or the start count)
  baseDay: string | null; // day of that reading (YYYY-MM-DD), null when unknown
  washesSince: number; // MyCarwash washes after baseDay up to now
  live: boolean; // true when MyCarwash washes were added on top of the ingave
}

// The wash counter right now: the tellerstand of the last ingave (read at the end of
// its day) plus every wash MyCarwash counted after that day, today included. The
// MyCarwash programs that are linked to a Glosiv program match the tunnel counter
// (options such as DIPROF are not washes and stay unlinked). Without a MyCarwash
// koppeling it is just the last ingave, as before.
export async function liveTellerstand(siteId: string): Promise<LiveCounter> {
  const [entry, site, link] = await Promise.all([
    WeeklyEntry.findOne({ site_id: siteId }).sort({ week_start: -1 }).select('tellerstand week_start').lean(),
    Site.findById(siteId).select('start_car_count start_car_count_date').lean(),
    SiteIntegration.findOne({ site_id: siteId, provider: 'mycarwash', enabled: true, external_id: { $ne: '' } }).select('program_map').lean(),
  ]);

  const e = entry as { tellerstand?: number; week_start?: Date } | null;
  const s = site as { start_car_count?: number; start_car_count_date?: Date } | null;
  let base = 0;
  let baseDay: string | null = null;
  if (e && e.tellerstand != null) {
    base = e.tellerstand;
    baseDay = e.week_start ? new Date(e.week_start).toISOString().slice(0, 10) : null;
  } else {
    base = s?.start_car_count ?? 0;
    baseDay = s?.start_car_count_date ? brusselsDay(new Date(s.start_car_count_date)) : null;
  }

  if (!link || !baseDay || base <= 0) return { value: base, base, baseDay, washesSince: 0, live: false };

  const linked = new Set(((link.program_map as { number: number; program_id?: unknown }[] | undefined) ?? [])
    .filter((p) => p.program_id).map((p) => p.number));
  const days = await IntegrationDay.find({ site_id: siteId, provider: 'mycarwash', date: { $gt: baseDay, $lte: brusselsDay(new Date()) } })
    .select('counters').lean();
  let washesSince = 0;
  for (const d of days) {
    for (const c of (d.counters as { number: number; controller?: number; pos?: number }[] | undefined) ?? []) {
      if (linked.has(c.number)) washesSince += c.controller || c.pos || 0;
    }
  }
  return { value: base + washesSince, base, baseDay, washesSince, live: true };
}

export async function currentTellerstand(siteId: string): Promise<number> {
  return (await liveTellerstand(siteId)).value;
}

// Washes MyCarwash counted on one day (linked programs only); null without a koppeling
export async function mycarwashWashesOn(siteId: string, day: string): Promise<number | null> {
  const link = await SiteIntegration.findOne({ site_id: siteId, provider: 'mycarwash', enabled: true, external_id: { $ne: '' } }).select('program_map').lean();
  if (!link) return null;
  const linked = new Set(((link.program_map as { number: number; program_id?: unknown }[] | undefined) ?? [])
    .filter((p) => p.program_id).map((p) => p.number));
  const d = await IntegrationDay.findOne({ site_id: siteId, provider: 'mycarwash', date: day }).select('counters').lean();
  return ((d?.counters as { number: number; controller?: number; pos?: number }[] | undefined) ?? [])
    .filter((c) => linked.has(c.number))
    .reduce((s, c) => s + (c.controller || c.pos || 0), 0);
}
