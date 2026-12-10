'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { DagenVeld } from '@/components/planning/DagenVeld/DagenVeld';
import { leaveBalance, type LeaveEntitlement } from '@/lib/leave-days';
import type { VerlofItem } from '@/lib/verlof';
import card from '@/components/planning/VerlofAanvraag/VerlofAanvraag.module.scss';
import styles from './VakantieSaldo.module.scss';

interface VakantieSaldoProps {
  people: { id: string; name: string; leaveDays: LeaveEntitlement[] }[];
  leaves: VerlofItem[];
  today: string;
  onSaveTotal: (userId: string, year: number, days: number | null) => Promise<boolean>;
}

// Owner: per person the leave days of a year, what is taken or planned and what is left
export function VakantieSaldo({ people, leaves, today, onSaveTotal }: VakantieSaldoProps) {
  const t = useTranslations('planning');
  const locale = useLocale();
  const fmt = (n: number) => n.toLocaleString(locale === 'fr' ? 'fr-BE' : 'nl-BE');
  const thisYear = Number(today.slice(0, 4));
  const [year, setYear] = useState(thisYear);

  return (
    <section className={card.card}>
      <div className={styles.head}>
        <h2 className={card.title}>{t('saldoTitel')}</h2>
        <div className={styles.years} role="group" aria-label={t('saldoJaar')}>
          {[thisYear, thisYear + 1].map((y) => (
            <button key={y} type="button" aria-pressed={year === y} className={[styles.year, year === y ? styles.yearActive : ''].join(' ')} onClick={() => setYear(y)}>{y}</button>
          ))}
        </div>
      </div>
      <p className={card.empty}>{t('saldoUitleg')}</p>
      <ul className={card.list}>
        {people.map((p) => {
          const b = leaveBalance(p.leaveDays, leaves.filter((v) => v.userId === p.id), year, today);
          return (
            <li key={p.id} className={styles.person}>
              <div className={styles.line}>
                <span className={card.period}>{p.name}</span>
                <span className={b.left === null ? card.empty : [styles.left, b.left < 0 ? styles.negative : ''].join(' ')}>
                  {b.left === null ? t('saldoNietIngevuld') : t('saldoOver', { days: fmt(b.left) })}
                </span>
              </div>
              <div className={styles.line}>
                <label className={styles.total}>
                  {t('saldoRecht')}
                  <DagenVeld key={year} value={b.total} label={`${t('saldoRecht')} ${p.name} ${year}`} onSave={(days) => onSaveTotal(p.id, year, days)} />
                </label>
                <span className={styles.detail}>
                  {t('saldoDetail', { taken: fmt(b.taken), planned: fmt(b.planned), requested: fmt(b.requested) })}
                </span>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
