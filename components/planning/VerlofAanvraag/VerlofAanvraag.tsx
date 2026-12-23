'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import type { VerlofItem } from '@/lib/verlof';
import { VerlofUren, WHOLE_DAY } from '@/components/planning/VerlofUren/VerlofUren';
import { leaveBalance, leaveDays, leaveHours, leavesOverlap, type LeaveEntitlement } from '@/lib/leave-days';
import styles from './VerlofAanvraag.module.scss';

interface VerlofAanvraagProps {
  userId: string;
  today: string;
  entitlements: LeaveEntitlement[];
  dayHours: number;
  items: VerlofItem[]; // own requests and colleagues' approved leave
  fmtDay: (date: string) => string;
}

// Employee/technician: request leave, and see who is already off in that period
export function VerlofAanvraag({ userId, today, entitlements, dayHours, items: initial, fmtDay }: VerlofAanvraagProps) {
  const t = useTranslations('planning');
  const locale = useLocale();
  const fmt = (n: number) => n.toLocaleString(locale === 'fr' ? 'fr-BE' : 'nl-BE', { maximumFractionDigits: 2 });
  const [items, setItems] = useState(initial);
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [times, setTimes] = useState(WHOLE_DAY);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const period = (v: VerlofItem) => (v.startDate === v.endDate
    ? `${fmtDay(v.startDate)}${v.startTime ? ` ${v.startTime}–${v.endTime}` : ''}`
    : `${fmtDay(v.startDate)} – ${fmtDay(v.endDate)}`);
  // Days, with the hours behind them for leave of a few hours
  const amount = (v: Parameters<typeof leaveDays>[0]) => {
    const hours = leaveHours(v);
    return hours === null ? `${fmt(leaveDays(v, dayHours))} ${t('verlofdagen')}` : t('urenDagen', { hours: fmt(hours), days: fmt(leaveDays(v, dayHours)) });
  };
  const own = items.filter((v) => v.userId === userId && v.endDate >= today).sort((a, b) => a.startDate.localeCompare(b.startDate));
  const colleagues = items.filter((v) => v.userId !== userId && v.status === 'goedgekeurd' && v.endDate >= today).sort((a, b) => a.startDate.localeCompare(b.startDate));

  const last = end || start;
  const oneDay = !!start && last === start;
  const request = { startDate: start, endDate: last, days: null, ...(oneDay ? times : WHOLE_DAY) };
  const taken = start ? colleagues.filter((v) => v.kind === 'verlof' && leavesOverlap(v, request)) : [];
  const valid = !!start && start >= today && last >= start && (!request.startTime || request.endTime > request.startTime) && taken.length === 0;

  // Balance of this year, and next year once its days are entered or leave is asked for it
  const thisYear = Number(today.slice(0, 4));
  const mine = items.filter((v) => v.userId === userId);
  const balances = [thisYear, thisYear + 1]
    .map((year) => ({ year, ...leaveBalance(entitlements, mine, year, today, dayHours) }))
    .filter((b) => b.total !== null || b.taken + b.planned + b.requested > 0);
  const asked = start && last >= start ? Math.max(0, leaveDays(request, dayHours)) : 0;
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
        body: JSON.stringify({ startDate: start, endDate: last, startTime: request.startTime, endTime: request.endTime, note }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok) {
        setItems((prev) => [...prev, data as VerlofItem]);
        setStart('');
        setEnd('');
        setTimes(WHOLE_DAY);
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
          {b.left !== null && <span>{t('saldoInUren', { hours: fmt(b.left * dayHours), day: fmt(dayHours) })}</span>}
          <span>{t('saldoDetail', { taken: fmt(b.taken), planned: fmt(b.planned), requested: fmt(b.requested) })}</span>
        </div>
      ))}

      {own.length > 0 && (
        <ul className={styles.list}>
          {own.map((v) => (
            <li key={v.id} className={styles.row}>
              <span className={styles.period}>{period(v)}</span>
              {v.kind === 'verlof' && <span className={styles.days}>{amount(v)}</span>}
              <span className={[styles.status, styles[v.kind === 'verlof' ? v.status : 'aangevraagd']].join(' ')}>{v.kind === 'verlof' ? t(`verlofStatus.${v.status}`) : t(`afwezigSoort.${v.kind}`)}</span>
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
        {oneDay && <VerlofUren value={times} onChange={(v) => { setTimes(v); setMessage(null); }} />}
        <label className={[styles.field, styles.note].join(' ')}><span>{t('opmerkingOptioneel')}</span><input type="text" value={note} onChange={(e) => setNote(e.target.value)} /></label>
        <button type="submit" className={styles.submit} disabled={busy || !valid}>{busy ? t('opslaanBezig') : t('verlofVersturen')}</button>
      </form>
      {asked > 0 && (
        <p className={available !== null && asked > available ? styles.error : styles.empty}>
          {request.startTime ? t('aanvraagUren', { amount: amount(request) }) : t('aanvraagDagen', { days: fmt(asked) })}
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
              <span className={styles.empty}>{t(`afwezigSoort.${v.kind}`)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
