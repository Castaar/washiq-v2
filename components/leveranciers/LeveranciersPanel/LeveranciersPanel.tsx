'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { BottomSheet } from '@/components/ui/BottomSheet/BottomSheet';
import type { SupplierData, SupplierField } from '@/lib/suppliers';
import form from '@/components/planning/AgendaSheet/AgendaSheet.module.scss';
import styles from './LeveranciersPanel.module.scss';

const FIELDS: { key: SupplierField; type?: string }[] = [
  { key: 'name' },
  { key: 'products' },
  { key: 'contactName' },
  { key: 'phone', type: 'tel' },
  { key: 'email', type: 'email' },
  { key: 'website' },
  { key: 'address' },
  { key: 'customerNumber' },
  { key: 'vatNumber' },
];
const EMPTY = { name: '', products: '', contactName: '', phone: '', email: '', website: '', address: '', customerNumber: '', vatNumber: '', note: '' };

// Only ever link to a web address, whatever was typed
const webUrl = (v: string) => (/^https?:\/\//i.test(v) ? v : `https://${v}`);
const byName = (a: SupplierData, b: SupplierData) => a.name.localeCompare(b.name);

export function LeveranciersPanel({ siteId, initial }: { siteId: string; initial: SupplierData[] }) {
  const t = useTranslations('leveranciers');
  const tCommon = useTranslations('common');
  const [suppliers, setSuppliers] = useState(initial);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<{ id: string | null; values: Record<SupplierField, string> } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const q = query.trim().toLowerCase();
  const shown = q ? suppliers.filter((s) => Object.values(s).some((v) => v.toLowerCase().includes(q))) : suppliers;

  function open(s: SupplierData | null) {
    setError('');
    setEditing({ id: s?.id ?? null, values: { ...EMPTY, ...(s ?? {}) } });
  }

  const set = (key: SupplierField) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setEditing((cur) => cur && { ...cur, values: { ...cur.values, [key]: e.target.value } });

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!editing?.values.name.trim()) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch(editing.id ? `/api/suppliers/${editing.id}` : '/api/suppliers', {
        method: editing.id ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...editing.values, siteId }),
      });
      if (!res.ok) { setError(t('opslaanMislukt')); return; }
      const saved = (await res.json()) as SupplierData;
      setSuppliers((prev) => [...prev.filter((s) => s.id !== saved.id), saved].sort(byName));
      setEditing(null);
    } catch {
      setError(t('opslaanMislukt'));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!editing?.id || !window.confirm(t('verwijderVraag', { name: editing.values.name }))) return;
    setBusy(true);
    const res = await fetch(`/api/suppliers/${editing.id}`, { method: 'DELETE' }).catch(() => null);
    setBusy(false);
    if (!res?.ok) { setError(t('opslaanMislukt')); return; }
    setSuppliers((prev) => prev.filter((s) => s.id !== editing.id));
    setEditing(null);
  }

  return (
    <div className={styles.wrap}>
      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>{t('titel')}</h1>
          <p className={styles.intro}>{t('uitleg')}</p>
        </div>
        <button type="button" className={styles.add} onClick={() => open(null)}>{t('toevoegen')}</button>
      </div>

      {suppliers.length > 5 && (
        <input type="search" className={styles.search} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('zoeken')} aria-label={t('zoeken')} />
      )}

      {shown.length === 0 ? (
        <p className={styles.empty}>{suppliers.length === 0 ? t('leeg') : t('nietsGevonden')}</p>
      ) : (
        <ul className={styles.list}>
          {shown.map((s) => (
            <li key={s.id} className={styles.card}>
              <div className={styles.cardHead}>
                <h2 className={styles.name}>{s.name}</h2>
                <button type="button" className={styles.edit} onClick={() => open(s)}>{tCommon('bewerken')}</button>
              </div>
              {s.products && <p className={styles.products}>{s.products}</p>}
              <dl className={styles.details}>
                {s.contactName && <><dt>{t('veld.contactName')}</dt><dd>{s.contactName}</dd></>}
                {s.phone && <><dt>{t('veld.phone')}</dt><dd><a href={`tel:${s.phone.replace(/[^\d+]/g, '')}`}>{s.phone}</a></dd></>}
                {s.email && <><dt>{t('veld.email')}</dt><dd><a href={`mailto:${s.email}`}>{s.email}</a></dd></>}
                {s.website && <><dt>{t('veld.website')}</dt><dd><a href={webUrl(s.website)} target="_blank" rel="noopener noreferrer">{s.website}</a></dd></>}
                {s.address && <><dt>{t('veld.address')}</dt><dd>{s.address}</dd></>}
                {s.customerNumber && <><dt>{t('veld.customerNumber')}</dt><dd>{s.customerNumber}</dd></>}
                {s.vatNumber && <><dt>{t('veld.vatNumber')}</dt><dd>{s.vatNumber}</dd></>}
              </dl>
              {s.note && <p className={styles.note}>{s.note}</p>}
            </li>
          ))}
        </ul>
      )}

      {editing && (
        <BottomSheet open onClose={() => setEditing(null)} title={editing.id ? t('wijzigen') : t('nieuw')}>
          <form className={form.form} onSubmit={save}>
            {FIELDS.map((f) => (
              <label key={f.key} className={form.field}>
                <span>{t(`veld.${f.key}`)}</span>
                <input type={f.type ?? 'text'} value={editing.values[f.key]} onChange={set(f.key)} required={f.key === 'name'} />
              </label>
            ))}
            <label className={form.field}><span>{t('veld.note')}</span><textarea rows={3} value={editing.values.note} onChange={set('note')} /></label>
            {error && <p className={form.error} role="alert">{error}</p>}
            <div className={form.actions}>
              {editing.id && <button type="button" className={form.delete} onClick={remove} disabled={busy}>{tCommon('verwijderen')}</button>}
              <button type="submit" className={form.save} disabled={busy || !editing.values.name.trim()}>{busy ? tCommon('bezig') : tCommon('opslaan')}</button>
            </div>
          </form>
        </BottomSheet>
      )}
    </div>
  );
}
