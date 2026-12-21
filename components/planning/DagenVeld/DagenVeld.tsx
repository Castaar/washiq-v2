'use client';

import { useEffect, useState } from 'react';
import styles from './DagenVeld.module.scss';

interface DagenVeldProps {
  value: number | null;
  label: string;
  halves?: boolean; // only whole and half numbers
  onSave: (days: number | null) => Promise<boolean>;
}

// Number of days (halves allowed), saved when leaving the field or pressing Enter.
// Goes back to the saved value when it isn't valid or saving fails.
export function DagenVeld({ value, label, halves = true, onSave }: DagenVeldProps) {
  const shown = value === null ? '' : String(value).replace('.', ',');
  const [text, setText] = useState(shown);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => setText(shown), [shown]);

  async function commit() {
    const raw = text.trim().replace('.', ',');
    if (raw === shown) return;
    const days = raw === '' ? null : Number(raw.replace(',', '.'));
    const ok = days === null || (Number.isFinite(days) && days >= 0 && (!halves || Number.isInteger(days * 2)));
    setBusy(true);
    const saved = ok && (await onSave(days));
    setBusy(false);
    setFailed(!saved);
    // Emptying the field can fall back to an automatic count equal to the old value
    if (!saved || days === null) setText(shown);
  }

  return (
    <input
      type="text"
      inputMode="decimal"
      className={[styles.input, failed ? styles.failed : ''].join(' ')}
      value={text}
      placeholder="–"
      disabled={busy}
      aria-label={label}
      aria-invalid={failed}
      onChange={(e) => { setText(e.target.value); setFailed(false); }}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } }}
    />
  );
}
