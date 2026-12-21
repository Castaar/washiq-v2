import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import type { OpenOrderLine } from '@/lib/order-requests';
import styles from './BestelOverzicht.module.scss';

// Per carwash: everything requested or on order, whichever way it was entered
export async function BestelOverzicht({ activeSiteId, sites }: { activeSiteId: string; sites: { id: string; name: string; lines: OpenOrderLine[] }[] }) {
  const t = await getTranslations('orders');
  return (
    <section className={styles.card}>
      <h2 className={styles.title}>{t('overzichtTitel')}</h2>
      {sites.map((s) => {
        const requested = s.lines.filter((l) => l.status === 'aangevraagd').length;
        return (
          <details key={s.id} className={styles.site}>
            <summary>
              <strong>{s.name}</strong>
              <span>{s.lines.length === 0 ? t('nietsOpen') : t('overzichtAantal', { requested, ordered: s.lines.length - requested })}</span>
            </summary>
            <ul className={styles.lines}>
              {s.lines.map((l) => (
                <li key={l.key}>
                  <span className={styles[l.status]}>{t(`status.${l.status}`)}</span>
                  <span>{[l.name, l.detail].filter(Boolean).join(' · ')}{l.supplier && ` (${l.supplier})`}</span>
                </li>
              ))}
            </ul>
            {s.id !== activeSiteId && <Link href={`/orders?site=${s.id}`}>{t('openCarwash', { name: s.name })}</Link>}
          </details>
        );
      })}
    </section>
  );
}
