'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { TimeSelect } from '@/components/ui/TimeSelect/TimeSelect';
import { ALERT_MINUTES, parseOpeningHours, type OpeningHours } from '@/lib/opening';
import form from '@/components/planning/VerlofAanvraag/VerlofAanvraag.module.scss';
import styles from './OpeningsurenPanel.module.scss';

const DAY_KEYS = ['ma', 'di', 'wo', 'do', 'vr', 'za', 'zo'] as const;

// Opening hours of one carwash. Twenty minutes before opening, the owners get a push when
// nobody has checked in (lib/opening-alert.ts); not on the closed days.
export function OpeningsurenPanel({ siteId, siteName, hours, today }: { siteId: string; siteName: string; hours: OpeningHours | null; today: string }) {
  const t = useTranslations('openingsuren');
  const tPlanning = useTranslations('planning');
  const tCommon = useTranslations('common');
  const locale = useLocale();
  const router = useRouter();
  const [open, setOpen] = useState(hours?.open ?? '');
  const [close, setClose] = useState(hours?.close ?? '');
  const [weekdays, setWeekdays] = useState<number[]>(hours?.closedWeekdays ?? []);
  const [dates, setDates] = useState<string[]>((hours?.closedDates ?? []).filter((d) => d >= today));
  const [newDate, setNewDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const cleared = !open && !close;
  const value = parseOpeningHours({ open, close, closedWeekdays: weekdays, closedDates: dates });
  const change = <T,>(set: (v: T) => void) => (v: T) => { set(v); setMessage(null); };
  const fmt = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString(locale === 'fr' ? 'fr-BE' : 'nl-BE', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

  async function save() {
    setBusy(true);
    setMessage(null);
    const res = await fetch(`/api/sites/${siteId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ opening_hours: cleared ? null : value }),
    }).catch(() => null);
    setBusy(false);
    setMessage(res?.ok ? { ok: true, text: t('bewaard') } : { ok: false, text: t('mislukt') });
    if (res?.ok) router.refresh();
  }

  return (
    <section className={form.card} id="openingsuren">
      <h2 className={form.title}>{t('titel', { name: siteName })}</h2>
      <p className={form.empty}>{t('uitleg', { minutes: ALERT_MINUTES })}</p>
      <div className={form.form}>
        <div className={form.field}><span>{t('open')}</span><TimeSelect label={t('open')} value={open} empty={t('geenUur')} onChange={change(setOpen)} /></div>
        <div className={form.field}><span>{t('sluit')}</span><TimeSelect label={t('sluit')} value={close} empty={t('geenUur')} onChange={change(setClose)} /></div>
      </div>
      {!cleared && !value && <p className={form.error}>{t('ongeldig')}</p>}

      <h3 className={form.subtitle}>{t('gesloten')}</h3>
      <div className={styles.days} role="group" aria-label={t('gesloten')}>
        {DAY_KEYS.map((key, i) => (
          <button
            key={key}
            type="button"
            aria-label={tPlanning(`dagLang.${key}`)}
            aria-pressed={weekdays.includes(i)}
            className={[styles.day, weekdays.includes(i) ? styles.closed : ''].join(' ')}
            onClick={() => change(setWeekdays)(weekdays.includes(i) ? weekdays.filter((d) => d !== i) : [...weekdays, i])}
          >{tPlanning(`dagKort.${key}`)}</button>
        ))}
      </div>

      <h3 className={form.subtitle}>{t('sluitingsdagen')}</h3>
      {dates.length > 0 && (
        <ul className={form.list}>
          {[...dates].sort().map((d) => (
            <li key={d} className={form.row}>
              <span>{fmt(d)}</span>
              <button type="button" className={form.withdraw} onClick={() => change(setDates)(dates.filter((x) => x !== d))}>{tCommon('verwijderen')}</button>
            </li>
          ))}
        </ul>
      )}
      <div className={form.form}>
        <label className={form.field}><span>{tPlanning('datum')}</span><input type="date" min={today} value={newDate} onChange={(e) => setNewDate(e.target.value)} /></label>
        <button
          type="button"
          className={styles.add}
          disabled={!newDate || newDate < today}
          onClick={() => { change(setDates)([...new Set([...dates, newDate])]); setNewDate(''); }}
        >{t('dagToevoegen')}</button>
      </div>

      <div>
        <button type="button" className={form.submit} onClick={save} disabled={busy || (!cleared && !value)}>{busy ? '…' : tCommon('opslaan')}</button>
      </div>
      {message && <p className={message.ok ? form.ok : form.error} role="status">{message.text}</p>}
    </section>
  );
}
