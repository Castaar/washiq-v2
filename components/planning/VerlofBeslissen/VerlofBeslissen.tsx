'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import type { VerlofItem } from '@/lib/verlof';
import { DagenVeld } from '@/components/planning/DagenVeld/DagenVeld';
import { leaveBalance, leaveDays, type LeaveEntitlement } from '@/lib/leave-days';
import styles from './VerlofBeslissen.module.scss';

interface VerlofBeslissenProps {
  requests: VerlofItem[]; // open requests
  approved: VerlofItem[];
  shiftCounts: Record<string, number>; // per request: shifts already planned in that period
  people: { id: string; leaveDays: LeaveEntitlement[] }[];
  today: string;
  fmtDay: (date: string) => string;
  onSaveDays: (id: string, days: number | null) => Promise<boolean>;
  onDecided: (item: VerlofItem) => void;
}

// Owner: the open leave requests, to approve or refuse
export function VerlofBeslissen({ requests, approved, shiftCounts, people, today, fmtDay, onSaveDays, onDecided }: VerlofBeslissenProps) {
  const t = useTranslations('planning');
  const locale = useLocale();
  const fmt = (n: number) => n.toLocaleString(locale === 'fr' ? 'fr-BE' : 'nl-BE');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');

  if (requests.length === 0) return null;

  async function decide(id: string, status: 'goedgekeurd' | 'geweigerd') {
    setBusyId(id);
    setError('');
    try {
      const res = await fetch(`/api/verlof/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      if (res.ok) onDecided((await res.json()) as VerlofItem);
      else setError(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? t('opslaanMisluktOpnieuw'));
    } catch {
      setError(t('geenVerbinding'));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className={styles.card}>
      <h2 className={styles.title}>{t('verlofAanvragenOpen', { count: requests.length })}</h2>
      {requests.map((r) => {
        const clash = approved.filter((v) => v.userId !== r.userId && v.startDate <= r.endDate && v.endDate >= r.startDate);
        // What is left before this request, in the year it starts
        const { left } = leaveBalance(people.find((p) => p.id === r.userId)?.leaveDays ?? [], approved.filter((v) => v.userId === r.userId), Number(r.startDate.slice(0, 4)), today);
        return (
          <div key={r.id} className={styles.request}>
            <div className={styles.info}>
              <span className={styles.name}>{r.userName}</span>
              <span>{r.startDate === r.endDate ? fmtDay(r.startDate) : `${fmtDay(r.startDate)} – ${fmtDay(r.endDate)}`}</span>
              <label className={styles.days}>
                <DagenVeld value={leaveDays(r)} label={t('aantalVerlofdagen')} onSave={(days) => onSaveDays(r.id, days)} />
                {t('verlofdagen')}
                {left !== null && <span className={leaveDays(r) > left ? styles.warn : styles.note}>{t('saldoNogOver', { days: fmt(left) })}</span>}
              </label>
              {r.note && <span className={styles.note}>{r.note}</span>}
              {clash.length > 0 && <span className={styles.warn}>{t('verlofBezet', { names: [...new Set(clash.map((v) => v.userName))].join(', ') })}</span>}
              {shiftCounts[r.id] > 0 && <span className={styles.warn}>{t('verlofShiften', { count: shiftCounts[r.id] })}</span>}
            </div>
            <div className={styles.actions}>
              <button type="button" className={styles.refuse} disabled={busyId !== null} onClick={() => decide(r.id, 'geweigerd')}>{t('verlofWeigeren')}</button>
              <button type="button" className={styles.approve} disabled={busyId !== null} onClick={() => decide(r.id, 'goedgekeurd')}>{t('verlofGoedkeuren')}</button>
            </div>
          </div>
        );
      })}
      {error && <p className={styles.error} role="alert">{error}</p>}
    </section>
  );
}
