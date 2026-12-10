'use client';

import { waterUsageWarning } from '@/lib/water-check';
import { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { countInstantForDay } from '@/lib/dates';
import { counterOffset, toMachineReading, resetsBetween, type CounterReset } from '@/lib/counter';
import styles from './WeeklyEntryForm.module.scss';

export interface Chemical {
  id: string;
  name: string;
  unit: string;
  current_stock?: number | null;
}

export interface Program {
  id: string;
  name: string;
  chemicals: Chemical[];
}

export interface WashesTask {
  id: string;
  description: string;
  triggerValue: number;
  washesAtLastDone: number;
}

export interface LastEntryData {
  weekStart?: string;
  tellerstand: number;
  waterLiters: number;
  waterTellerstand: number;
  energyKw: number;
  saltKg: number;
  blobLiters: number;
  programCounts: { programId: string; count: number }[];
  chemicalUsages: { chemicalId: string; programId: string; amount: number }[];
}

export interface WeeklyEntryFormProps {
  siteId: string;
  programs: Program[];
  products: Chemical[];
  lastEntry: LastEntryData | null;
  washesTasks?: WashesTask[];
  startCarCount?: number;
  startWaterCount?: number;
  contentTranslations?: Record<string, string>;
  // Selfcarwash: same ingave, but wagens can't be tracked — no tellerstand / programma's
  isSelfcarwash?: boolean;
  // Wash counter resets for this site (machine counter set to 0)
  counterResets?: CounterReset[];
  // First day of the current owner's figures (lib/statsFrom.ts)
  statsFrom?: string | null;
}

// The ingave is stored on the exact date that was picked (00:00 UTC), not snapped to a week.
function dateStringToDay(dateStr: string): Date {
  return new Date(`${dateStr}T00:00:00Z`);
}

function dateToDateString(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function fmtDayMonth(d: Date): string {
  return `${d.getUTCDate().toString().padStart(2, '0')}/${(d.getUTCMonth() + 1).toString().padStart(2, '0')}`;
}

// ─── Delta helper ────────────────────────────────────────────
function getDelta(valueStr: string, lastValue: number | undefined | null): number | null {
  if (lastValue === undefined || lastValue === null) return null;
  const curr = parseFloat(valueStr);
  if (isNaN(curr) || valueStr === '') return null;
  return Math.round((curr - lastValue) * 100) / 100;
}

// ─── Single entry field ───────────────────────────────────────
function EntryField({
  label,
  value,
  onChange,
  delta,
  lastValue,
  stockLabel,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  delta: number | null;
  lastValue?: number | null;
  stockLabel?: string;
}) {
  const t = useTranslations('ingave');
  const sign = delta !== null && delta >= 0 ? '+' : '';
  const deltaClass = delta !== null && delta < 0 ? styles.negative : styles.positive;

  return (
    <div className={styles.fieldGroup}>
      <label className={styles.fieldLabel}>{label}</label>
      <div className={styles.inputWrap}>
        <input
          className={styles.input}
          type="number"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="—"
        />
        {delta !== null && (
          <span className={[styles.deltaBadge, deltaClass].join(' ')}>
            {sign}{delta}
          </span>
        )}
      </div>
      {lastValue != null && (
        <span className={styles.lastValue}>{t('vorige', { value: String(lastValue) })}</span>
      )}
      {stockLabel && (
        <span className={styles.stockHint}>{stockLabel}</span>
      )}
    </div>
  );
}

// ─── Section header ───────────────────────────────────────────
function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h2 className={styles.sectionTitle}>{children}</h2>;
}

// ─── Main form ────────────────────────────────────────────────
export function WeeklyEntryForm({ siteId, programs, products, lastEntry, washesTasks = [], startCarCount = 0, startWaterCount = 0, contentTranslations = {}, isSelfcarwash = false, counterResets = [], statsFrom = null }: WeeklyEntryFormProps) {
  const router = useRouter();
  const t = useTranslations('ingave');
  const tCommon = useTranslations('common');
  const loc = useLocale() === 'fr' ? 'fr-BE' : 'nl-BE';
  const tProduct = (name: string) => contentTranslations[`product.${name}`] || name;
  const tProgram = (name: string) => contentTranslations[`program.${name}`] || name;

  const uniqueChemicals = useMemo(() => {
    const seen = new Set<string>();
    const result: Chemical[] = [];
    for (const c of products) {
      if (!seen.has(c.id)) { seen.add(c.id); result.push(c); }
    }
    return result;
  }, [products]);

  const [programCounts, setProgramCounts] = useState<Record<string, string>>(
    () => Object.fromEntries(programs.map((p) => [p.id, ''])),
  );
  const [newTellerstand, setNewTellerstand] = useState('');
  const [electricityAmount, setElectricityAmount] = useState('');
  const [gasAmount, setGasAmount] = useState(''); // selfcarwash: natural gas for the warm water
  const [revenue, setRevenue] = useState('');
  const [newWaterTellerstand, setNewWaterTellerstand] = useState('');
  // Per product: the new physical stock count (not a usage amount) — posted
  // straight to /api/stock/reading, which derives consumption itself from
  // (previous reading + deliveries since - this new count), same as Instellingen.
  const [stockCounts, setStockCounts] = useState<Record<string, string>>(
    () => Object.fromEntries(uniqueChemicals.map((c) => [c.id, ''])),
  );
  // An ingave is always about the previous month (Danny): default to its last day
  const [pickedDate, setPickedDate] = useState<string>(() => {
    const now = new Date();
    return dateToDateString(new Date(Date.UTC(now.getFullYear(), now.getMonth(), 0)));
  });
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState('');

  // Internally one continuous counter; the user types what the machine shows.
  // After a takeover (statsFrom) the first ingave counts wagens from the counter
  // value on that day, not from the previous owner's last ingave.
  const entryDay = lastEntry?.weekStart?.slice(0, 10) ?? '0000-00-00';
  const fromTakeover = !!statsFrom && entryDay < statsFrom;
  const previousTellerstand = fromTakeover ? counterOffset(counterResets, statsFrom) : (lastEntry?.tellerstand ?? startCarCount);
  const lastDay = fromTakeover ? statsFrom : entryDay;
  const previousMachine = toMachineReading(counterResets, lastDay, previousTellerstand);
  const resetsSinceLast = resetsBetween(counterResets, lastDay, pickedDate);
  const newTellerstandNum = newTellerstand.trim() === '' ? null : parseFloat(newTellerstand);
  const newContinuous = newTellerstandNum !== null ? newTellerstandNum + counterOffset(counterResets, pickedDate) : null;
  const programCountSum = programs.reduce((sum, p) => sum + (parseFloat(programCounts[p.id] ?? '') || 0), 0);
  const expectedDiff = newContinuous !== null ? newContinuous - previousTellerstand : null;
  const tellerstandMismatch = expectedDiff !== null && programCountSum !== expectedDiff;

  const previousWaterTellerstand = lastEntry?.waterTellerstand ?? startWaterCount;
  const newWaterTellerstandNum = newWaterTellerstand.trim() === '' ? null : parseFloat(newWaterTellerstand);
  const waterUsage = newWaterTellerstandNum !== null ? newWaterTellerstandNum - previousWaterTellerstand : 0;

  // ── Prefill from koppelingen (MyCarwash counters, Shayp water) ──
  // Sums the stored days of this ingave's period. Only fields that are empty, or
  // still hold the previous prefill, are (re)filled — a typed value is never overwritten.
  type PrefillInfo = { days: number; totalDays: number; missingDays: string[]; includesToday: boolean; error: string; source: string };
  const [prefill, setPrefill] = useState<{
    mycarwash?: PrefillInfo & { programCounts: Record<string, number>; unmapped: { number: number; name: string; count: number }[] };
    shayp?: PrefillInfo & { liters: number };
  } | null>(null);
  // Water: with a complete Shayp period the reading is filled in and locked
  // ("automatisch"); the owner can still choose to type it himself.
  const [waterManual, setWaterManual] = useState(false);
  // Tunnel counter: with a complete MyCarwash period it is the previous reading plus
  // the washes MyCarwash counted, locked the same way
  const [tellerManual, setTellerManual] = useState(false);
  useEffect(() => { setWaterManual(false); setTellerManual(false); }, [pickedDate]);
  const autoValues = useRef<Record<string, string>>({});
  useEffect(() => {
    if (!siteId || !lastEntry?.weekStart || lastDay >= pickedDate) { setPrefill(null); return; }
    let cancelled = false;
    fetch(`/api/integrations/prefill?siteId=${siteId}&from=${lastDay}&to=${pickedDate}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        setPrefill(data);
        const keep = (key: string, current: string) => current.trim() === '' || current === autoValues.current[key];
        const mc = data.mycarwash as PrefillInfo & { programCounts: Record<string, number> } | undefined;
        if (mc && !isSelfcarwash) {
          setProgramCounts((prev) => {
            const next = { ...prev };
            for (const p of programs) {
              const v = mc.programCounts[p.id];
              if (v === undefined || !keep(`p.${p.id}`, prev[p.id] ?? '')) continue;
              next[p.id] = String(v);
              autoValues.current[`p.${p.id}`] = String(v);
            }
            return next;
          });
        }
        const sh = data.shayp as PrefillInfo & { liters: number } | undefined;
        if (sh && sh.days > 0) {
          const v = String(Math.round((previousWaterTellerstand + sh.liters / 1000) * 10) / 10);
          const complete = sh.days === sh.totalDays && sh.missingDays.length === 0 && !sh.error;
          setNewWaterTellerstand((prev) => {
            // A complete period is locked to the meter's figure; otherwise only an empty
            // (or earlier auto-filled) field is filled
            if (!complete && !keep('water', prev)) return prev;
            autoValues.current.water = v;
            return v;
          });
        }
        // Tunnel counter = previous reading + washes MyCarwash counted in the period
        if (mc && !isSelfcarwash && mc.days > 0) {
          const washes = Object.values(mc.programCounts).reduce((sum, n) => sum + n, 0);
          const v = String(previousTellerstand + washes - counterOffset(counterResets, pickedDate));
          const complete = mc.days === mc.totalDays && mc.missingDays.length === 0 && !mc.error;
          setNewTellerstand((prev) => {
            if (!complete && !keep('teller', prev)) return prev;
            autoValues.current.teller = v;
            return v;
          });
        }
      })
      .catch(() => {});
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [siteId, lastDay, pickedDate]);

  const shaypComplete = !!prefill?.shayp && prefill.shayp.days > 0 && prefill.shayp.days === prefill.shayp.totalDays
    && prefill.shayp.missingDays.length === 0 && !prefill.shayp.error;
  const waterLocked = shaypComplete && !waterManual;
  const mycarwashComplete = !!prefill?.mycarwash && prefill.mycarwash.days > 0 && prefill.mycarwash.days === prefill.mycarwash.totalDays
    && prefill.mycarwash.missingDays.length === 0 && !prefill.mycarwash.error;
  const tellerLocked = mycarwashComplete && !tellerManual && !isSelfcarwash;

  const prefillNote = (info: PrefillInfo | undefined, label: string) => {
    if (!info) return null;
    const missing = info.missingDays.length;
    return (
      <p className={missing > 0 || info.error ? styles.tellerstandError : styles.tellerstandOk}>
        {t('autoIngevuld', { bron: label, dagen: info.days, totaal: info.totalDays })}
        {missing > 0 && ` — ${t('autoOntbreekt', { count: missing })}`}
        {info.error && ` — ${info.error}`}
      </p>
    );
  };

  const maintenanceWarnings = washesTasks
    .map((t) => {
      const effectiveTellerstand = newContinuous ?? previousTellerstand;
      const due = t.washesAtLastDone + t.triggerValue;
      const remaining = due - effectiveTellerstand;
      const threshold = Math.max(500, Math.round(t.triggerValue * 0.1));
      if (effectiveTellerstand >= due) return { task: t, type: 'overdue' as const, remaining: 0 };
      if (effectiveTellerstand >= due - threshold) return { task: t, type: 'approaching' as const, remaining };
      return null;
    })
    .filter((w): w is NonNullable<typeof w> => w !== null);

  const setProgramCount = useCallback((id: string, v: string) => {
    setProgramCounts((prev) => ({ ...prev, [id]: v }));
  }, []);

  const setStockCount = useCallback((key: string, v: string) => {
    setStockCounts((prev) => ({ ...prev, [key]: v }));
  }, []);

  // Delta lookup map from last entry
  const lastCountMap = Object.fromEntries(
    (lastEntry?.programCounts ?? []).map((pc) => [pc.programId, pc.count]),
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitError('');

    if (!isSelfcarwash && newTellerstandNum === null) {
      setSubmitError(t('vulTellerstandIn'));
      return;
    }
    if (!isSelfcarwash && tellerstandMismatch) {
      setSubmitError(
        t('mismatchError', { sum: programCountSum.toLocaleString(loc), diff: (expectedDiff ?? 0).toLocaleString(loc) }),
      );
      return;
    }

    // A water reading with a digit too many / without its comma gives an absurd use
    const waterWarn = newWaterTellerstandNum !== null ? waterUsageWarning(waterUsage, lastEntry?.waterLiters) : null;
    if (waterWarn && !window.confirm(t(waterWarn === 'negatief' ? 'waterNegatiefBevestig' : 'waterHoogBevestig', {
      verbruik: waterUsage.toLocaleString(loc, { maximumFractionDigits: 1 }),
      vorige: (lastEntry?.waterLiters ?? 0).toLocaleString(loc, { maximumFractionDigits: 1 }),
      stand: previousWaterTellerstand.toLocaleString(loc, { maximumFractionDigits: 1 }),
    }))) {
      return;
    }

    setSaving(true);

    const monday = dateStringToDay(pickedDate);

    const body = {
      site_id: siteId,
      week_start: monday.toISOString(),
      tellerstand: isSelfcarwash ? previousTellerstand : newContinuous,
      water_liters: waterUsage,
      water_tellerstand: newWaterTellerstandNum ?? previousWaterTellerstand,
      revenue: revenue.trim() === '' ? null : parseFloat(revenue),
      program_counts: isSelfcarwash ? [] : programs.map((p) => ({
        program_id: p.id,
        name: p.name,
        count: parseFloat(programCounts[p.id]) || 0,
      })),
    };

    try {
      const res = await fetch('/api/weekly-entry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        setSubmitError(t('opslaanMislukt'));
        return;
      }

      // Each filled-in product count is a physical stock reading — post it
      // to the same endpoint Instellingen uses, so consumption is derived
      // automatically instead of typed in directly.
      // The count belongs to the ingave's date (end of that day), not to the moment
      // it was typed in — so periods run from ingave to ingave.
      const countAt = countInstantForDay(pickedDate).toISOString();
      const readings = uniqueChemicals
        .filter((c) => (stockCounts[c.id] ?? '').trim() !== '')
        .map((c) =>
          fetch('/api/stock/reading', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ chemicalId: c.id, quantity: parseFloat(stockCounts[c.id].replace(',', '.')) || 0, recordedAt: countAt, countedNow: true }),
          }),
        );
      if (readings.length > 0) await Promise.allSettled(readings);

      const withGas = isSelfcarwash && gasAmount.trim() !== '';
      if (electricityAmount.trim() !== '' || withGas) {
        await fetch('/api/energy-bills', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            siteId,
            year: monday.getUTCFullYear(),
            month: monday.getUTCMonth() + 1,
            ...(electricityAmount.trim() !== '' ? { amount_euro: parseFloat(electricityAmount) || 0 } : {}),
            ...(withGas ? { gas_euro: parseFloat(gasAmount) || 0 } : {}),
          }),
        });
      }

      router.push('/');
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  const today = dateToDateString(new Date());

  return (
    <form className={styles.form} onSubmit={handleSubmit} noValidate>

      {/* ── Week selector ────────────────────────────────────── */}
      <div className={styles.weekPickerRow}>
        <label className={styles.weekPickerLabel} htmlFor="weekPicker">{t('kiesDatum')}</label>
        <input
          id="weekPicker"
          className={styles.weekInput}
          type="date"
          value={pickedDate}
          max={today}
          onChange={(e) => setPickedDate(e.target.value)}
        />
        <span className={styles.weekPickerHint}>
          {t('ingaveVan', { date: fmtDayMonth(dateStringToDay(pickedDate)) })}
        </span>
      </div>

      {/* ── Section 0: Tellerstand (manueel ingegeven) ──────── */}
      {!isSelfcarwash && (<>
      <section className={styles.section}>
        <SectionTitle>{t('tellerstand')}</SectionTitle>
        <div className={styles.tellerstandDisplay}>
          <span className={styles.lastValue}>{t('vorigeTotaal', { value: previousMachine.toLocaleString(loc) })}</span>
          {resetsSinceLast.map((r) => (
            <span key={r.date} className={styles.lastValue}>
              {t('resetHint', { date: r.date.split('-').reverse().join('/'), end: r.end_value.toLocaleString(loc), previous: previousMachine.toLocaleString(loc) })}
            </span>
          ))}
        </div>
        {tellerLocked ? (
          <div className={styles.autoValue}>
            <span className={styles.fieldLabel}>{t('nieuweTellerstand')}</span>
            <span className={styles.autoValueNumber}>{Number(newTellerstand || 0).toLocaleString(loc)}</span>
            <span className={styles.autoValueHint}>
              {t('tellerAutomatisch')}{' '}
              <button type="button" className={styles.linkBtn} onClick={() => setTellerManual(true)}>{t('zelfAanpassen')}</button>
            </span>
          </div>
        ) : (
          <div className={styles.fieldsRow}>
            <EntryField
              label={t('nieuweTellerstand')}
              value={newTellerstand}
              onChange={setNewTellerstand}
              delta={null}
            />
          </div>
        )}
        {maintenanceWarnings.length > 0 && (
          <div className={styles.maintenanceWarnings}>
            {maintenanceWarnings.map(({ task, type, remaining }) => (
              <div key={task.id} className={type === 'overdue' ? styles.warnOverdue : styles.warnApproaching}>
                <strong>{contentTranslations[`task.${task.description}`] || task.description}</strong>
                {type === 'overdue'
                  ? ` — ${t('onderhoudVervallen')}`
                  : ` — ${t('onderhoudNog', { count: remaining.toLocaleString(loc) })}`}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* ── Section 1: Tellerstand per programma ─────────── */}
      <section className={styles.section}>
        <SectionTitle>{t('wassingenPerProgramma')}</SectionTitle>
        <div className={styles.fieldsRow}>
          {programs.length > 0 ? programs.map((p) => (
            <EntryField
              key={p.id}
              label={tProgram(p.name)}
              value={programCounts[p.id] ?? ''}
              onChange={(v) => setProgramCount(p.id, v)}
              delta={getDelta(programCounts[p.id] ?? '', lastCountMap[p.id])}
              lastValue={lastCountMap[p.id] ?? null}
            />
          )) : (
            <p className={styles.emptyHint}>{t('geenProgrammas')}</p>
          )}
        </div>
        {prefillNote(prefill?.mycarwash, 'MyCarwash')}
        {(prefill?.mycarwash?.unmapped.length ?? 0) > 0 && (
          <p className={styles.tellerstandError}>
            {t('autoNietGekoppeld', { lijst: prefill!.mycarwash!.unmapped.map((u) => `#${u.number} ${u.name} (${u.count})`).join(', ') })}
          </p>
        )}
        {newTellerstandNum !== null && (
          <p className={tellerstandMismatch ? styles.tellerstandError : styles.tellerstandOk}>
            {t('somPerProgramma', { sum: programCountSum.toLocaleString(loc), diff: (expectedDiff ?? 0).toLocaleString(loc) })}
            {tellerstandMismatch ? ` — ${t('komtNietOvereen')}` : ' ✓'}
          </p>
        )}
      </section>
      </>)}

      {/* ── Section 1b: Elektriciteitsfactuur ───────────────── */}
      <section className={styles.section}>
        <SectionTitle>{t('elektriciteitsfactuur')}</SectionTitle>
        <div className={styles.fieldsRow}>
          <EntryField
            label={t('bedrag')}
            value={electricityAmount}
            onChange={setElectricityAmount}
            delta={null}
          />
        </div>
      </section>

      {/* ── Section 1c: Aardgas (selfcarwash: warm water) ───── */}
      {isSelfcarwash && (
        <section className={styles.section}>
          <SectionTitle>{t('gasfactuur')}</SectionTitle>
          <div className={styles.fieldsRow}>
            <EntryField label={t('bedrag')} value={gasAmount} onChange={setGasAmount} delta={null} />
          </div>
        </section>
      )}

      {/* ── Section 1d: Omzet ──────────────────────────────── */}
      <section className={styles.section}>
        <SectionTitle>{t('omzet')}</SectionTitle>
        <div className={styles.fieldsRow}>
          <EntryField
            label={t('omzetBedrag')}
            value={revenue}
            onChange={setRevenue}
            delta={null}
          />
        </div>
      </section>

      {/* ── Section 1c: Tellerstand water ────────────────────── */}
      <section className={styles.section}>
        <SectionTitle>{t('tellerstandWater')}</SectionTitle>
        <div className={styles.tellerstandDisplay}>
          <span className={styles.lastValue}>{t('vorigeWater', { value: previousWaterTellerstand.toLocaleString(loc) })}</span>
        </div>
        {waterLocked ? (
          <div className={styles.autoValue}>
            <span className={styles.fieldLabel}>{t('nieuweWater')}</span>
            <span className={styles.autoValueNumber}>{Number(newWaterTellerstand || 0).toLocaleString(loc, { maximumFractionDigits: 1 })} m³</span>
            <span className={styles.autoValueHint}>
              {t('waterAutomatisch')}{' '}
              <button type="button" className={styles.linkBtn} onClick={() => setWaterManual(true)}>{t('zelfAanpassen')}</button>
            </span>
          </div>
        ) : (
          <div className={styles.fieldsRow}>
            <EntryField
              label={t('nieuweWater')}
              value={newWaterTellerstand}
              onChange={setNewWaterTellerstand}
              delta={null}
            />
          </div>
        )}
        {newWaterTellerstandNum !== null && (
          <p className={styles.tellerstandOk}>{t('verbruikPeriode', { value: waterUsage.toLocaleString(loc) })}</p>
        )}
        {prefillNote(prefill?.shayp, 'Shayp')}
      </section>

      {/* ── Section 3: Voorraad per product ─────────────────── */}
      {uniqueChemicals.length > 0 && (
        <section className={styles.section}>
          <SectionTitle>{t('voorraadPerProduct')}</SectionTitle>
          <p className={styles.sectionHint}>{t('voorraadHint')}</p>
          <div className={styles.fieldsRow}>
            {uniqueChemicals.map((c) => (
              <EntryField
                key={c.id}
                label={t('nieuweVoorraad', { product: tProduct(c.name), unit: c.unit })}
                value={stockCounts[c.id] ?? ''}
                onChange={(v) => setStockCount(c.id, v)}
                delta={getDelta(stockCounts[c.id] ?? '', c.current_stock ?? null)}
                lastValue={c.current_stock ?? null}
              />
            ))}
          </div>
        </section>
      )}

      {/* ── Footer ───────────────────────────────────────────── */}
      {submitError && <p className={styles.tellerstandError}>{submitError}</p>}
      <div className={styles.footer}>
        <Link href={`/historiek${siteId ? `?site=${siteId}` : ''}`} className={styles.historyLink}>
          {t('historiekBekijken')}
        </Link>
        <button type="submit" className={styles.saveBtn} disabled={saving}>
          {saving ? t('opslaanBezig') : tCommon('opslaan')}
        </button>
      </div>
    </form>
  );
}
