'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import type { VerlofItem } from '@/lib/verlof';
import { DagenVeld } from '@/components/planning/DagenVeld/DagenVeld';
import { VerlofUren, WHOLE_DAY, type LeaveTimes } from '@/components/planning/VerlofUren/VerlofUren';
import { DEFAULT_DAY_HOURS, leaveDays, leaveHours } from '@/lib/leave-days';
import form from '@/components/planning/VerlofAanvraag/VerlofAanvraag.module.scss';

interface VerlofOverzichtProps {
  approved: VerlofItem[];
  people: { id: string; name: string; dayHours: number | null }[];
  today: string;
  fmtDay: (date: string) => string;
  onAdd: (userId: string, startDate: string, endDate: string, times: LeaveTimes) => Promise<boolean>;
  onDelete: (id: string) => Promise<boolean>;
  onSaveDays: (id: string, days: number | null) => Promise<boolean>;
}

// Owner: all leave from today on, for every carwash, and entering leave for someone
export function VerlofOverzicht({ approved, people, today, fmtDay, onAdd, onDelete, onSaveDays }: VerlofOverzichtProps) {
  const t = useTranslations('planning');
  const tCommon = useTranslations('common');
  const locale = useLocale();
  const fmt = (n: number) => n.toLocaleString(locale === 'fr' ? 'fr-BE' : 'nl-BE', { maximumFractionDigits: 2 });
  const [userId, setUserId] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [times, setTimes] = useState(WHOLE_DAY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const upcoming = approved.filter((v) => v.endDate >= today).sort((a, b) => a.startDate.localeCompare(b.startDate));
  const last = end || start;
  const oneDay = !!start && last === start;
  const leaveTimes = oneDay ? times : WHOLE_DAY;
  const valid = !!userId && !!start && last >= start && (!leaveTimes.startTime || leaveTimes.endTime > leaveTimes.startTime);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) return;
    setBusy(true);
    setError('');
    if (await onAdd(userId, start, last, leaveTimes)) {
      setUserId('');
      setStart('');
      setEnd('');
      setTimes(WHOLE_DAY);
    } else {
      setError(t('opslaanMisluktOpnieuw'));
    }
    setBusy(false);
  }

  async function remove(v: VerlofItem) {
    if (!window.confirm(t('verlofVerwijderVraag', { name: v.userName }))) return;
    setError('');
    if (!(await onDelete(v.id))) setError(t('opslaanMisluktOpnieuw'));
  }

  return (
    <section className={form.card}>
      <h2 className={form.title}>{t('vakantieplanning')}</h2>
      {upcoming.length === 0 ? (
        <p className={form.empty}>{t('verlofNiemand')}</p>
      ) : (
        <ul className={form.list}>
          {upcoming.map((v) => {
            const hours = leaveHours(v);
            const days = leaveDays(v, people.find((p) => p.id === v.userId)?.dayHours ?? DEFAULT_DAY_HOURS);
            return (
            <li key={v.id} className={form.row}>
              <span className={form.period}>{v.startDate === v.endDate ? `${fmtDay(v.startDate)}${v.startTime ? ` ${v.startTime}–${v.endTime}` : ''}` : `${fmtDay(v.startDate)} – ${fmtDay(v.endDate)}`}</span>
              <span>{v.userName}</span>
              <label className={form.days}>
                {hours === null
                  ? <><DagenVeld value={days} label={t('aantalVerlofdagen')} onSave={(n) => onSaveDays(v.id, n)} />{t('verlofdagen')}</>
                  : t('urenDagen', { hours: fmt(hours), days: fmt(days) })}
              </label>
              {v.note && <span className={form.empty}>{v.note}</span>}
              <button type="button" className={form.withdraw} onClick={() => remove(v)}>{tCommon('verwijderen')}</button>
            </li>
            );
          })}
        </ul>
      )}

      <h3 className={form.subtitle}>{t('verlofIngeven')}</h3>
      <form className={form.form} onSubmit={submit}>
        <label className={form.field}>
          <span>{t('medewerker')}</span>
          <select value={userId} onChange={(e) => setUserId(e.target.value)} required>
            <option value="">{t('medewerkerKiezen')}</option>
            {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <label className={form.field}><span>{t('van')}</span><input type="date" value={start} onChange={(e) => setStart(e.target.value)} required /></label>
        <label className={form.field}><span>{t('totEnMet')}</span><input type="date" min={start} value={end} onChange={(e) => setEnd(e.target.value)} /></label>
        {oneDay && <VerlofUren value={times} onChange={setTimes} />}
        <button type="submit" className={form.submit} disabled={busy || !valid}>{busy ? t('opslaanBezig') : tCommon('opslaan')}</button>
      </form>
      <p className={form.empty}>{t('verlofIngevenUitleg')} {t('dagenUitleg')}</p>
      {error && <p className={form.error} role="alert">{error}</p>}
    </section>
  );
}
