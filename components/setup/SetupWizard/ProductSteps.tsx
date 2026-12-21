'use client';

import { useTranslations } from 'next-intl';
import styles from './SetupWizard.module.scss';

export interface ProductDraft { name: string; unit: string; price: string; supplier: string; stock: string; minStock: string }
export interface ProgramDraft { name: string; products: string[] } // product names

export const emptyProduct = (): ProductDraft => ({ name: '', unit: 'L', price: '', supplier: '', stock: '', minStock: '' });
export const emptyProgram = (): ProgramDraft => ({ name: '', products: [] });

const UNITS = ['L', 'kg', 'ml', 'st', 'rol'];

const change = <T,>(list: T[], index: number, patch: Partial<T>) => list.map((x, i) => (i === index ? { ...x, ...patch } : x));

// Every product with its unit, price and supplier
export function ProductsStep({ products, suppliers, onChange }: { products: ProductDraft[]; suppliers: string[]; onChange: (products: ProductDraft[]) => void }) {
  const t = useTranslations('setup');
  const tInst = useTranslations('instellingen');
  const tCommon = useTranslations('common');
  const unitLabel: Record<string, string> = { L: tInst('eenheidLiter'), st: tInst('eenheidStuk'), rol: tInst('eenheidRol') };
  // Names typed on another row can be picked too
  const names = [...new Set([...suppliers, ...products.map((p) => p.supplier.trim())])].filter(Boolean);

  return (
    <>
      <datalist id="setup-suppliers">{names.map((s) => <option key={s} value={s} />)}</datalist>
      {products.map((p, i) => (
        <div key={i} className={styles.itemRow}>
          <label className={styles.fieldGroup}><span className={styles.label}>{t('productNaam')}</span><input className={styles.input} value={p.name} maxLength={120} onChange={(e) => onChange(change(products, i, { name: e.target.value }))} /></label>
          <label className={styles.fieldGroup}>
            <span className={styles.label}>{t('productEenheid')}</span>
            <select className={styles.input} value={p.unit} onChange={(e) => onChange(change(products, i, { unit: e.target.value }))}>
              {[...new Set([...UNITS, p.unit])].map((u) => <option key={u} value={u}>{unitLabel[u] ?? u}</option>)}
            </select>
          </label>
          <label className={styles.fieldGroup}><span className={styles.label}>{t('productPrijs', { unit: p.unit })}</span><input className={styles.input} inputMode="decimal" value={p.price} placeholder="0,00" onChange={(e) => onChange(change(products, i, { price: e.target.value }))} /></label>
          <label className={styles.fieldGroup}><span className={styles.label}>{t('productLeverancier')}</span><input className={styles.input} list="setup-suppliers" value={p.supplier} maxLength={120} onChange={(e) => onChange(change(products, i, { supplier: e.target.value }))} /></label>
          <button type="button" className={styles.removeBtn} onClick={() => onChange(products.filter((_, j) => j !== i))} aria-label={`${tCommon('verwijderen')} ${p.name}`}>✕</button>
        </div>
      ))}
      <button type="button" className={styles.btnOutline} onClick={() => onChange([...products, emptyProduct()])}>{tInst('productToevoegen')}</button>
    </>
  );
}

// Wash programs, each with the products it uses
export function ProgramsStep({ programs, products, onChange }: { programs: ProgramDraft[]; products: string[]; onChange: (programs: ProgramDraft[]) => void }) {
  const t = useTranslations('setup');
  const tCommon = useTranslations('common');
  return (
    <>
      {programs.map((p, i) => (
        <div key={i} className={styles.programRow}>
          <div className={styles.programHead}>
            <label className={styles.fieldGroup}><span className={styles.label}>{t('programmaNaam', { nr: i + 1 })}</span><input className={styles.input} value={p.name} maxLength={80} onChange={(e) => onChange(change(programs, i, { name: e.target.value }))} /></label>
            <button type="button" className={styles.removeBtn} onClick={() => onChange(programs.filter((_, j) => j !== i))} aria-label={`${tCommon('verwijderen')} ${p.name}`}>✕</button>
          </div>
          {products.length > 0 && (
            <div className={styles.programProducts} role="group" aria-label={t('programmaProducten')}>
              {products.map((name) => (
                <label key={name} className={styles.radioLabel}>
                  <input type="checkbox" checked={p.products.includes(name)} onChange={(e) => onChange(change(programs, i, { products: e.target.checked ? [...p.products, name] : p.products.filter((x) => x !== name) }))} />
                  {name}
                </label>
              ))}
            </div>
          )}
        </div>
      ))}
      <button type="button" className={styles.btnOutline} onClick={() => onChange([...programs, emptyProgram()])}>{t('programmaToevoegen')}</button>
    </>
  );
}

// What is in stock now, and from what level to warn
export function StockStep({ products, onChange }: { products: ProductDraft[]; onChange: (products: ProductDraft[]) => void }) {
  const t = useTranslations('setup');
  return (
    <>
      {products.every((p) => !p.name.trim()) && <p className={styles.hint}>{t('voorraadLeeg')}</p>}
      {products.map((p, i) => p.name.trim() && (
        <div key={i} className={styles.stockRow}>
          <strong>{p.name}</strong>
          <label className={styles.fieldGroup}><span className={styles.label}>{t('voorraadNu', { unit: p.unit })}</span><input className={styles.input} inputMode="decimal" value={p.stock} placeholder="0" onChange={(e) => onChange(change(products, i, { stock: e.target.value }))} /></label>
          <label className={styles.fieldGroup}><span className={styles.label}>{t('voorraadMinimum', { unit: p.unit })}</span><input className={styles.input} inputMode="decimal" value={p.minStock} placeholder="0" onChange={(e) => onChange(change(products, i, { minStock: e.target.value }))} /></label>
        </div>
      ))}
    </>
  );
}
