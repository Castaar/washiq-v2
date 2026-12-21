import type { Types } from 'mongoose';
import { AgendaEvent, AgendaReminderSent, Planning, Site, User } from '@/lib/models';
import { sendPushToUser } from '@/lib/push';

// The day before something on the agenda, a push tells the people concerned. A general item
// (kuisdag, ...) goes to everyone of that carwash; an interior cleaning or a company's visit
// to the owners and whoever works that day (everyone when nobody is planned).

const TITLE = { algemeen: 'Morgen', interieur: 'Morgen interieurreiniging', firma: 'Morgen externe firma' } as const;

// Tomorrow in Belgium, as YYYY-MM-DD
export function tomorrowInBrussels(): string {
  const d = new Date(`${new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Brussels' }).slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

// Everything on tomorrow's agenda, or one item just added for tomorrow (`exclude`: who added it)
export async function remindAgenda(only?: { id: string; exclude: string }): Promise<{ text: string; sentTo: number }[]> {
  const day = tomorrowInBrussels();
  const events = await AgendaEvent.find({ date: new Date(day), ...(only ? { _id: only.id } : {}) }).sort({ time: 1 }).lean();
  const results: { text: string; sentTo: number }[] = [];

  for (const e of events) {
    try {
      // Unique per item and day: never twice, but again when it moves to another day
      await AgendaReminderSent.create({ event_id: e._id, date: day });
    } catch {
      continue;
    }
    const [site, team, shifts] = await Promise.all([
      Site.findById(e.site_id).select('name').lean(),
      User.find({ is_active: true, is_demo: { $ne: true }, role: { $in: ['owner', 'employee', 'technician'] }, site_ids: e.site_id }).select('_id role').lean(),
      Planning.find({ site_id: e.site_id, date: new Date(day) }).select('user_id').lean(),
    ]);
    const kind = (e.kind as keyof typeof TITLE) ?? 'algemeen';
    const planned = shifts.map((s) => String(s.user_id));
    const everyone = kind === 'algemeen' || planned.length === 0;
    const to = new Set([...team.filter((u) => everyone || u.role === 'owner').map((u) => String(u._id as Types.ObjectId)), ...planned]);
    if (only) to.delete(only.exclude);

    // A customer's name stays out of the notification: it can show on a locked phone
    const what = kind === 'interieur' ? [e.car_type, e.treatment].filter(Boolean).join(', ') : (e.text as string);
    await Promise.allSettled([...to].map((id) => sendPushToUser(id, {
      title: `${TITLE[kind]}${e.time ? ` om ${e.time}` : ''}${site?.name ? ` · ${site.name}` : ''}`,
      body: what.slice(0, 200),
      url: `/planning?site=${String(e.site_id)}&week=${day}`,
    })));
    results.push({ text: what, sentTo: to.size });
  }
  return results;
}
