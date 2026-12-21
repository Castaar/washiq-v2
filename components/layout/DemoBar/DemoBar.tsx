'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import styles from './DemoBar.module.scss';

const ROLES = [
  { key: 'owner', labelKey: 'demoEigenaar' },
  { key: 'technician', labelKey: 'demoTechnieker' },
  { key: 'employee', labelKey: 'demoWerknemer' },
] as const;

export function DemoBar({ role, userId, people }: { role: string; userId: string; people: { id: string; name: string }[] }) {
  const t = useTranslations('layout');
  const [busy, setBusy] = useState<string | null>(null);
  const [open, setOpen] = useState(true);

  // Looking at the app as a real employee, instead of as a demo account
  const viewing = people.find((p) => p.id === userId);

  async function switchTo(next: string, body: { role: string } | { userId: string }) {
    if (busy) return;
    setBusy(next);
    try {
      const res = await fetch('/api/demo/switch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (res.ok) window.location.href = '/';
    } finally {
      setBusy(null);
    }
  }

  if (!open) {
    return (
      <button type="button" className={styles.collapsed} onClick={() => setOpen(true)} aria-label={t('toonDemoBalk')}>
        DEMO
      </button>
    );
  }

  return (
    <div className={styles.bar} role="region" aria-label={t('demoOmgeving')}>
      <span className={styles.tag}>DEMO<span className={styles.tagLong}>{` · ${t('alleenLezen')}`}</span></span>
      <div className={styles.roles}>
        {ROLES.map((r) => (
          <button
            key={r.key}
            type="button"
            className={[styles.roleBtn, !viewing && role === r.key ? styles.active : ''].filter(Boolean).join(' ')}
            onClick={() => (viewing || role !== r.key) && switchTo(r.key, { role: r.key })}
            disabled={busy !== null}
          >
            {busy === r.key ? '…' : t(r.labelKey)}
          </button>
        ))}
      </div>
      {people.length > 0 && (
        <select
          className={styles.person}
          value={viewing?.id ?? ''}
          onChange={(e) => e.target.value && switchTo('person', { userId: e.target.value })}
          disabled={busy !== null}
          aria-label={t('demoBekijkAls')}
        >
          <option value="">{t('demoBekijkAls')}</option>
          {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      )}
      <button type="button" className={styles.close} onClick={() => setOpen(false)} aria-label={t('verbergDemoBalk')}>×</button>
    </div>
  );
}
