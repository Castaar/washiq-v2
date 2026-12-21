'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { BottomSheet } from '@/components/ui/BottomSheet/BottomSheet';
import type { SupplierContact, SupplierData, SupplierField } from '@/lib/suppliers';
import form from '@/components/planning/AgendaSheet/AgendaSheet.module.scss';
import styles from './LeveranciersPanel.module.scss';

const FIELDS: { key: SupplierField }[] = [
  { key: 'name' },
  { key: 'products' },
  { key: 'website' },
  { key: 'address' },
  { key: 'customerNumber' },
  { key: 'vatNumber' },
];
const EMPTY = { name: '', products: '', website: '', address: '', customerNumber: '', vatNumber: '', note: '' };
const NO_CONTACT: SupplierContact = { name: '', role: '', phone: '', email: '' };
const CONTACT_FIELDS: { key: keyof SupplierContact; type?: string }[] = [{ key: 'name' }, { key: 'role' }, { key: 'phone', type: 'tel' }, { key: 'email', type: 'email' }];

// Only ever link to a web address, whatever was typed
const webUrl = (v: string) => (/^https?:\/\//i.test(v) ? v : `https://${v}`);
const byName = (a: SupplierData, b: SupplierData) => a.name.localeCompare(b.name);

export function LeveranciersPanel({ siteId, initial }: { siteId: string; initial: SupplierData[] }) {
  const t = useTranslations('leveranciers');
  const tCommon = useTranslations('common');
  const [suppliers, setSuppliers] = useState(initial);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<{ id: string | null; values: Record<SupplierField, string>; contacts: SupplierContact[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const q = query.trim().toLowerCase();
  const shown = q ? suppliers.filter((s) => [...FIELDS.map((f) => s[f.key]), s.note, ...s.contacts.flatMap((c) => Object.values(c))].some((v) => v.toLowerCase().includes(q))) : suppliers;

  function open(s: SupplierData | null) {
    setError('');
    const values = s ? Object.fromEntries(Object.keys(EMPTY).map((k) => [k, s[k as SupplierField]])) as typeof EMPTY : EMPTY;
    setEditing({ id: s?.id ?? null, values, contacts: s?.contacts.length ? s.contacts : [NO_CONTACT] });
  }

  const set = (key: SupplierField) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setEditing((cur) => cur && { ...cur, values: { ...cur.values, [key]: e.target.value } });

  const setContacts = (change: (contacts: SupplierContact[]) => SupplierContact[]) =>
    setEditing((cur) => cur && { ...cur, contacts: change(cur.contacts) });

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!editing?.values.name.trim()) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch(editing.id ? `/api/suppliers/${editing.id}` : '/api/suppliers', {
        method: editing.id ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...editing.values, contacts: editing.contacts, siteId }),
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
              {s.contacts.length > 0 && (
                <ul className={styles.contacts}>
                  {s.contacts.map((c, i) => (
                    <li key={i}>
                      {(c.name || c.role) && <strong>{[c.name, c.role].filter(Boolean).join(' · ')}</strong>}
                      {c.phone && <a href={`tel:${c.phone.replace(/[^\d+]/g, '')}`}>{c.phone}</a>}
                      {c.email && <a href={`mailto:${c.email}`}>{c.email}</a>}
                    </li>
                  ))}
                </ul>
              )}
              <dl className={styles.details}>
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
                <input type="text" value={editing.values[f.key]} onChange={set(f.key)} required={f.key === 'name'} />
              </label>
            ))}
            {editing.contacts.map((c, i) => (
              <fieldset key={i} className={styles.contact}>
                <legend>{t('contact', { nr: i + 1 })}</legend>
                {CONTACT_FIELDS.map((f) => (
                  <label key={f.key} className={form.field}>
                    <span>{t(`contactVeld.${f.key}`)}</span>
                    <input type={f.type ?? 'text'} value={c[f.key]} placeholder={f.key === 'role' ? t('functieVb') : undefined} onChange={(e) => { const { value } = e.target; setContacts((all) => all.map((x, j) => (j === i ? { ...x, [f.key]: value } : x))); }} />
                  </label>
                ))}
                {editing.contacts.length > 1 && <button type="button" className={styles.edit} onClick={() => setContacts((all) => all.filter((_, j) => j !== i))}>{t('contactVerwijderen')}</button>}
              </fieldset>
            ))}
            <button type="button" className={styles.edit} onClick={() => setContacts((all) => [...all, NO_CONTACT])}>{t('contactToevoegen')}</button>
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
