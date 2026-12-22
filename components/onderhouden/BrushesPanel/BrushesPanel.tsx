'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/Badge/Badge';
import { BRUSH_CATEGORIES, BRUSH_CATEGORY_KEYS, brushCategoryInfo, sameBrushType, textileDay, tunnelSteps, type BrushCategory } from '@/lib/brushes';
import { BottomSheet } from '@/components/ui/BottomSheet/BottomSheet';
import { BorstelBeeld, brushWear, wearTone } from '@/components/onderhouden/BorstelBeeld/BorstelBeeld';
import styles from './BrushesPanel.module.scss';

export type { BrushCategory };

export interface BrushItem {
  id: string;
  category: BrushCategory;
  label: string;
  order: number;
  place: number | null; // in the tunnel, chosen by the owner
  washesAtLastReplacement: number;
  lifetime: number | null; // washes until it should be replaced; null: not chosen yet
  lastReplacedAt: string | null;
}

const CATEGORIES = BRUSH_CATEGORY_KEYS;

function fmtDate(iso: string, dateLocale: string) {
  return new Date(iso).toLocaleDateString(dateLocale, { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export function BrushesPanel({
  siteId,
  currentTellerstand,
  isOwner,
  initialBrushes,
}: {
  siteId: string;
  currentTellerstand: number;
  isOwner: boolean;
  initialBrushes: BrushItem[];
}) {
  const t = useTranslations('brushes');
  const tAlerts = useTranslations('alerts');
  const tCommon = useTranslations('common');
  const tPagina = useTranslations('onderhoudPagina');
  const locale = useLocale();
  const dateLocale = locale === 'fr' ? 'fr-BE' : 'nl-BE';
  // Canonical Dutch labels — used for the default brush label that gets saved to the DB.
  const CATEGORY_LABEL = Object.fromEntries(BRUSH_CATEGORIES.map((c) => [c.key, c.label])) as Record<BrushCategory, string>;
  // Translated labels — display only.
  const categoryDisplay = (c: string) => (brushCategoryInfo(c) ? tPagina(`borstelCategorie.${c}`) : c);
  const [brushes, setBrushes] = useState(initialBrushes);
  const [replacingId, setReplacingId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState('');

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [lifetimeDraft, setLifetimeDraft] = useState('');
  const [lifetimeState, setLifetimeState] = useState<'' | 'busy' | 'error'>('');

  const [orderOpen, setOrderOpen] = useState(false);
  const [orderState, setOrderState] = useState<'' | 'busy' | 'error'>('');

  const [formOpen, setFormOpen] = useState(false);
  const [newCategory, setNewCategory] = useState<BrushCategory>('dak');
  const [addError, setAddError] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [newAlreadyUsed, setNewAlreadyUsed] = useState('');
  const [newTextileDate, setNewTextileDate] = useState('');
  const [dateId, setDateId] = useState<string | null>(null);
  const [dateDraft, setDateDraft] = useState('');
  const [dateState, setDateState] = useState<'' | 'busy' | 'error'>('');
  const [saving, setSaving] = useState(false);

  function suggestLabel(category: BrushCategory) {
    const n = brushes.filter((b) => b.category === category).length + 1;
    return (brushCategoryInfo(category)?.max ?? 1) > 1 ? `${CATEGORY_LABEL[category]} ${n}` : CATEGORY_LABEL[category];
  }

  async function handleAdd() {
    const label = newLabel.trim() || suggestLabel(newCategory);
    const alreadyUsed = Math.max(0, Number(newAlreadyUsed) || 0);
    setAddError('');
    setSaving(true);
    try {
      const res = await fetch('/api/brushes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ siteId, category: newCategory, label, currentTellerstand, alreadyUsed, textileDate: newTextileDate || undefined }),
      });
      if (res.ok) {
        const { id, lifetime, lastReplacedAt } = (await res.json()) as { id: string; lifetime: number | null; lastReplacedAt: string | null };
        setBrushes((prev) => [
          ...prev,
          {
            id,
            category: newCategory,
            label,
            order: prev.filter((b) => b.category === newCategory).length,
            place: null,
            washesAtLastReplacement: currentTellerstand - alreadyUsed,
            lifetime,
            lastReplacedAt,
          },
        ]);
        setNewLabel('');
        setNewAlreadyUsed('');
        setNewTextileDate('');
        setFormOpen(false);
      } else {
        const err = (await res.json().catch(() => null)) as { error?: string } | null;
        setAddError(err?.error ?? tPagina('toevoegenMislukt'));
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleReplace(brush: BrushItem) {
    setReplacingId(brush.id);
    setConfirmId(null);
    try {
      const res = await fetch(`/api/brushes/${brush.id}/replace`, { method: 'POST' });
      if (res.ok) {
        const data = (await res.json()) as { washesAtLastReplacement: number; lastReplacedAt: string };
        setBrushes((prev) => prev.map((b) => (b.id === brush.id
          ? { ...b, washesAtLastReplacement: data.washesAtLastReplacement, lastReplacedAt: data.lastReplacedAt }
          : b)));
      }
    } finally {
      setReplacingId(null);
    }
  }

  async function handleRename(id: string) {
    if (!editLabel.trim()) { setEditingId(null); return; }
    const res = await fetch(`/api/brushes/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ label: editLabel.trim() }),
    });
    if (res.ok) {
      setBrushes((prev) => prev.map((b) => (b.id === id ? { ...b, label: editLabel.trim() } : b)));
    }
    setEditingId(null);
  }

  async function handleDate(id: string) {
    setDateState('busy');
    const res = await fetch(`/api/brushes/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ textileDate: dateDraft || null }),
    }).catch(() => null);
    if (!res?.ok) { setDateState('error'); return; }
    const { lastReplacedAt } = (await res.json()) as { lastReplacedAt: string | null };
    setBrushes((prev) => prev.map((b) => (b.id === id ? { ...b, lastReplacedAt } : b)));
    setDateState('');
    setDateId(null);
  }

  function select(id: string) {
    const b = brushes.find((x) => x.id === id);
    setSelectedId(id);
    setLifetimeDraft(b?.lifetime ? String(b.lifetime) : '');
    setLifetimeState('');
  }

  async function handleLifetime(brush: BrushItem) {
    const digits = lifetimeDraft.replace(/[\s.]/g, '');
    if (digits && !/^[1-9]\d*$/.test(digits)) { setLifetimeState('error'); return; }
    const lifetime = digits ? Number(digits) : null;
    setLifetimeState('busy');
    const res = await fetch(`/api/brushes/${brush.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lifetime }),
    }).catch(() => null);
    if (!res?.ok) { setLifetimeState('error'); return; }
    const same = sameBrushType(brush.category);
    setBrushes((prev) => prev.map((b) => (b.id === brush.id || same.includes(b.category) ? { ...b, lifetime } : b)));
    setLifetimeState('');
  }

  async function handleDelete(id: string) {
    setDeletingId(id);
    try {
      const res = await fetch(`/api/brushes/${id}`, { method: 'DELETE' });
      if (res.ok) { setBrushes((prev) => prev.filter((b) => b.id !== id)); setSelectedId(null); }
    } finally {
      setDeletingId(null);
    }
  }

  // Only positions this carwash actually has (plus any legacy category on old data)
  const knownCats = new Set<string>(CATEGORIES);
  const legacy = [...new Set(brushes.map((b) => b.category).filter((c) => !knownCats.has(c)))];
  const grouped = [...CATEGORIES, ...legacy].map((cat) => ({
    category: cat as BrushCategory,
    items: brushes.filter((b) => b.category === cat).sort((a, b) => a.order - b.order),
  })).filter((g) => g.items.length > 0);
  const availableCats = CATEGORIES.filter((c) => brushes.filter((b) => b.category === c).length < (brushCategoryInfo(c)?.max ?? 1));

  const washesOf = (b: BrushItem) => (currentTellerstand > 0 ? Math.max(0, currentTellerstand - b.washesAtLastReplacement) : null);
  const steps = tunnelSteps(grouped.flatMap((g) => g.items));
  // "RUW 1 links" and "RUW 1 rechts" move together, so show them as one: "RUW 1 (links + rechts)"
  function stepName(items: BrushItem[]) {
    if (items.length === 1) return items[0].label;
    const names = [...new Set(items.map((b) => b.label.replace(/\s*\b(links|rechts)\b/i, '').trim()))];
    return names.length === 1 ? `${names[0]} (${t('linksEnRechts')})` : items.map((b) => b.label).join(' + ');
  }

  async function moveStep(from: number, to: number) {
    const next = steps.filter((s) => !s.fixed).map((s) => s.brushes.map((b) => b.id));
    next.splice(to, 0, ...next.splice(from, 1));
    const before = brushes;
    const places = new Map(next.flatMap((ids, place) => ids.map((id) => [id, place] as const)));
    setBrushes((prev) => prev.map((b) => ({ ...b, place: places.get(b.id) ?? b.place })));
    setOrderState('busy');
    const ok = await fetch('/api/brushes/order', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ siteId, steps: next }),
    }).then((res) => res.ok, () => false);
    if (!ok) setBrushes(before);
    setOrderState(ok ? '' : 'error');
  }

  const selected = brushes.find((b) => b.id === selectedId);

  function renderBrush(b: BrushItem) {
      const washesSince = washesOf(b);
      const wear = brushWear({ washes: washesSince, lifetime: b.lifetime });
      const tone = wearTone(wear);
      return (
        <div key={b.id} className={[styles.brushCard, tone !== 'ok' ? styles.worn : ''].filter(Boolean).join(' ')}>
          <div className={styles.brushBody}>
            <div className={styles.brushTitleRow}>
              {editingId === b.id ? (
                <input
                  className={styles.editInput}
                  value={editLabel}
                  onChange={(e) => setEditLabel(e.target.value)}
                  onBlur={() => handleRename(b.id)}
                  onKeyDown={(e) => e.key === 'Enter' && handleRename(b.id)}
                  autoFocus
                />
              ) : (
                <p
                  className={styles.brushLabel}
                  onClick={isOwner ? () => { setEditingId(b.id); setEditLabel(b.label); } : undefined}
                >
                  {b.label}
                </p>
              )}
              {tone !== 'ok' && <Badge variant={tone === 'alert' ? 'red' : 'amber'} size="sm">{t(tone === 'alert' ? 'vervangen' : 'bijnaVersleten')}</Badge>}
            </div>
            <div className={styles.brushMeta}>
              {washesSince != null && (
                <span>{t('wasbeurtenSindsVervanging', { count: washesSince.toLocaleString(dateLocale) })}</span>
              )}
              {(b.lastReplacedAt || isOwner) && (
                <span className={styles.textileDate}>
                  {t('laatsteTextiel', { date: b.lastReplacedAt ? fmtDate(b.lastReplacedAt, dateLocale) : t('datumOnbekend') })}
                  {isOwner && dateId !== b.id && (
                    <button type="button" className={styles.dateBtn} aria-label={t('datumAanpassenVan', { label: b.label })}
                      onClick={() => { setDateId(b.id); setDateDraft(b.lastReplacedAt ? textileDay(b.lastReplacedAt) : ''); setDateState(''); }}>{t('datumAanpassen')}</button>
                  )}
                </span>
              )}
            </div>
            {dateId === b.id && (
              <form className={styles.dateForm} onSubmit={(e) => { e.preventDefault(); handleDate(b.id); }}>
                <input type="date" className={styles.input} aria-label={t('textielDatum')} min="2000-01-01" max={textileDay(new Date())} value={dateDraft} onChange={(e) => setDateDraft(e.target.value)} />
                <button type="submit" className={styles.saveBtn} disabled={dateState === 'busy'}>{dateState === 'busy' ? tCommon('bezig') : tCommon('opslaan')}</button>
                <button type="button" className={styles.cancelBtn} onClick={() => setDateId(null)}>{tCommon('annuleren')}</button>
                {dateState === 'error' && <p className={styles.dateError} role="alert">{t('datumFout')}</p>}
              </form>
            )}
            {wear != null && (
              <div className={styles.wearBar} aria-hidden="true"><span className={styles[`wear_${tone}`]} style={{ width: `${Math.min(100, wear * 100)}%` }} /></div>
            )}
            {wear != null && <span className={styles.wearText}>{t('levensduurDetail', { pct: Math.round(wear * 100), max: b.lifetime!.toLocaleString(dateLocale) })}</span>}
          </div>
          <div className={styles.brushActions}>
            {confirmId === b.id ? (
              <div className={styles.confirmRow}>
                <span className={styles.confirmText}>{t('nieuwTextielVandaag')}</span>
                <button type="button" className={styles.confirmYes} onClick={() => handleReplace(b)} disabled={replacingId === b.id}>
                  {replacingId === b.id ? '...' : tAlerts('ja')}
                </button>
                <button type="button" className={styles.confirmNo} onClick={() => setConfirmId(null)}>{tAlerts('nee')}</button>
              </div>
            ) : (
              <button type="button" className={styles.replaceBtn} onClick={() => setConfirmId(b.id)} disabled={replacingId === b.id}>
                {t('nieuwTextielGestoken')}
              </button>
            )}
            {isOwner && (
              <button
                type="button"
                className={styles.deleteBtn}
                onClick={() => handleDelete(b.id)}
                disabled={deletingId === b.id}
                aria-label={t('verwijderen', { label: b.label })}
              >
                {deletingId === b.id ? '...' : '✕'}
              </button>
            )}
          </div>
        </div>
      );
  }

  return (
    <div className={styles.wrap}>
      <BorstelBeeld brushes={grouped.flatMap((g) => g.items).map((b) => ({ id: b.id, category: b.category, label: b.label, place: b.place, washes: washesOf(b), lifetime: b.lifetime }))} selectedId={selectedId} onSelect={select} />
      {isOwner && brushes.some((b) => !b.lifetime) && <p className={styles.addFormHint}>{t('levensduurOntbreekt')}</p>}
      {isOwner && steps.filter((s) => !s.fixed).length > 1 && (
        orderOpen ? (
          <div className={styles.addForm}>
            <p className={styles.orderTitle}>{t('volgordeTitel')}</p>
            <p className={styles.addFormHint}>{t('volgordeUitleg')}</p>
            <ol className={styles.orderList}>
              {steps.map((step, i) => (
                <li key={step.key} className={styles.orderRow}>
                  <span className={styles.orderNumber}>{i + 1}</span>
                  <span className={styles.orderName}>{stepName(step.brushes)}</span>
                  {step.fixed ? <span className={styles.orderFixed}>{t('altijdAchteraan')}</span> : (
                    <>
                      <button type="button" className={styles.orderBtn} aria-label={t('naarVoor', { label: stepName(step.brushes) })} disabled={orderState === 'busy' || i === 0} onClick={() => moveStep(i, i - 1)}>↑</button>
                      <button type="button" className={styles.orderBtn} aria-label={t('naarAchter', { label: stepName(step.brushes) })} disabled={orderState === 'busy' || !steps[i + 1] || steps[i + 1].fixed} onClick={() => moveStep(i, i + 1)}>↓</button>
                    </>
                  )}
                </li>
              ))}
            </ol>
            {orderState === 'error' && <p className={styles.addFormHint} role="alert">{t('volgordeFout')}</p>}
            <div className={styles.addFormActions}>
              <button type="button" className={styles.saveBtn} onClick={() => setOrderOpen(false)}>{t('volgordeKlaar')}</button>
            </div>
          </div>
        ) : (
          <button type="button" className={styles.openFormBtn} onClick={() => { setOrderState(''); setOrderOpen(true); }}>{t('volgordeAanpassen')}</button>
        )
      )}
      {selected && (
        <BottomSheet open onClose={() => setSelectedId(null)} title={categoryDisplay(selected.category)}>
          <div className={styles.section}>
            {renderBrush(selected)}
            {isOwner && (
              <form className={styles.addForm} onSubmit={(e) => { e.preventDefault(); handleLifetime(selected); }}>
                <label className={styles.lifetime}>
                  <span>{t('levensduur')}</span>
                  <input className={styles.input} inputMode="numeric" value={lifetimeDraft} onChange={(e) => setLifetimeDraft(e.target.value)} placeholder={t('levensduurVb')} />
                </label>
                <p className={styles.addFormHint}>{t('levensduurUitleg')}</p>
                {lifetimeState === 'error' && <p className={styles.addFormHint} role="alert">{t('levensduurFout')}</p>}
                <div className={styles.addFormActions}>
                  <button type="submit" className={styles.saveBtn} disabled={lifetimeState === 'busy'}>{lifetimeState === 'busy' ? tCommon('bezig') : tCommon('opslaan')}</button>
                </div>
              </form>
            )}
          </div>
        </BottomSheet>
      )}

      {brushes.length === 0 && !isOwner && (
        <p className={styles.empty}>{t('geenBorstels')}</p>
      )}

      {grouped.map(({ category, items }) => (
        <div key={category} className={styles.section}>
          <h2 className={styles.sectionTitle}>{categoryDisplay(category)}</h2>
          {items.map((b) => renderBrush(b))}
        </div>
      ))}

      {isOwner && (
        formOpen ? (
          <div className={styles.addForm}>
            <div className={styles.addFormRow}>
              <select className={styles.select} value={newCategory} onChange={(e) => setNewCategory(e.target.value as BrushCategory)}>
                {availableCats.map((c) => (
                  <option key={c} value={c}>{categoryDisplay(c)}</option>
                ))}
              </select>
              <input
                className={styles.input}
                placeholder={suggestLabel(newCategory)}
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
              />
            </div>
            <div className={styles.addFormRow}>
              <input
                type="number"
                min="0"
                className={styles.input}
                placeholder={t('reedsGebruikt')}
                value={newAlreadyUsed}
                onChange={(e) => setNewAlreadyUsed(e.target.value)}
              />
            </div>
            <p className={styles.addFormHint}>{t('reedsGebruiktHint')}</p>
            <label className={styles.lifetime}>
              <span>{t('textielDatum')}</span>
              <input type="date" className={styles.input} min="2000-01-01" max={textileDay(new Date())} value={newTextileDate} onChange={(e) => setNewTextileDate(e.target.value)} />
            </label>
            <p className={styles.addFormHint}>{t('textielDatumHint')}</p>
            {addError && <p className={styles.addFormHint}>{addError}</p>}
            <div className={styles.addFormActions}>
              <button type="button" className={styles.cancelBtn} onClick={() => { setFormOpen(false); setNewLabel(''); }}>{tCommon('annuleren')}</button>
              <button type="button" className={styles.saveBtn} onClick={handleAdd} disabled={saving}>
                {saving ? tCommon('bezig') : t('borstelToevoegen')}
              </button>
            </div>
          </div>
        ) : (
          <button type="button" className={styles.openFormBtn} onClick={() => { setNewLabel(''); setAddError(''); if (availableCats[0] && !availableCats.includes(newCategory)) setNewCategory(availableCats[0]); setFormOpen(true); }} disabled={availableCats.length === 0}>
            {t('openBorstelToevoegen')}
          </button>
        )
      )}
    </div>
  );
}
