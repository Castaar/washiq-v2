'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { VerlofItem } from '@/lib/verlof';
import { VerlofUren, WHOLE_DAY, type LeaveTimes } from '@/components/planning/VerlofUren/VerlofUren';
import form from '@/components/planning/VerlofAanvraag/VerlofAanvraag.module.scss';
import styles from './Afwezigheid.module.scss';

export type OtherAbsence = 'ziek' | 'afwezig';

interface AfwezigheidProps {
  absences: VerlofItem[]; // sickness and other absence, no leave
  people: { id: string; name: string }[];
  today: string;
  fmtDay: (date: string) => string;
  onAdd: (userId: string, startDate: string, endDate: string, times: LeaveTimes, kind: OtherAbsence, note: string) => Promise<boolean>;
  onEndDate: (id: string, endDate: string) => Promise<boolean>;
  onDelete: (id: string) => Promise<boolean>;
}

// Owner: who is sick or absent for another reason and until when, and entering it
export function Afwezigheid({ absences, people, today, fmtDay, onAdd, onEndDate, onDelete }: AfwezigheidProps) {
  const t = useTranslations('planning');
  const tCommon = useTranslations('common');
  const [userId, setUserId] = useState('');
  const [kind, setKind] = useState<OtherAbsence>('ziek');
  const [start, setStart] = useState(today);
  const [end, setEnd] = useState('');
  const [times, setTimes] = useState(WHOLE_DAY);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<{ id: string; end: string } | null>(null);

  const current = absences.filter((v) => v.endDate >= today).sort((a, b) => a.startDate.localeCompare(b.startDate));
  const last = end || start;
  const oneDay = !!start && last === start;
  const absenceTimes = oneDay ? times : WHOLE_DAY;
  const valid = !!userId && !!start && last >= start && (!absenceTimes.startTime || absenceTimes.endTime > absenceTimes.startTime);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) return;
    setBusy(true);
    setError('');
    if (await onAdd(userId, start, last, absenceTimes, kind, note)) {
      setUserId('');
      setKind('ziek');
      setStart(today);
      setEnd('');
      setTimes(WHOLE_DAY);
      setNote('');
    } else {
      setError(t('opslaanMisluktOpnieuw'));
    }
    setBusy(false);
  }

  async function saveEnd() {
    if (!editing) return;
    setBusy(true);
    setError('');
    if (await onEndDate(editing.id, editing.end)) setEditing(null);
    else setError(t('opslaanMisluktOpnieuw'));
    setBusy(false);
  }

  async function remove(v: VerlofItem) {
    if (!window.confirm(t('afwezigheidVerwijderVraag', { name: v.userName }))) return;
    setError('');
    if (!(await onDelete(v.id))) setError(t('opslaanMisluktOpnieuw'));
  }

  return (
    <section className={form.card}>
      <h2 className={form.title}>{t('afwezigheidTitel')}</h2>
      {current.length === 0 ? (
        <p className={form.empty}>{t('afwezigheidNiemand')}</p>
      ) : (
        <ul className={form.list}>
          {current.map((v) => (
            <li key={v.id} className={form.row}>
              <span className={form.period}>{v.userName}</span>
              <span className={[form.status, v.kind === 'ziek' ? form.geweigerd : form.aangevraagd].join(' ')}>{t(`afwezigSoort.${v.kind}`)}</span>
              {editing?.id === v.id ? (
                <span className={styles.edit}>
                  <input type="date" min={v.startDate} value={editing.end} aria-label={t(v.kind === 'ziek' ? 'ziektebriefTot' : 'totEnMet')} onChange={(e) => setEditing({ id: v.id, end: e.target.value })} />
                  <button type="button" className={styles.button} onClick={saveEnd} disabled={busy || !editing.end || editing.end < v.startDate}>{tCommon('opslaan')}</button>
                  <button type="button" className={styles.button} onClick={() => setEditing(null)}>{tCommon('annuleren')}</button>
                </span>
              ) : (
                <>
                  <span>
                    {v.startTime
                      ? `${fmtDay(v.startDate)} ${v.startTime}–${v.endTime}`
                      : t(v.kind === 'ziek' ? 'ziekVanTot' : 'afwezigVanTot', { from: fmtDay(v.startDate), to: fmtDay(v.endDate) })}
                  </span>
                  {!v.startTime && (
                    <button type="button" className={styles.button} onClick={() => setEditing({ id: v.id, end: v.endDate })}>{t('einddatumAanpassen')}</button>
                  )}
                </>
              )}
              {v.note && <span className={form.empty}>{v.note}</span>}
              <button type="button" className={form.withdraw} onClick={() => remove(v)}>{tCommon('verwijderen')}</button>
            </li>
          ))}
        </ul>
      )}

      <h3 className={form.subtitle}>{t('afwezigheidIngeven')}</h3>
      <form className={form.form} onSubmit={submit}>
        <label className={form.field}>
          <span>{t('medewerker')}</span>
          <select value={userId} onChange={(e) => setUserId(e.target.value)} required>
            <option value="">{t('medewerkerKiezen')}</option>
            {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <label className={form.field}>
          <span>{t('reden')}</span>
          <select value={kind} onChange={(e) => setKind(e.target.value as OtherAbsence)}>
            <option value="ziek">{t('afwezigSoort.ziek')}</option>
            <option value="afwezig">{t('andereReden')}</option>
          </select>
        </label>
        <label className={form.field}><span>{t('van')}</span><input type="date" value={start} onChange={(e) => setStart(e.target.value)} required /></label>
        <label className={form.field}><span>{t(kind === 'ziek' ? 'ziektebriefTot' : 'totEnMet')}</span><input type="date" min={start} value={end} onChange={(e) => setEnd(e.target.value)} /></label>
        {oneDay && <VerlofUren value={times} onChange={setTimes} />}
        <label className={[form.field, form.note].join(' ')}><span>{t('opmerkingOptioneel')}</span><input type="text" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} /></label>
        <button type="submit" className={form.submit} disabled={busy || !valid}>{busy ? t('opslaanBezig') : tCommon('opslaan')}</button>
      </form>
      <p className={form.empty}>{t('afwezigheidUitleg')}</p>
      {error && <p className={form.error} role="alert">{error}</p>}
    </section>
  );
}
