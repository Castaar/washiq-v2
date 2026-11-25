import { cookies } from 'next/headers';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { Types } from 'mongoose';
import { getLocale, getTranslations } from 'next-intl/server';
import { NavBar } from '@/components/layout/NavBar/NavBar';
import { dbConnect } from '@/lib/db/mongoose';
import { ActivityLog, AttendanceLog, Defect, MaintenanceLog, Opdracht, Site, User } from '@/lib/models';
import { getSession } from '@/lib/session';
import { filterSitesForUser, resolveActiveSite } from '@/lib/getUserSites';
import { brusselsInstant } from '@/lib/dates';
import { addDays } from '@/lib/integrations';
import { buildSessions, formatHours } from '@/lib/attendance-hours';
import styles from './page.module.scss';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[a-f0-9]{24}$/;

type Item = { at: Date; title: string; detail?: string; href?: string };

// What one person (typically a technician) did on one day at one carwash: arrival and
// departure, maintenance checked off, defects resolved or reported, reactions and
// opdrachten done. `person` is a user id, or "x:<name>" for an external technician
// without an account (only the logboek registrations exist for them).
export default async function DagoverzichtPage({
  searchParams,
}: {
  searchParams: Promise<{ site?: string; date?: string; person?: string }>;
}) {
  const { site, date, person } = await searchParams;
  await dbConnect();
  const session = await getSession();
  if (!session || (session.role !== 'owner' && session.role !== 'developer')) redirect('/');
  const t = await getTranslations('dagoverzicht');
  const locale = await getLocale();
  const loc = locale === 'fr' ? 'fr-BE' : 'nl-BE';
  const cookieSite = (await cookies()).get('glosiv_active_site')?.value;

  const [siteDocs, userDoc] = await Promise.all([
    Site.find({}).select('_id name location site_type').lean(),
    User.findById(session.userId).select('site_ids role').lean(),
  ]);
  const userRole = (userDoc?.role as string) ?? session.role;
  const userSiteIds = ((userDoc?.site_ids as Types.ObjectId[]) ?? []).map((id) => id.toString());
  const allowedSites = filterSitesForUser(siteDocs as Parameters<typeof filterSitesForUser>[0], userSiteIds, userRole);
  const siteId = resolveActiveSite(allowedSites, site ?? cookieSite) || null;
  if (!siteId || !date || !DAY.test(date) || !person) redirect('/');
  const siteName = allowedSites.find((s) => s.id === siteId)?.name ?? '';

  const isExtern = person.startsWith('x:');
  const userId = !isExtern && ID.test(person) ? person : null;
  if (!isExtern && !userId) redirect('/');
  const personUser = userId ? await User.findById(userId).select('name role').lean() : null;
  const name = isExtern ? person.slice(2) : ((personUser?.name as string) ?? '');

  const from = brusselsInstant(date, '00:00:00');
  const to = brusselsInstant(addDays(date, 1), '00:00:00');
  const inDay = { $gte: from, $lt: to };
  const sameName = new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');

  const attendance = await AttendanceLog.find({
    site_id: siteId,
    timestamp: inDay,
    ...(userId ? { user_id: userId, person_type: 'employee' } : { person_type: 'technician_extern', user_name: sameName }),
  }).sort({ timestamp: 1 }).lean();

  const [maintenance, resolved, reported, reactions, opdrachten] = userId
    ? await Promise.all([
        MaintenanceLog.find({ site_id: siteId, done_at: inDay, $or: [{ done_by: userId }, { done_by_name: sameName }] })
          .populate('task_id', 'description').lean(),
        Defect.find({ site_id: siteId, resolved_at: inDay, resolved_by_name: sameName }).select('omschrijving resolved_at').lean(),
        Defect.find({ site_id: siteId, created_at: inDay, reported_by: userId }).select('omschrijving ernst created_at').lean(),
        ActivityLog.find({ site_id: siteId, created_at: inDay, performed_by: userId, action_type: 'comment' }).select('text ref_type ref_id created_at').lean(),
        Opdracht.find({ site_id: siteId, done_at: inDay, done_by_name: sameName }).select('text done_at').lean(),
      ])
    : [[], [], [], [], []];

  const fmtTime = (d: Date) => d.toLocaleTimeString(loc, { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Brussels' });
  const typeLabel: Record<string, string> = {
    opening: t('aangekomen'),
    sluiting: t('vertrokken'),
    pauze_start: t('pauzeStart'),
    pauze_einde: t('pauzeEinde'),
  };

  const items: Item[] = [
    ...attendance.map((a): Item => ({
      at: a.timestamp as Date,
      title: typeLabel[a.type as string] ?? (a.type as string),
      detail: [(a.note as string) || '', isExtern && a.registered_by_name ? t('geregistreerdDoor', { name: a.registered_by_name as string }) : '']
        .filter(Boolean).join(' · ') || undefined,
    })),
    ...maintenance.map((m): Item => ({
      at: m.done_at as Date,
      title: t('onderhoud', { task: ((m.task_id as unknown as { description?: string } | null)?.description) ?? '' }),
      detail: (m.notes as string) || undefined,
      href: `/onderhouden?site=${siteId}`,
    })),
    ...resolved.map((d): Item => ({
      at: d.resolved_at as Date,
      title: t('defectOpgelost'),
      detail: (d.omschrijving as string) || undefined,
      href: `/incidenten?site=${siteId}&item=${(d._id as Types.ObjectId).toString()}`,
    })),
    ...reported.map((d): Item => ({
      at: d.created_at as Date,
      title: t('defectGemeld'),
      detail: (d.omschrijving as string) || undefined,
      href: `/incidenten?site=${siteId}&item=${(d._id as Types.ObjectId).toString()}`,
    })),
    ...reactions.map((r): Item => ({
      at: r.created_at as Date,
      title: t('reactie'),
      detail: (r.text as string) || undefined,
      href: ['defect', 'incident_schade', 'incident_ehbo'].includes(r.ref_type as string)
        ? `/incidenten?site=${siteId}&item=${String(r.ref_id)}`
        : undefined,
    })),
    ...opdrachten.map((o): Item => ({
      at: o.done_at as Date,
      title: t('opdrachtAfgewerkt'),
      detail: (o.text as string) || undefined,
      href: `/opdrachten?site=${siteId}&item=${(o._id as Types.ObjectId).toString()}`,
    })),
  ].sort((a, b) => a.at.getTime() - b.at.getTime());

  const sessions = buildSessions(attendance as never);
  const worked = sessions.reduce((s, x) => s + x.hours, 0);
  const openSince = sessions.find((x) => !x.end)?.start ?? null;
  const span = sessions.filter((x) => x.end).map((x) => `${fmtTime(x.start)} → ${fmtTime(x.end as Date)}`).join(', ');
  const dayLabel = new Date(`${date}T12:00:00Z`).toLocaleDateString(loc, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const nav = (d: string) => `/dagoverzicht?site=${siteId}&date=${d}&person=${encodeURIComponent(person)}`;

  return (
    <div className={styles.root}>
      <NavBar sites={allowedSites} activeSiteId={siteId} backHref={`/?site=${siteId}`} />
      <main className={styles.main}>
        <div className={styles.card}>
          <div className={styles.header}>
            <h1 className={styles.title}>{t('titel', { name: name || t('onbekend') })}</h1>
            <p className={styles.subtitle}>
              {siteName} · {isExtern ? t('externeTechnieker') : personUser?.role === 'technician' ? t('technieker') : t('medewerker')}
            </p>
          </div>

          <div className={styles.dayNav}>
            <Link href={nav(addDays(date, -1))} className={styles.navBtn} aria-label={t('vorigeDag')}>‹</Link>
            <span className={styles.dayLabel}>{dayLabel}</span>
            <Link href={nav(addDays(date, 1))} className={styles.navBtn} aria-label={t('volgendeDag')}>›</Link>
          </div>

          {(span || openSince) && (
            <p className={styles.summary}>
              {[span ? `${span} · ${t('gewerkt', { uren: formatHours(worked, locale) })}` : '', openSince ? t('aanwezigSinds', { tijd: fmtTime(openSince) }) : '']
                .filter(Boolean).join(' · ')}
            </p>
          )}

          {items.length === 0 ? (
            <p className={styles.empty}>{t('niets')}</p>
          ) : (
            <ul className={styles.list}>
              {items.map((it, i) => {
                const body = (
                  <>
                    <span className={styles.time}>{fmtTime(it.at)}</span>
                    <span className={styles.text}>
                      <span className={styles.itemTitle}>{it.title}</span>
                      {it.detail && <span className={styles.itemDetail}>{it.detail}</span>}
                    </span>
                  </>
                );
                return (
                  <li key={i}>
                    {it.href ? <Link href={it.href} className={styles.item}>{body}</Link> : <div className={styles.item}>{body}</div>}
                  </li>
                );
              })}
            </ul>
          )}

          {isExtern && <p className={styles.note}>{t('externUitleg')}</p>}
        </div>
      </main>
    </div>
  );
}
