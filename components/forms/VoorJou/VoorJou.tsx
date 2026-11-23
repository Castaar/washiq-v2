import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import styles from './VoorJou.module.scss';

export interface VoorJouOpdracht {
  id: string;
  date: string; // YYYY-MM-DD
  text: string;
  forEveryone: boolean;
}

export interface VoorJouShift {
  id: string;
  date: string; // YYYY-MM-DD
  start: string;
  end: string;
  note: string;
}

// Open opdrachten and upcoming shifts for the logged-in person, on the page they open
// first. A safety net next to the push notifications: when a push does not arrive
// (notifications off, app not on the home screen), they still see it here.
export async function VoorJou({
  siteId,
  locale,
  opdrachten,
  shifts,
}: {
  siteId: string;
  locale: string;
  opdrachten: VoorJouOpdracht[];
  shifts: VoorJouShift[];
}) {
  if (opdrachten.length === 0 && shifts.length === 0) return null;
  const t = await getTranslations('voorJou');
  const dateLocale = locale === 'fr' ? 'fr-BE' : 'nl-BE';
  const fmtDay = (d: string) =>
    new Date(`${d}T12:00:00Z`).toLocaleDateString(dateLocale, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/Brussels' });

  return (
    <section className={styles.card} aria-label={t('titel')}>
      {opdrachten.length > 0 && (
        <div className={styles.block}>
          <div className={styles.head}>
            <h2 className={styles.title}>{t('openOpdrachten', { count: opdrachten.length })}</h2>
            <Link href={`/opdrachten?site=${siteId}`} className={styles.more}>{t('bekijkAlle')}</Link>
          </div>
          <ul className={styles.list}>
            {opdrachten.map((o) => (
              <li key={o.id}>
                <Link href={`/opdrachten?site=${siteId}&item=${o.id}`} className={styles.item}>
                  <span className={styles.itemText}>{o.text}</span>
                  <span className={styles.itemMeta}>
                    {fmtDay(o.date)}{o.forEveryone ? ` · ${t('voorIedereen')}` : ''}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      {shifts.length > 0 && (
        <div className={styles.block}>
          <div className={styles.head}>
            <h2 className={styles.title}>{t('jouwPlanning')}</h2>
            <Link href={`/planning?site=${siteId}`} className={styles.more}>{t('bekijkAlle')}</Link>
          </div>
          <ul className={styles.list}>
            {shifts.map((s) => (
              <li key={s.id}>
                <Link href={`/planning?site=${siteId}&item=${s.id}`} className={styles.item}>
                  <span className={styles.itemText}>{fmtDay(s.date)} · {s.start} – {s.end}</span>
                  {s.note && <span className={styles.itemMeta}>{s.note}</span>}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
