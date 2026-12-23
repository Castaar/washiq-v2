'use client';

import { useEffect, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { compressImage } from '@/components/ui/PhotoUpload/PhotoUpload';
import styles from './Offertes.module.scss';

interface Quote { id: string; name: string; link: string; addedBy: string; addedAt: string; canDelete: boolean }

const MAX_MB = 7;
const MAX_QUOTES = 10;

const readAsDataUrl = (file: File) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  // Some phones give a PDF no type, or a different one
  reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, 'data:application/pdf;base64,'));
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(file);
});

// The repair quotes in a damage file: the customer often brings one days later
export function Offertes({ incidentId }: { incidentId: string }) {
  const t = useTranslations('offertes');
  const locale = useLocale();
  const inputRef = useRef<HTMLInputElement>(null);
  const [quotes, setQuotes] = useState<Quote[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const url = `/api/incidents/schade/${incidentId}/offertes`;

  useEffect(() => {
    let current = true;
    fetch(url, { cache: 'no-store' })
      .then(async (r) => { if (!r.ok) throw new Error(); return (await r.json()) as Quote[]; })
      .then((list) => { if (current) setQuotes(list); })
      .catch(() => { if (current) setError(t('ladenMislukt')); });
    return () => { current = false; };
  }, [url, t]);

  async function send(method: 'POST' | 'DELETE', body: object) {
    const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
    if (res?.ok) { setQuotes((await res.json()) as Quote[]); return; }
    const code = ((await res?.json().catch(() => null)) as { code?: string } | null)?.code;
    setError(code === 'bestand' ? t('bestandFout', { mb: MAX_MB }) : code === 'max' ? t('maximum', { count: MAX_QUOTES }) : t('mislukt'));
  }

  async function add(file: File | undefined) {
    if (!file) return;
    setError('');
    setBusy(true);
    try {
      const pdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
      if (pdf && file.size > MAX_MB * 1024 * 1024) { setError(t('bestandFout', { mb: MAX_MB })); return; }
      // Larger than other photos: the amounts have to stay readable
      const data = await (pdf ? readAsDataUrl(file) : compressImage(file, 2400, 0.85)).catch(() => null);
      if (!data) { setError(t('bestandFout', { mb: MAX_MB })); return; }
      await send('POST', { name: file.name, file: data });
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  async function remove(q: Quote) {
    if (!window.confirm(t('verwijderVraag', { name: q.name }))) return;
    setError('');
    setBusy(true);
    await send('DELETE', { id: q.id });
    setBusy(false);
  }

  return (
    <div className={styles.root}>
      <p className={styles.title}>{t('titel')}</p>
      {quotes?.map((q) => (
        <div key={q.id} className={styles.row}>
          <a className={styles.link} href={q.link} target="_blank" rel="noopener noreferrer">{q.name}</a>
          <span className={styles.meta}>
            {[new Date(q.addedAt).toLocaleDateString(locale === 'fr' ? 'fr-BE' : 'nl-BE', { timeZone: 'Europe/Brussels' }), q.addedBy].filter(Boolean).join(' · ')}
          </span>
          {q.canDelete && <button type="button" className={styles.remove} disabled={busy} onClick={() => remove(q)} aria-label={t('verwijderen', { name: q.name })}>✕</button>}
        </div>
      ))}
      {quotes && quotes.length < MAX_QUOTES && (
        <>
          <button type="button" className={styles.add} disabled={busy} onClick={() => inputRef.current?.click()}>{busy ? t('bezig') : t('toevoegen')}</button>
          <input ref={inputRef} type="file" accept="application/pdf,image/*" hidden aria-label={t('toevoegen')} onChange={(e) => add(e.target.files?.[0])} />
        </>
      )}
      {error && <p className={styles.error} role="alert">{error}</p>}
    </div>
  );
}
