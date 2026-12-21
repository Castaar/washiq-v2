'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { brusselsInstant } from '@/lib/dates';
import styles from './UurAanpassen.module.scss';

interface UurAanpassenProps {
  id: string;
  time: string; // current HH:MM in Brussels
  // A forgotten departure: registered now, on that day, instead of changing an existing one
  missing?: { day: string; arrival: string; body: Record<string, string> };
  onSaved: (timestamp: string) => void;
  onClose: () => void;
}

const pad = (n: number) => String(n).padStart(2, '0');

// Owner: correct the time of someone's arrival or departure (same day).
// 24h pickers, as a time field shows AM/PM on some phones.
export function UurAanpassen({ id, time, missing, onSaved, onClose }: UurAanpassenProps) {
  const t = useTranslations('logboek');
  const tCommon = useTranslations('common');
  const [hour, setHour] = useState(time.slice(0, 2));
  const [minute, setMinute] = useState(time.slice(3, 5));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    setError('');
    const at = missing && brusselsInstant(missing.day, `${hour}:${minute}:00`);
    if (at && at.getTime() > Date.now()) return setError(t('uurToekomst'));
    if (missing && `${hour}:${minute}` <= missing.arrival) return setError(t('uurVolgorde'));
    setBusy(true);
    try {
      const res = await fetch(at ? '/api/attendance' : `/api/attendance/${id}`, at ? {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...missing.body, timestamp: at.toISOString() }),
      } : {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ time: `${hour}:${minute}` }),
      });
      const data = (await res.json().catch(() => null)) as { timestamp?: string; code?: string } | null;
      if (res.ok && data?.timestamp) onSaved(data.timestamp);
      else setError(data?.code === 'toekomst' ? t('uurToekomst') : data?.code === 'volgorde' ? t('uurVolgorde') : t('registrerenMislukt'));
    } catch {
      setError(t('registrerenMislukt'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.wrap}>
      <select className={styles.select} value={hour} onChange={(e) => setHour(e.target.value)} aria-label={t('uur24')}>
        {Array.from({ length: 24 }, (_, h) => pad(h)).map((h) => <option key={h} value={h}>{h}</option>)}
      </select>
      <span>:</span>
      <select className={styles.select} value={minute} onChange={(e) => setMinute(e.target.value)} aria-label={t('minuten')}>
        {Array.from({ length: 60 }, (_, m) => pad(m)).map((m) => <option key={m} value={m}>{m}</option>)}
      </select>
      <button type="button" className={styles.save} onClick={save} disabled={busy}>{tCommon('opslaan')}</button>
      <button type="button" className={styles.cancel} onClick={onClose} disabled={busy}>{tCommon('annuleren')}</button>
      {error && <p className={styles.error} role="alert">{error}</p>}
    </div>
  );
}
