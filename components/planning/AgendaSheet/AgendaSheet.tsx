'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { BottomSheet } from '@/components/ui/BottomSheet/BottomSheet';
import type { AgendaKind } from '@/lib/models';
import type { AgendaEventItem } from '@/lib/agenda';
import styles from './AgendaSheet.module.scss';

interface AgendaSheetProps {
  siteId: string;
  item: AgendaEventItem | null; // null = new item
  date: string; // preset day for a new item
  kind?: AgendaKind; // preset kind for a new item
  onClose: () => void;
  onSaved: (item: AgendaEventItem) => void;
  onDeleted: (id: string) => void;
}

// Add or change an agenda item: a free note, or an interior cleaning with the customer's
// name, phone number, car and treatment.
export function AgendaSheet({ siteId, item, date, kind: presetKind, onClose, onSaved, onDeleted }: AgendaSheetProps) {
  const t = useTranslations('planning');
  const tCommon = useTranslations('common');
  const [kind, setKind] = useState<AgendaKind>(item?.kind ?? presetKind ?? 'interieur');
  const [form, setForm] = useState({
    date: item?.date ?? date,
    time: item?.time ?? '',
    text: item && item.kind !== 'algemeen' ? '' : (item?.text ?? ''),
    customerName: item?.customerName ?? '',
    customerPhone: item?.customerPhone ?? '',
    carType: item?.carType ?? '',
    treatment: item?.treatment ?? '',
    note: item?.note ?? '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  function switchKind(next: AgendaKind) {
    // Turning an existing note into an appointment: keep its text as the comment
    if (next !== 'algemeen' && form.text.trim() && !form.note.trim()) setForm((f) => ({ ...f, note: f.text }));
    setKind(next);
  }

  const complete = form.date && (kind === 'algemeen' ? form.text.trim() : form.customerName.trim() && (kind === 'firma' || form.treatment.trim()));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!complete) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch(item ? `/api/agenda/${item.id}` : '/api/agenda', {
        method: item ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ siteId, kind, ...form }),
      });
      if (!res.ok) { setError(t('opslaanMisluktOpnieuw')); return; }
      onSaved((await res.json()) as AgendaEventItem);
    } catch {
      setError(t('geenVerbinding'));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!item || !window.confirm(t('agendaVerwijderVraag'))) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch(`/api/agenda/${item.id}`, { method: 'DELETE' });
      if (res.ok) onDeleted(item.id);
      else setError(t('opslaanMisluktOpnieuw'));
    } catch {
      setError(t('geenVerbinding'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <BottomSheet open onClose={onClose} title={item ? t('agendaWijzigen') : t('agendaNieuw')}>
      <form className={styles.form} onSubmit={save}>
        <div className={styles.kinds} role="group" aria-label={t('agendaSoort')}>
          {(['interieur', 'firma', 'algemeen'] as const).map((k) => (
            <button key={k} type="button" aria-pressed={kind === k} className={[styles.kind, kind === k ? styles.kindActive : ''].join(' ')} onClick={() => switchKind(k)}>
              {t(`soort.${k}`)}
            </button>
          ))}
        </div>

        <div className={styles.row}>
          <label className={styles.field}><span>{t('datum')}</span><input type="date" value={form.date} onChange={set('date')} required /></label>
          <label className={styles.field}><span>{t('uur')}</span><input type="time" value={form.time} onChange={set('time')} /></label>
        </div>

        {kind === 'firma' ? (
          <>
            <label className={styles.field}><span>{t('firmaNaam')}</span><input type="text" value={form.customerName} onChange={set('customerName')} required /></label>
            <label className={styles.field}><span>{t('telefoon')}</span><input type="tel" value={form.customerPhone} onChange={set('customerPhone')} /></label>
            <label className={styles.field}><span>{t('firmaWerk')}</span><input type="text" value={form.treatment} onChange={set('treatment')} placeholder={t('firmaWerkVb')} /></label>
          </>
        ) : kind === 'interieur' ? (
          <>
            <label className={styles.field}><span>{t('klantNaam')}</span><input type="text" value={form.customerName} onChange={set('customerName')} required /></label>
            <label className={styles.field}><span>{t('telefoon')}</span><input type="tel" value={form.customerPhone} onChange={set('customerPhone')} /></label>
            <label className={styles.field}><span>{t('typeWagen')}</span><input type="text" value={form.carType} onChange={set('carType')} placeholder={t('typeWagenVb')} /></label>
            <label className={styles.field}><span>{t('behandeling')}</span><input type="text" value={form.treatment} onChange={set('treatment')} placeholder={t('behandelingVb')} required /></label>
          </>
        ) : (
          <label className={styles.field}><span>{t('omschrijving')}</span><input type="text" value={form.text} onChange={set('text')} placeholder={t('agendaPlaceholder')} required /></label>
        )}
        <label className={styles.field}><span>{t('opmerkingOptioneel')}</span><textarea rows={2} value={form.note} onChange={set('note')} /></label>

        {error && <p className={styles.error} role="alert">{error}</p>}
        <div className={styles.actions}>
          {item && <button type="button" className={styles.delete} onClick={remove} disabled={busy}>{tCommon('verwijderen')}</button>}
          <button type="submit" className={styles.save} disabled={busy || !complete}>{busy ? t('opslaanBezig') : tCommon('opslaan')}</button>
        </div>
      </form>
    </BottomSheet>
  );
}
