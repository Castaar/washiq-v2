'use client';

import styles from './TimeSelect.module.scss';

interface TimeSelectProps {
  label: string;
  value: string; // HH:MM, or '' for no time
  empty?: string; // text of the "no time" option; without it a time is required
  onChange: (value: string) => void;
}

const pad = (n: number) => String(n).padStart(2, '0');
const HOURS = Array.from({ length: 24 }, (_, h) => pad(h));
const MINUTES = Array.from({ length: 60 }, (_, m) => pad(m));

// 24h pickers, as a time field shows AM/PM on some phones
export function TimeSelect({ label, value, empty, onChange }: TimeSelectProps) {
  const [hour = '', minute = ''] = value.split(':');
  return (
    <div className={styles.time}>
      <select value={hour} aria-label={label} onChange={(e) => onChange(e.target.value ? `${e.target.value}:${minute || '00'}` : '')}>
        {(empty || !value) && <option value="">{empty ?? '--'}</option>}
        {HOURS.map((h) => <option key={h} value={h}>{h}</option>)}
      </select>
      {value && (
        <select value={minute} aria-label={`${label} (min)`} onChange={(e) => onChange(`${hour}:${e.target.value}`)}>
          {MINUTES.map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
      )}
    </div>
  );
}
