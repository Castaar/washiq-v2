import { IntegrationDay, Site } from '@/lib/models';
import { addDays } from '@/lib/integrations';
import { waterAnomaly, waterOverview } from '@/lib/water';
import { notifySiteManagersNow } from '@/lib/push';

// Leak / unusual-use pushes for the given days (one per day and site). With
// onlyContinuous, only the "water does not stop at night" check runs: usable on a day
// that is still running, once its night hours (00–06) are in.
export async function waterAlerts(siteId: string, days: string[], opts: { onlyContinuous?: boolean } = {}): Promise<number> {
  const last = days[days.length - 1];
  const overview = await waterOverview(siteId, addDays(days[0], -14), last);
  const site = await Site.findById(siteId).select('name').lean();
  const name = (site?.name as string) ?? '';
  let sent = 0;
  for (const date of days) {
    const day = overview.days.find((d) => d.date === date);
    if (!day) continue;
    const already = await IntegrationDay.findOne({ site_id: siteId, provider: 'shayp', date, alert_sent_at: { $ne: null } }).select('_id').lean();
    if (already) continue;
    const previous = overview.days.filter((d) => d.date < date && d.date >= addDays(date, -14));
    const a = waterAnomaly(day, previous);
    if (!a || (opts.onlyContinuous && a.kind !== 'continuous')) continue;
    const when = date.split('-').reverse().join('/');
    const fmt = (n: number) => n.toLocaleString('nl-BE');
    await notifySiteManagersNow(siteId, a.kind === 'leak'
      ? { title: `Mogelijk waterlek — ${name}`, body: `Shayp mat ${fmt(a.liters)} L lekverlies op ${when}. Controleer kranen, kleppen en leidingen.`, url: `/water?site=${siteId}` }
      : a.kind === 'continuous'
      ? { title: `Dringend: water stopt niet — ${name}`, body: `Op ${when} liep er de hele nacht water, elk uur minstens ${fmt(a.perHour ?? 0)} L (${fmt(a.liters)} L buiten de openingsuren). Mogelijk lek, of een klep of vlotter die openstaat. Laat dit zo snel mogelijk nakijken.`, url: `/water?site=${siteId}` }
      : { title: `Ongewoon waterverbruik buiten openingsuren — ${name}`, body: `${fmt(a.liters)} L buiten de openingsuren op ${when}, meer dan normaal. Osmose, ontharder of een lek?`, url: `/water?site=${siteId}` });
    await IntegrationDay.updateOne({ site_id: siteId, provider: 'shayp', date }, { $set: { alert_sent_at: new Date() } });
    sent++;
  }
  return sent;
}
