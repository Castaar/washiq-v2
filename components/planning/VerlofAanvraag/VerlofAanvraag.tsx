'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import type { VerlofItem } from '@/lib/verlof';
import { defaultLeaveDays, leaveBalance, leaveDays, type LeaveEntitlement } from '@/lib/leave-days';
import styles from './VerlofAanvraag.module.scss';

interface VerlofAanvraagProps {
  userId: string;
  today: string;
  entitlements: LeaveEntitlement[];
  items: VerlofItem[]; // own requests and colleagues' approved leave
  fmtDay: (date: string) => string;
}

// Employee/technician: request leave, and see who is already off in that period
export function VerlofAanvraag({ userId, today, entitlements, items: initial, fmtDay }: VerlofAanvraagProps) {
  const t = useTranslations('planning');
  const locale = useLocale();
  const fmt = (n: number) => n.toLocaleString(locale === 'fr' ? 'fr-BE' : 'nl-BE');
  const [items, setItems] = useState(initial);
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const period = (v: { startDate: string; endDate: string }) => (v.startDate === v.endDate ? fmtDay(v.startDate) : `${fmtDay(v.startDate)} – ${fmtDay(v.endDate)}`);
  const own = items.filter((v) => v.userId === userId && v.endDate >= today).sort((a, b) => a.startDate.localeCompare(b.startDate));
  const colleagues = items.filter((v) => v.userId !== userId && v.status === 'goedgekeurd' && v.endDate >= today).sort((a, b) => a.startDate.localeCompare(b.startDate));

  const last = end || start;
  const taken = start ? colleagues.filter((v) => v.startDate <= last && v.endDate >= start) : [];
  const valid = !!start && start >= today && last >= start && taken.length === 0;

  // Balance of this year, and next year once its days are entered or leave is asked for it
  const thisYear = Number(today.slice(0, 4));
  const mine = items.filter((v) => v.userId === userId);
  const balances = [thisYear, thisYear + 1]
    .map((year) => ({ year, ...leaveBalance(entitlements, mine, year, today) }))
    .filter((b) => b.total !== null || b.taken + b.planned + b.requested > 0);
  const asked = start && last >= start ? defaultLeaveDays(start, last) : 0;
  const askedYear = balances.find((b) => b.year === Number(start.slice(0, 4)));
  const available = askedYear && askedYear.left !== null ? askedYear.left - askedYear.requested : null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch('/api/verlof', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ startDate: start, endDate: last, note }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok) {
        setItems((prev) => [...prev, data as VerlofItem]);
        setStart('');
        setEnd('');
        setNote('');
        setMessage({ ok: true, text: t('verlofVerstuurd') });
      } else {
        const code = (data as { code?: string } | null)?.code;
        setMessage({
          ok: false,
          text: code === 'bezet' ? t('verlofBezet', { names: (data as { names: string }).names })
            : code === 'eigen' ? t('verlofEigen')
            : t('opslaanMisluktOpnieuw'),
        });
      }
    } catch {
      setMessage({ ok: false, text: t('geenVerbinding') });
    } finally {
      setBusy(false);
    }
  }

  async function withdraw(id: string) {
    const res = await fetch(`/api/verlof/${id}`, { method: 'DELETE' }).catch(() => null);
    if (res?.ok) setItems((prev) => prev.filter((v) => v.id !== id));
    else setMessage({ ok: false, text: t('opslaanMisluktOpnieuw') });
  }

  return (
    <section className={styles.card}>
      <h2 className={styles.title}>{t('verlofAanvragen')}</h2>

      {balances.map((b) => (
        <div key={b.year} className={styles.balance}>
          <strong>{b.left === null ? t('saldoJaarZonderTotaal', { year: String(b.year) }) : t('saldoJaarOver', { year: String(b.year), left: fmt(b.left), total: fmt(b.total ?? 0) })}</strong>
          <span>{t('saldoDetail', { taken: fmt(b.taken), planned: fmt(b.planned), requested: fmt(b.requested) })}</span>
        </div>
      ))}

      {own.length > 0 && (
        <ul className={styles.list}>
          {own.map((v) => (
            <li key={v.id} className={styles.row}>
              <span className={styles.period}>{period(v)}</span>
              <span className={styles.days}>{fmt(leaveDays(v))} {t('verlofdagen')}</span>
              <span className={[styles.status, styles[v.status]].join(' ')}>{t(`verlofStatus.${v.status}`)}</span>
              {v.status === 'aangevraagd' && (
                <button type="button" className={styles.withdraw} onClick={() => withdraw(v.id)}>{t('verlofIntrekken')}</button>
              )}
            </li>
          ))}
        </ul>
      )}

      <form className={styles.form} onSubmit={submit}>
        <label className={styles.field}><span>{t('van')}</span><input type="date" min={today} value={start} onChange={(e) => { setStart(e.target.value); setMessage(null); }} required /></label>
        <label className={styles.field}><span>{t('totEnMet')}</span><input type="date" min={start || today} value={end} onChange={(e) => { setEnd(e.target.value); setMessage(null); }} /></label>
        <label className={[styles.field, styles.note].join(' ')}><span>{t('opmerkingOptioneel')}</span><input type="text" value={note} onChange={(e) => setNote(e.target.value)} /></label>
        <button type="submit" className={styles.submit} disabled={busy || !valid}>{busy ? t('opslaanBezig') : t('verlofVersturen')}</button>
      </form>
      {asked > 0 && (
        <p className={available !== null && asked > available ? styles.error : styles.empty}>
          {t('aanvraagDagen', { days: fmt(asked) })}
          {available !== null && asked > available && ` ${t('aanvraagTeVeel', { days: fmt(available) })}`}
        </p>
      )}
      {taken.length > 0 && (
        <p className={styles.error} role="alert">{t('verlofBezet', { names: [...new Set(taken.map((v) => v.userName))].join(', ') })}</p>
      )}
      {message && <p className={message.ok ? styles.ok : styles.error} role="status">{message.text}</p>}

      <h3 className={styles.subtitle}>{t('verlofCollegas')}</h3>
      {colleagues.length === 0 ? (
        <p className={styles.empty}>{t('verlofNiemand')}</p>
      ) : (
        <ul className={styles.list}>
          {colleagues.map((v) => (
            <li key={v.id} className={styles.row}>
              <span className={styles.period}>{period(v)}</span>
              <span>{v.userName}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
