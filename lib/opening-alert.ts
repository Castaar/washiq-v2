import { send } from '@vercel/queue';
import { AttendanceLog, OpeningAlertSent, Planning, Site, User } from '@/lib/models';
import { brusselsDay } from '@/lib/attendance-hours';
import { brusselsInstant } from '@/lib/dates';
import { ALERT_MINUTES, isOpenOn, openingHoursOf } from '@/lib/opening';
import { sendPushToUser } from '@/lib/push';

// Nobody checked in 20 minutes before opening: a push to the owners of that carwash.
// The Vercel plan starts a cron job anywhere within its hour, too vague for this. So the
// early-morning job puts one delayed message per carwash on a queue, which arrives on time
// (app/api/queues/opening-alert). Should that fail, the opening-check jobs catch it later.

export const OPENING_TOPIC = 'opening-alert';

const alertAt = (day: string, open: string) => new Date(brusselsInstant(day, `${open}:00`).getTime() - ALERT_MINUTES * 60e3);

export async function scheduleOpeningAlerts(now: Date): Promise<{ site: string; result: string }[]> {
  const day = brusselsDay(now);
  const results: { site: string; result: string }[] = [];
  for (const site of await Site.find({ opening_hours: { $ne: null } }).select('name opening_hours').lean()) {
    const hours = openingHoursOf(site);
    if (!hours || !isOpenOn(hours, day)) continue;
    const seconds = Math.ceil((alertAt(day, hours.open).getTime() - now.getTime()) / 1000);
    try {
      if (seconds <= 0) {
        results.push({ site: site.name as string, result: await checkOpening(String(site._id), now) });
      } else {
        // A few seconds extra: arriving early would skip the check
        await send(OPENING_TOPIC, { siteId: String(site._id) }, { delaySeconds: seconds + 5, idempotencyKey: `${String(site._id)}-${day}` });
        results.push({ site: site.name as string, result: `gepland over ${seconds} s` });
      }
    } catch (err) {
      console.error('[opening-alert] not scheduled', site.name, err);
      results.push({ site: site.name as string, result: 'niet gepland' });
    }
  }
  return results;
}

export async function checkOpening(siteId: string, now: Date): Promise<string> {
  const site = await Site.findById(siteId).select('name opening_hours').lean();
  const hours = openingHoursOf(site);
  const day = brusselsDay(now);
  if (!site || !hours || !isOpenOn(hours, day)) return 'gesloten';
  if (now < alertAt(day, hours.open)) return 'te vroeg';
  if (now >= brusselsInstant(day, `${hours.close}:00`)) return 'te laat';

  // An external company on site doesn't open the carwash
  const arrived = await AttendanceLog.exists({
    site_id: siteId, type: 'opening', person_type: { $ne: 'technician_extern' }, timestamp: { $gte: brusselsInstant(day, '00:00:00'), $lte: now },
  });
  if (arrived) return 'aanwezig';

  try {
    await OpeningAlertSent.create({ site_id: siteId, date: day });
  } catch {
    return 'al gemeld'; // unique index hit
  }
  const [owners, shifts] = await Promise.all([
    User.find({ role: 'owner', is_active: true, is_demo: { $ne: true }, site_ids: siteId }).select('_id').lean(),
    Planning.find({ site_id: siteId, date: new Date(day) }).select('user_name start_time').sort({ start_time: 1 }).lean(),
  ]);
  const planned = shifts.map((s) => `${s.user_name} (${s.start_time})`).join(', ');
  await Promise.allSettled(owners.map((o) => sendPushToUser(String(o._id), {
    title: `Nog niemand ingelogd · ${site.name}`,
    body: `Opening om ${hours.open}. ${planned ? `Gepland: ${planned}` : 'Er is niemand ingepland.'}`.slice(0, 300),
    url: `/logboek?site=${siteId}`,
  })));
  return 'gemeld';
}

export async function checkAllOpenings(now: Date): Promise<{ site: string; result: string }[]> {
  const sites = await Site.find({ opening_hours: { $ne: null } }).select('name').lean();
  return Promise.all(sites.map(async (s) => ({ site: s.name as string, result: await checkOpening(String(s._id), now) })));
}
