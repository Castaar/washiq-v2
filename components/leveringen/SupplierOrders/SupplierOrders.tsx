'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/ui/Toast/ToastProvider';
import type { SupplierOrderData, SupplierOrderLineData } from '@/lib/supplier-orders';
import styles from './SupplierOrders.module.scss';

export interface OrderProduct { id: string; name: string; unit: string; supplier: string }

type DraftLine = { key: number; chemicalId: string; name: string; unit: string; quantity: string };
const OTHER = '__other__';
let nextKey = 1;
const emptyLine = (): DraftLine => ({ key: nextKey++, chemicalId: '', name: '', unit: '', quantity: '' });

// What is on order with suppliers for this carwash: quantities per product, partial
// deliveries and what is still to come (saldo).
export function SupplierOrders({
  siteId, initialOrders, products, suppliers, canRemove, hasRequests = false,
}: {
  siteId: string;
  initialOrders: SupplierOrderData[];
  products: OrderProduct[];
  suppliers: string[];
  canRemove: boolean;
  hasRequests?: boolean; // open requests are shown right below: never say nothing is on order
}) {
  const t = useTranslations('leveranciersBestellingen');
  const locale = useLocale();
  const loc = locale === 'fr' ? 'fr-BE' : 'nl-BE';
  const router = useRouter();
  const { showToast } = useToast();
  const [orders, setOrders] = useState(initialOrders);
  const [formOpen, setFormOpen] = useState(false);
  const [supplier, setSupplier] = useState('');
  const [otherSupplier, setOtherSupplier] = useState(false);
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([emptyLine()]);
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [qty, setQty] = useState<Record<string, string>>({});
  const [showDone, setShowDone] = useState(false);

  const num = (n: number) => n.toLocaleString(loc, { maximumFractionDigits: 3 });
  const amount = (n: number, unit: string) => `${num(n)}${unit ? ` ${unit}` : ''}`;
  const fmtDay = (iso: string) => new Date(iso).toLocaleDateString(loc, { day: '2-digit', month: '2-digit', timeZone: 'Europe/Brussels' });
  const open = orders.filter((o) => o.status === 'besteld' || o.status === 'deels');
  const done = orders.filter((o) => o.status === 'geleverd' || o.status === 'afgesloten');

  const replace = (o: SupplierOrderData) => setOrders((prev) => prev.map((x) => (x.id === o.id ? o : x)));
  const setLine = (key: number, patch: Partial<DraftLine>) => setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  function resetForm() {
    setSupplier(''); setOtherSupplier(false); setReference(''); setNote(''); setLines([emptyLine()]); setFormError(''); setFormOpen(false);
  }

  async function submit() {
    const payload = lines
      .map((l) => ({ chemicalId: l.chemicalId && l.chemicalId !== OTHER ? l.chemicalId : null, name: l.name.trim(), unit: l.unit.trim(), quantity: parseFloat(l.quantity.replace(',', '.')) }))
      .filter((l) => (l.chemicalId || l.name) && l.quantity > 0);
    if (payload.length === 0) { setFormError(t('minstensEen')); return; }
    setBusy('new');
    try {
      const res = await fetch('/api/supplier-orders', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ siteId, supplier, reference, note, lines: payload }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) { setFormError((data as { error?: string } | null)?.error ?? t('mislukt')); return; }
      setOrders((prev) => [data as SupplierOrderData, ...prev]);
      resetForm();
      showToast(t('bestellingOpgeslagen'));
    } finally { setBusy(null); }
  }

  async function act(o: SupplierOrderData, body: Record<string, unknown>, okMsg?: string) {
    setBusy(o.id);
    try {
      const res = await fetch(`/api/supplier-orders/${o.id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) { showToast((data as { error?: string } | null)?.error ?? t('mislukt')); return; }
      replace(data as SupplierOrderData);
      if (okMsg) showToast(okMsg);
      // Voorraad lines changed the stock list below
      router.refresh();
    } finally { setBusy(null); }
  }

  async function deliverLine(o: SupplierOrderData, l: SupplierOrderLineData) {
    const key = `${o.id}:${l.id}`;
    const q = parseFloat((qty[key] ?? '').replace(',', '.')) || l.saldo;
    if (!(q > 0)) return;
    await act(o, { action: 'deliver', lineId: l.id, quantity: q }, t('leveringGeregistreerd'));
    setQty((prev) => { const n = { ...prev }; delete n[key]; return n; });
  }

  async function remove(o: SupplierOrderData) {
    if (!confirm(t('verwijderenBevestig'))) return;
    setBusy(o.id);
    try {
      const res = await fetch(`/api/supplier-orders/${o.id}`, { method: 'DELETE' });
      if (res.ok) setOrders((prev) => prev.filter((x) => x.id !== o.id));
    } finally { setBusy(null); }
  }

  const statusLabel = (o: SupplierOrderData) => t(`status.${o.status}`);

  const renderOrder = (o: SupplierOrderData) => {
    const isOpen = o.status === 'besteld' || o.status === 'deels';
    return (
      <div key={o.id} className={[styles.order, busy === o.id ? styles.busy : ''].join(' ')}>
        <div className={styles.orderHead}>
          <div className={styles.orderTitle}>
            <strong>{o.supplier || t('geenLeverancier')}</strong>
            {o.reference && <span className={styles.ref}>{o.reference}</span>}
          </div>
          <span className={[styles.badge, styles[`badge_${o.status}`]].join(' ')}>{statusLabel(o)}</span>
        </div>
        <p className={styles.meta}>
          {t('besteldOpDoor', { datum: fmtDay(o.orderedAt), naam: o.orderedByName || '—' })}
          {o.closedAt && ` · ${t('afgeslotenOpDoor', { datum: fmtDay(o.closedAt), naam: o.closedByName || '—' })}`}
        </p>
        {o.note && <p className={styles.note}>{o.note}</p>}

        <div className={styles.lines}>
          {o.lines.map((l) => {
            const key = `${o.id}:${l.id}`;
            return (
              <div key={l.id} className={styles.line}>
                <div className={styles.lineInfo}>
                  <span className={styles.lineName}>{l.name}{l.chemicalId && <span className={styles.stockTag}>{t('voorraad')}</span>}</span>
                  <span className={styles.lineNums}>
                    {t('besteld')} {amount(l.quantity, l.unit)} · {t('geleverd')} {amount(l.delivered, l.unit)}
                    {isOpen && l.saldo > 0 && <> · <strong className={styles.saldo}>{t('nogTeLeveren', { aantal: amount(l.saldo, l.unit) })}</strong></>}
                    {!isOpen && o.status === 'afgesloten' && l.delivered < l.quantity && <> · <span className={styles.dropped}>{t('vervallen', { aantal: amount(Math.round((l.quantity - l.delivered) * 1000) / 1000, l.unit) })}</span></>}
                  </span>
                  {l.deliveries.length > 0 && (
                    <span className={styles.deliveries}>
                      {l.deliveries.map((d) => (
                        <span key={d.id} className={styles.delivery}>
                          {fmtDay(d.at)} +{amount(d.quantity, l.unit)}{d.byName ? ` (${d.byName})` : ''}
                          <button type="button" className={styles.undo} title={t('ongedaanMaken')} aria-label={t('ongedaanMaken')}
                            onClick={() => { if (confirm(t('ongedaanBevestig'))) act(o, { action: 'undoDelivery', lineId: l.id, deliveryId: d.id }); }}>↺</button>
                        </span>
                      ))}
                    </span>
                  )}
                </div>
                {isOpen && l.saldo > 0 && (
                  <div className={styles.deliverRow}>
                    <input
                      className={styles.qtyInput}
                      type="text"
                      inputMode="decimal"
                      placeholder={num(l.saldo)}
                      value={qty[key] ?? ''}
                      onChange={(e) => setQty((prev) => ({ ...prev, [key]: e.target.value }))}
                      aria-label={t('hoeveelheidGeleverd', { naam: l.name })}
                    />
                    <button type="button" className={styles.primaryBtn} disabled={busy === o.id} onClick={() => deliverLine(o, l)}>
                      {t('geleverdKnop')}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className={styles.actions}>
          {isOpen && o.lines.filter((l) => l.saldo > 0).length > 1 && (
            <button type="button" className={styles.secondaryBtn} disabled={busy === o.id}
              onClick={() => { if (confirm(t('allesGeleverdBevestig'))) act(o, { action: 'deliverAll' }, t('leveringGeregistreerd')); }}>
              {t('allesGeleverd')}
            </button>
          )}
          {isOpen && (
            <button type="button" className={styles.linkBtn} disabled={busy === o.id}
              onClick={() => { if (confirm(t('afsluitenBevestig'))) act(o, { action: 'close' }); }}>
              {t('afsluiten')}
            </button>
          )}
          {o.status === 'afgesloten' && (
            <button type="button" className={styles.linkBtn} disabled={busy === o.id} onClick={() => act(o, { action: 'reopen' })}>
              {t('heropenen')}
            </button>
          )}
          {canRemove && (
            <button type="button" className={[styles.linkBtn, styles.danger].join(' ')} disabled={busy === o.id} onClick={() => remove(o)}>
              {t('verwijderen')}
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className={styles.wrap}>
      <div className={styles.header}>
        <div>
          <h2 className={styles.title}>{t('titel')}</h2>
          <p className={styles.sub}>{t('uitleg')}</p>
        </div>
        {!formOpen && (
          <button type="button" className={styles.primaryBtn} onClick={() => setFormOpen(true)}>{t('nieuw')}</button>
        )}
      </div>

      {formOpen && (
        <div className={styles.form}>
          <div className={styles.formRow}>
            <label className={styles.field}>
              <span>{t('leverancier')}</span>
              <select className={styles.input} value={otherSupplier ? OTHER : supplier} onChange={(e) => { setOtherSupplier(e.target.value === OTHER); setSupplier(e.target.value === OTHER ? '' : e.target.value); }}>
                <option value="">{t('kiesLeverancier')}</option>
                {suppliers.map((s) => <option key={s} value={s}>{s}</option>)}
                <option value={OTHER}>{t('andereLeverancier')}</option>
              </select>
              {otherSupplier && <input className={styles.input} value={supplier} onChange={(e) => setSupplier(e.target.value)} placeholder={t('leverancierPlaceholder')} aria-label={t('leverancier')} />}
            </label>
            <label className={styles.field}>
              <span>{t('referentie')}</span>
              <input className={styles.input} value={reference} onChange={(e) => setReference(e.target.value)} placeholder={t('referentiePlaceholder')} />
            </label>
          </div>

          {lines.map((l) => (
            <div key={l.key} className={styles.formLine}>
              <select className={styles.input} value={l.chemicalId} onChange={(e) => {
                const p = products.find((x) => x.id === e.target.value);
                // The product's own supplier, as long as none was chosen yet
                if (p && !supplier && !otherSupplier && suppliers.includes(p.supplier)) setSupplier(p.supplier);
                setLine(l.key, { chemicalId: e.target.value, unit: p ? p.unit : l.unit, name: p ? '' : l.name });
              }} aria-label={t('product')}>
                <option value="">{t('kiesProduct')}</option>
                {products.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.unit})</option>)}
                <option value={OTHER}>{t('anderProduct')}</option>
              </select>
              {l.chemicalId === OTHER && (
                <>
                  <input className={styles.input} value={l.name} onChange={(e) => setLine(l.key, { name: e.target.value })} placeholder={t('productNaam')} />
                  <input className={[styles.input, styles.unitInput].join(' ')} value={l.unit} onChange={(e) => setLine(l.key, { unit: e.target.value })} placeholder={t('eenheid')} />
                </>
              )}
              <input className={[styles.input, styles.qtyField].join(' ')} type="text" inputMode="decimal" value={l.quantity}
                onChange={(e) => setLine(l.key, { quantity: e.target.value })}
                placeholder={l.unit ? t('aantalIn', { eenheid: l.unit }) : t('aantal')} aria-label={t('aantal')} />
              {lines.length > 1 && (
                <button type="button" className={styles.removeLine} aria-label={t('lijnVerwijderen')} onClick={() => setLines((prev) => prev.filter((x) => x.key !== l.key))}>✕</button>
              )}
            </div>
          ))}
          <button type="button" className={styles.linkBtn} onClick={() => setLines((prev) => [...prev, emptyLine()])}>{t('lijnToevoegen')}</button>

          <label className={styles.field}>
            <span>{t('opmerking')}</span>
            <input className={styles.input} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('opmerkingPlaceholder')} />
          </label>
          <p className={styles.sub}>{t('voorraadUitleg')}</p>
          {formError && <p className={styles.error}>{formError}</p>}
          <div className={styles.actions}>
            <button type="button" className={styles.primaryBtn} disabled={busy === 'new'} onClick={submit}>{busy === 'new' ? '…' : t('opslaan')}</button>
            <button type="button" className={styles.linkBtn} onClick={resetForm}>{t('annuleren')}</button>
          </div>
        </div>
      )}

      {open.length === 0 ? !hasRequests && (
        <p className={styles.empty}>{t('niksInBestelling')}</p>
      ) : (
        <div className={styles.list}>{open.map(renderOrder)}</div>
      )}

      {done.length > 0 && (
        <>
          <button type="button" className={styles.linkBtn} onClick={() => setShowDone((v) => !v)}>
            {showDone ? t('verbergAfgerond') : t('toonAfgerond', { count: done.length })}
          </button>
          {showDone && <div className={styles.list}>{done.map(renderOrder)}</div>}
        </>
      )}
    </div>
  );
}
