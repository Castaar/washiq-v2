'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { BottomSheet } from '@/components/ui/BottomSheet/BottomSheet';
import { TimeSelect } from '@/components/ui/TimeSelect/TimeSelect';
import { PhotoUpload } from '@/components/ui/PhotoUpload/PhotoUpload';
import type { VisitStatus } from '@/lib/models';
import type { SupplierOption } from '@/lib/suppliers';
import type { VisitItem } from '@/lib/visits';
import form from '@/components/planning/AgendaSheet/AgendaSheet.module.scss';
import styles from './BezoekenPanel.module.scss';

const OTHER = '__other__';
const STATUSES: VisitStatus[] = ['opgelost', 'op_te_volgen', 'niet_ok'];
const PAGE = 30;

interface Times { arrivalDate: string; arrival: string; departureDate: string; departure: string }

const brussels = (iso: string | Date, options: Intl.DateTimeFormatOptions, locale = 'en-CA') =>
  new Date(iso).toLocaleString(locale, { timeZone: 'Europe/Brussels', ...options });
const dayOf = (iso: string | Date) => brussels(iso, { year: 'numeric', month: '2-digit', day: '2-digit' });
const timeOf = (iso: string | Date) => brussels(iso, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }, 'nl-BE');

interface BezoekenPanelProps {
  siteId: string;
  initial: VisitItem[];
  suppliers: SupplierOption[];
  canManage: boolean;
  openId?: string; // from a notification
}

// External companies on site: arrive, leave with a status, note and photos, and the
// searchable list of every visit
export function BezoekenPanel({ siteId, initial, suppliers, canManage, openId }: BezoekenPanelProps) {
  const t = useTranslations('bezoeken');
  const tCommon = useTranslations('common');
  const loc = useLocale() === 'fr' ? 'fr-BE' : 'nl-BE';
  const [visits, setVisits] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const today = dayOf(new Date());

  // Arrival form
  const [supplierId, setSupplierId] = useState('');
  const [company, setCompany] = useState('');
  const [person, setPerson] = useState('');
  const [note, setNote] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [times, setTimes] = useState<Times | null>(null); // manager: another time than now

  // Visit in the sheet
  const linked = initial.find((v) => v.id === openId);
  const [editing, setEditing] = useState<{ visit: VisitItem; status: VisitStatus | ''; note: string; photos: string[]; times: Times } | null>(linked ? draft(linked) : null);
  const [sheetError, setSheetError] = useState('');

  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<VisitStatus | ''>('');
  const [limit, setLimit] = useState(PAGE);

  function draft(visit: VisitItem) {
    const arrivalDate = visit.arrivedAt ? dayOf(visit.arrivedAt) : '';
    return {
      visit, status: visit.status, note: visit.note, photos: visit.photos,
      times: {
        arrivalDate,
        arrival: visit.arrivedAt ? timeOf(visit.arrivedAt) : '',
        departureDate: visit.departedAt ? dayOf(visit.departedAt) : arrivalDate,
        departure: visit.departedAt ? timeOf(visit.departedAt) : '',
      },
    };
  }

  function open(visit: VisitItem) {
    setSheetError('');
    setEditing(draft(visit));
  }

  async function send(url: string, method: string, body?: unknown): Promise<{ data: unknown; error: string }> {
    setBusy(true);
    try {
      const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
      const data = await res.json().catch(() => null);
      if (res.ok) return { data, error: '' };
      const code = (data as { code?: string } | null)?.code;
      return { data: null, error: code && ['uur', 'toekomst', 'volgorde', 'naam'].includes(code) ? t(`fout.${code}`) : t('fout.algemeen') };
    } catch {
      return { data: null, error: t('fout.algemeen') };
    } finally {
      setBusy(false);
    }
  }

  const byTime = (a: VisitItem, b: VisitItem) => (b.arrivedAt ?? b.departedAt ?? '').localeCompare(a.arrivedAt ?? a.departedAt ?? '');

  async function arrive(e: React.FormEvent) {
    e.preventDefault();
    const res = await send('/api/visits', 'POST', {
      siteId, supplierId: supplierId === OTHER ? '' : supplierId, company: supplierId === OTHER ? company : '', person, note, photos, ...(times ?? {}),
    });
    setError(res.error);
    if (res.error) return;
    setVisits((prev) => [res.data as VisitItem, ...prev].sort(byTime));
    setSupplierId(''); setCompany(''); setPerson(''); setNote(''); setPhotos([]); setTimes(null);
  }

  async function save(depart: boolean) {
    if (!editing) return;
    const { visit } = editing;
    const before = draft(visit).times;
    const timesChanged = canManage && !depart && !!visit.arrivedAt && JSON.stringify(before) !== JSON.stringify(editing.times);
    const res = await send(`/api/visits/${visit.id}`, 'PATCH', {
      status: editing.status, note: editing.note, photos: editing.photos,
      ...(timesChanged ? editing.times : {}), ...(depart ? { depart: true } : {}),
    });
    setSheetError(res.error);
    if (res.error) return;
    setVisits((prev) => prev.map((v) => (v.id === visit.id ? (res.data as VisitItem) : v)).sort(byTime));
    setEditing(null);
  }

  async function remove() {
    if (!editing || !window.confirm(t('verwijderVraag', { name: editing.visit.company }))) return;
    const res = await send(`/api/visits/${editing.visit.id}`, 'DELETE');
    setSheetError(res.error === t('fout.algemeen') ? t('verwijderenMislukt') : res.error);
    if (res.error) return;
    setVisits((prev) => prev.filter((v) => v.id !== editing.visit.id));
    setEditing(null);
  }

  const present = visits.filter((v) => v.arrivedAt && !v.departedAt && dayOf(v.arrivedAt) === today);
  const q = query.trim().toLowerCase();
  const found = visits.filter((v) => !present.includes(v)
    && (!status || v.status === status)
    && (!q || [v.company, v.person, v.note, v.registeredByName].some((x) => x.toLowerCase().includes(q))));
  const countOf = (s: VisitStatus) => visits.filter((v) => v.status === s).length;

  const fmtDay = (iso: string) => brussels(iso, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }, loc);
  const when = (v: VisitItem) => {
    const start = v.arrivedAt ? timeOf(v.arrivedAt) : '?';
    if (!v.departedAt) return `${fmtDay(v.arrivedAt!)} · ${t('sinds', { uur: start })}`;
    const otherDay = v.arrivedAt && dayOf(v.arrivedAt) !== dayOf(v.departedAt) ? `${fmtDay(v.departedAt)} ` : '';
    return `${fmtDay(v.arrivedAt ?? v.departedAt)} · ${start} – ${otherDay}${timeOf(v.departedAt)}`;
  };

  const timeFields = (value: Times, onChange: (next: Times) => void) => (
    <div className={styles.times}>
      <label className={form.field}><span>{t('aankomst')}</span><input type="date" max={today} value={value.arrivalDate} onChange={(e) => onChange({ ...value, arrivalDate: e.target.value, departureDate: value.departureDate === value.arrivalDate ? e.target.value : value.departureDate })} required /></label>
      <TimeSelect label={t('uurAankomst')} value={value.arrival} onChange={(arrival) => onChange({ ...value, arrival })} />
      <label className={form.field}><span>{t('vertrek')}</span><input type="date" min={value.arrivalDate} max={today} value={value.departureDate} onChange={(e) => onChange({ ...value, departureDate: e.target.value })} /></label>
      <TimeSelect label={t('uurVertrek')} value={value.departure} empty={t('nogAanwezig')} onChange={(departure) => onChange({ ...value, departure })} />
    </div>
  );

  const card = (v: VisitItem) => (
    <li key={v.id}>
      <button type="button" className={styles.visit} onClick={() => open(v)}>
        <span className={styles.visitHead}>
          <strong>{v.company}</strong>
          {v.status && <span className={[styles.badge, styles[v.status]].join(' ')}>{t(`status.${v.status}`)}</span>}
        </span>
        <span className={styles.meta}>{when(v)}{v.person && ` · ${v.person}`}</span>
        {!v.departedAt && !present.includes(v) && <span className={styles.warn}>{t('vertrekOntbreekt')}</span>}
        {v.note && <span className={styles.note}>{v.note}</span>}
        {v.photos.length > 0 && (
          <span className={styles.thumbs}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {v.photos.map((src) => <img key={src} src={src} alt={tCommon('foto')} loading="lazy" />)}
          </span>
        )}
      </button>
      {present.includes(v) && <button type="button" className={styles.leave} onClick={() => open(v)}>{t('vertrekt')}</button>}
    </li>
  );

  const ready = supplierId === OTHER ? company.trim() : supplierId;

  return (
    <div className={styles.wrap}>
      <div>
        <h1 className={styles.title}>{t('titel')}</h1>
        <p className={styles.muted}>{t('uitleg')}</p>
      </div>

      {present.length > 0 && (
        <section className={styles.card}>
          <h2 className={styles.subtitle}>{t('nuAanwezig')}</h2>
          <ul className={styles.list}>{present.map(card)}</ul>
        </section>
      )}

      <section className={styles.card}>
        <h2 className={styles.subtitle}>{t('aanmelden')}</h2>
        <form className={form.form} onSubmit={arrive}>
          <label className={form.field}>
            <span>{t('firma')}</span>
            <select className={styles.select} value={supplierId} onChange={(e) => setSupplierId(e.target.value)} required>
              <option value="">{t('kiesFirma')}</option>
              {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              <option value={OTHER}>{t('diversen')}</option>
            </select>
          </label>
          {supplierId === OTHER && (
            <label className={form.field}><span>{t('naamFirma')}</span><input value={company} onChange={(e) => setCompany(e.target.value)} maxLength={120} required /></label>
          )}
          <label className={form.field}><span>{t('persoon')}</span><input value={person} onChange={(e) => setPerson(e.target.value)} maxLength={80} /></label>
          <label className={form.field}><span>{t('reden')}</span><textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} placeholder={t('redenVb')} /></label>
          <PhotoUpload photos={photos} onChange={setPhotos} />
          {canManage && (times
            ? timeFields(times, setTimes)
            : <button type="button" className={styles.link} onClick={() => setTimes({ arrivalDate: today, arrival: timeOf(new Date()), departureDate: today, departure: '' })}>{t('anderUur')}</button>)}
          {times && <button type="button" className={styles.link} onClick={() => setTimes(null)}>{t('tochNu')}</button>}
          {error && <p className={form.error} role="alert">{error}</p>}
          <button type="submit" className={form.save} disabled={busy || !ready}>{busy ? tCommon('bezig') : times ? tCommon('opslaan') : t('komtAan')}</button>
        </form>
      </section>

      <section className={styles.card}>
        <h2 className={styles.subtitle}>{t('historiek')}</h2>
        <input type="search" className={styles.select} value={query} onChange={(e) => { setQuery(e.target.value); setLimit(PAGE); }} placeholder={t('zoeken')} aria-label={t('zoeken')} />
        <div className={styles.chips} role="group" aria-label={t('statusLabel')}>
          {(['', ...STATUSES] as const).map((s) => (
            <button key={s} type="button" aria-pressed={status === s} className={[styles.chip, status === s ? styles.chipActive : ''].join(' ')} onClick={() => { setStatus(s); setLimit(PAGE); }}>
              {s ? `${t(`status.${s}`)} (${countOf(s)})` : t('alles')}
            </button>
          ))}
        </div>
        {found.length === 0
          ? <p className={styles.muted}>{q || status ? t('nietsGevonden') : t('leeg')}</p>
          : <ul className={styles.list}>{found.slice(0, limit).map(card)}</ul>}
        {found.length > limit && <button type="button" className={styles.link} onClick={() => setLimit(limit + PAGE)}>{t('toonMeer', { count: found.length - limit })}</button>}
      </section>

      {editing && (
        <BottomSheet open onClose={() => setEditing(null)} title={editing.visit.company}>
          <form className={form.form} onSubmit={(e) => { e.preventDefault(); save(false); }}>
            <p className={styles.muted}>{when(editing.visit)}{editing.visit.registeredByName && ` · ${t('door', { name: editing.visit.registeredByName })}`}</p>
            <div className={styles.chips} role="group" aria-label={t('statusLabel')}>
              {STATUSES.map((s) => (
                <button key={s} type="button" aria-pressed={editing.status === s} className={[styles.chip, editing.status === s ? styles[s] : ''].join(' ')} onClick={() => setEditing({ ...editing, status: editing.status === s ? '' : s })}>
                  {t(`status.${s}`)}
                </button>
              ))}
            </div>
            <label className={form.field}><span>{t('watGedaan')}</span><textarea rows={3} value={editing.note} onChange={(e) => setEditing({ ...editing, note: e.target.value })} maxLength={1000} /></label>
            {editing.photos.length > 0 && (
              <div className={styles.photoLinks}>
                {editing.photos.filter((p) => p.startsWith('/')).map((src, i) => <a key={src} href={src} target="_blank" rel="noopener">{t('fotoOpenen', { nr: i + 1 })}</a>)}
              </div>
            )}
            <PhotoUpload photos={editing.photos} onChange={(next) => setEditing({ ...editing, photos: next })} />
            {canManage && editing.visit.arrivedAt && timeFields(editing.times, (next) => setEditing({ ...editing, times: next }))}
            {sheetError && <p className={form.error} role="alert">{sheetError}</p>}
            <div className={form.actions}>
              {canManage && <button type="button" className={form.delete} onClick={remove} disabled={busy}>{tCommon('verwijderen')}</button>}
              {!editing.visit.departedAt && editing.visit.arrivedAt && <button type="button" className={form.kind} onClick={() => save(false)} disabled={busy}>{tCommon('opslaan')}</button>}
              {!editing.visit.departedAt && editing.visit.arrivedAt
                ? <button type="button" className={form.save} onClick={() => save(true)} disabled={busy}>{t('vertrektNu')}</button>
                : <button type="submit" className={form.save} disabled={busy}>{tCommon('opslaan')}</button>}
            </div>
          </form>
        </BottomSheet>
      )}
    </div>
  );
}
