'use client';

import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import type { PlanningOverview as Overview, OverviewRow } from '@/lib/planning-overview';
import styles from './PlanningOverview.module.scss';

function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function monthRange(ym: string): { from: string; to: string } {
  const [y, m] = ym.split('-').map(Number);
  const from = `${ym}-01`;
  const to = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  return { from, to };
}

function shiftMonth(ym: string, n: number): string {
  const [y, m] = ym.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
}

// Planned vs worked hours per employee, per carwash and in total, for one week or
// month over all carwashes — plus what is still to plan against the monthly contract.
export function PlanningOverview({ weekStart }: { weekStart: string }) {
  const t = useTranslations('planningOverzicht');
  const locale = useLocale();
  const loc = locale === 'fr' ? 'fr-BE' : 'nl-BE';
  const [mode, setMode] = useState<'month' | 'week'>('month');
  const [month, setMonth] = useState(() => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Brussels' }).format(new Date()).slice(0, 7));
  const [data, setData] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(false);

  const range = mode === 'month' ? monthRange(month) : { from: weekStart, to: addDays(weekStart, 6) };

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetch(`/api/planning/overview?from=${range.from}&to=${range.to}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (!cancelled) setData(d); })
      .catch(() => {})
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [range.from, range.to]);

  const h = (n: number) => `${n.toLocaleString(loc, { maximumFractionDigits: 2 })} u`;
  const fmtDay = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString(loc, { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const title = mode === 'month'
    ? new Date(`${month}-15T12:00:00Z`).toLocaleDateString(loc, { month: 'long', year: 'numeric', timeZone: 'UTC' })
    : `${fmtDay(range.from)} – ${fmtDay(range.to)}`;

  const sites = data?.sites ?? [];
  const rows = (data?.rows ?? []).filter((r) => r.plannedTotal > 0 || r.workedTotal > 0 || r.contractHours);
  const siteName = (id: string) => sites.find((s) => s.id === id)?.name.replace(/^Dodane\s+/i, '') ?? '?';
  const perSite = (rec: Record<string, number>) => Object.entries(rec).filter(([, v]) => v > 0)
    .sort((a, b) => siteName(a[0]).localeCompare(siteName(b[0])))
    .map(([id, v]) => `${siteName(id)} ${h(v)}`).join(' · ');
  const toPlan = (r: OverviewRow) => (mode === 'month' && r.contractHours ? Math.round((r.contractHours - r.plannedTotal) * 100) / 100 : null);

  const totalPlanned = rows.reduce((s, r) => s + r.plannedTotal, 0);
  const totalWorked = rows.reduce((s, r) => s + r.workedTotal, 0);
  const siteTotals = sites.map((s) => ({
    ...s,
    planned: rows.reduce((sum, r) => sum + (r.planned[s.id] ?? 0), 0),
    worked: rows.reduce((sum, r) => sum + (r.worked[s.id] ?? 0), 0),
  })).filter((s) => s.planned > 0 || s.worked > 0);

  return (
    <section className={styles.card}>
      <div className={styles.header}>
        <div className={styles.titleRow}>
          {mode === 'month' && <button type="button" className={styles.navBtn} onClick={() => setMonth(shiftMonth(month, -1))} aria-label={t('vorige')}>‹</button>}
          <h3 className={styles.title}>{t('titel', { periode: title })}</h3>
          {mode === 'month' && <button type="button" className={styles.navBtn} onClick={() => setMonth(shiftMonth(month, 1))} aria-label={t('volgende')}>›</button>}
        </div>
        <div className={styles.toggle}>
          <button type="button" className={[styles.toggleBtn, mode === 'week' ? styles.toggleActive : ''].join(' ')} onClick={() => setMode('week')}>{t('week')}</button>
          <button type="button" className={[styles.toggleBtn, mode === 'month' ? styles.toggleActive : ''].join(' ')} onClick={() => setMode('month')}>{t('maand')}</button>
        </div>
      </div>
      <p className={styles.sub}>{mode === 'week' ? t('uitlegWeek') : t('uitlegMaand')}</p>

      {loading && !data ? (
        <p className={styles.muted}>{t('laden')}</p>
      ) : rows.length === 0 ? (
        <p className={styles.muted}>{t('leeg')}</p>
      ) : (
        <div className={[styles.table, loading ? styles.loading : ''].join(' ')}>
          <div className={[styles.row, styles.headRow].join(' ')}>
            <span>{t('medewerker')}</span>
            <span>{t('gepland')}</span>
            <span>{t('gewerkt')}</span>
            <span>{mode === 'month' ? t('contract') : ''}</span>
            <span>{mode === 'month' ? t('nogInTePlannen') : ''}</span>
            <span>{t('weekends')}</span>
          </div>
          {rows.map((r) => {
            const rest = toPlan(r);
            return (
              <div key={r.userId} className={styles.row}>
                <span className={styles.name}>{r.name}</span>
                <span className={styles.cell} data-label={t('gepland')}>
                  <strong>{r.plannedTotal > 0 ? h(r.plannedTotal) : '—'}</strong>
                  {r.plannedTotal > 0 && <small>{t('dagen', { count: r.plannedDays })}{Object.keys(r.planned).length > 1 || sites.length > 1 ? ` · ${perSite(r.planned)}` : ''}</small>}
                </span>
                <span className={styles.cell} data-label={t('gewerkt')}>
                  <strong>{r.workedTotal > 0 ? h(r.workedTotal) : '—'}</strong>
                  {r.workedTotal > 0 && sites.length > 1 && <small>{perSite(r.worked)}</small>}
                </span>
                <span className={styles.cell} data-label={mode === 'month' ? t('contract') : ''}>
                  {mode === 'month' && (r.contractHours ? h(r.contractHours) : <small>{t('geenContract')}</small>)}
                </span>
                <span className={styles.cell} data-label={mode === 'month' ? t('nogInTePlannen') : ''}>
                  {rest !== null && (
                    <strong className={rest < 0 ? styles.over : rest === 0 ? styles.done : styles.todo}>
                      {rest < 0 ? t('teVeel', { uren: h(-rest) }) : rest === 0 ? t('volledig') : h(rest)}
                    </strong>
                  )}
                </span>
                <span className={styles.cell} data-label={t('weekends')}>
                  <span className={r.weekendDays >= 4 ? styles.weekendWarn : undefined}>{r.weekendDays}{r.weekendDays >= 4 && ' ⚠'}</span>
                </span>
              </div>
            );
          })}
          <div className={[styles.row, styles.totalRow].join(' ')}>
            <span className={styles.name}>{t('totaal')}</span>
            <span className={styles.cell} data-label={t('gepland')}>
              <strong>{h(totalPlanned)}</strong>
              {siteTotals.length > 1 && <small>{siteTotals.filter((s) => s.planned > 0).map((s) => `${s.name.replace(/^Dodane\s+/i, '')} ${h(s.planned)}`).join(' · ')}</small>}
            </span>
            <span className={styles.cell} data-label={t('gewerkt')}>
              <strong>{h(totalWorked)}</strong>
              {siteTotals.length > 1 && <small>{siteTotals.filter((s) => s.worked > 0).map((s) => `${s.name.replace(/^Dodane\s+/i, '')} ${h(s.worked)}`).join(' · ')}</small>}
            </span>
            <span /><span /><span />
          </div>
        </div>
      )}
    </section>
  );
}
