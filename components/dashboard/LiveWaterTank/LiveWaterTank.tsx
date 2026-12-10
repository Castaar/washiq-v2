'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import type { LiveUsage } from '@/lib/live-usage';
import styles from './LiveWaterTank.module.scss';

const REFRESH_MS = 15 * 60 * 1000;

// Glosiv Water Control (GWC), a drawn water tank: the water level shows the liters per
// wasbeurt of the viewed day against the 30-day average (dashed line). With too few
// wasbeurten to divide by, it shows the water of the whole day instead. Today's tank
// refreshes every 15 minutes, and when the page comes back into view.
export function LiveWaterTank({ siteId, initial }: { siteId: string; initial: LiveUsage }) {
  const t = useTranslations('liveWater');
  const loc = useLocale() === 'fr' ? 'fr-BE' : 'nl-BE';
  const [data, setData] = useState<LiveUsage>(initial);
  // New figures from the server (other carwash or a refresh of the page)
  useEffect(() => { setData(initial); }, [initial]);

  useEffect(() => {
    if (!initial.isToday) return; // a past day no longer changes
    let stopped = false;
    async function refresh() {
      try {
        const res = await fetch(`/api/live-usage?siteId=${siteId}`, { cache: 'no-store' });
        if (!res.ok) return;
        const next = (await res.json()) as LiveUsage | null;
        if (!stopped && next) setData(next);
      } catch {
        // keep the last figures
      }
    }
    const timer = setInterval(refresh, REFRESH_MS);
    const onVisible = () => { if (document.visibilityState === 'visible') refresh(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { stopped = true; clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, [siteId, initial.isToday]);

  // Too few wasbeurten: the day's total against the total of a normal day
  const dayTotal = data.litersPerWash === null && data.measured;
  const per = dayTotal ? data.waterLiters : data.litersPerWash;
  const avg = dayTotal ? data.avgLitersPerDay : data.avgLitersPerWash;
  // Scale: the average sits at ~55% of the tank; a high day fills it up
  // (on well water there is no normal to compare with: a fixed scale of 30 L)
  const max = data.wellWater ? Math.max(30, per ? per * 1.1 : 0) : Math.max(avg ? avg / 0.55 : 0, per ? per * 1.1 : 0, 1);
  const level = per !== null ? Math.min(1, per / max) : 0;
  const avgLevel = avg ? Math.min(1, avg / max) : null;
  const ratio = per !== null && avg ? per / avg : null;
  const tone = ratio === null || data.wellWater ? 'normal'
    // Day totals differ more than liters per wasbeurt: only react when clearly above
    : dayTotal ? (ratio > 2 ? 'alert' : 'normal')
    : ratio > 1.5 ? 'alert' : ratio > 1.2 ? 'warn' : 'normal';
  const diffPct = ratio !== null ? Math.round((ratio - 1) * 100) : null;
  const fmt = (n: number) => Math.round(n).toLocaleString(loc);
  const dayLabel = new Date(`${data.day}T12:00:00Z`).toLocaleDateString(loc, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  const updated = data.updatedAt
    ? new Date(data.updatedAt).toLocaleTimeString(loc, { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Brussels' })
    : null;

  // Tank interior in the SVG: x 14..106, y 18..138 (height 120)
  const top = 18;
  const height = 120;
  const waterY = top + height * (1 - level);
  const avgY = avgLevel !== null ? top + height * (1 - avgLevel) : null;

  return (
    <div className={[styles.card, styles[`tone_${tone}`]].join(' ')} aria-live="polite">
      <svg className={styles.tank} viewBox="0 0 120 160" role="img" aria-label={t('tankLabel')}>
        <defs>
          <clipPath id={`tank-clip-${siteId}`}>
            <rect x="14" y="18" width="92" height="120" rx="14" />
          </clipPath>
          <linearGradient id={`water-${siteId}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" className={styles.waterTop} />
            <stop offset="100%" className={styles.waterBottom} />
          </linearGradient>
        </defs>
        {/* pipe + tap */}
        <rect x="52" y="4" width="16" height="16" rx="3" className={styles.pipe} />
        <rect x="14" y="18" width="92" height="120" rx="14" className={styles.glass} />
        <g clipPath={`url(#tank-clip-${siteId})`}>
          <g className={styles.water} style={{ transform: `translateY(${waterY - top}px)` }}>
            <g transform={`translate(0 ${top - 22})`}><path className={styles.waveBack} fill={`url(#water-${siteId})`} d="M0 22 Q 15 14 30 22 T 60 22 T 90 22 T 120 22 T 150 22 T 180 22 T 210 22 T 240 22 V 200 H 0 Z" /></g>
            <g transform={`translate(0 ${top - 20})`}><path className={styles.waveFront} fill={`url(#water-${siteId})`} d="M0 22 Q 15 30 30 22 T 60 22 T 90 22 T 120 22 T 150 22 T 180 22 T 210 22 T 240 22 V 200 H 0 Z" /></g>
            {[24, 52, 80].map((x, i) => (
              <circle key={x} cx={x} cy={top + 110} r={2 + (i % 2)} className={styles.bubble} style={{ animationDelay: `${i * 1.3}s` }} />
            ))}
          </g>
        </g>
        {avgY !== null && (
          <>
            <line x1="14" x2="106" y1={avgY} y2={avgY} className={styles.avgLine} />
            <text x="108" y={avgY + 3} className={styles.avgText}>{t('gemKort')}</text>
          </>
        )}
        <rect x="14" y="18" width="92" height="120" rx="14" className={styles.outline} />
        {/* scale ticks */}
        {[0.25, 0.5, 0.75].map((f) => (
          <line key={f} x1="14" x2="22" y1={top + height * f} y2={top + height * f} className={styles.tick} />
        ))}
        <rect x="30" y="142" width="60" height="10" rx="3" className={styles.base} />
      </svg>

      <div className={styles.text}>
        <span className={styles.brand}>{t('naam')}</span>
        <span className={styles.label}>{dayTotal
          ? (data.isToday ? t('titelTotaal') : t('titelTotaalDag', { dag: dayLabel }))
          : data.isToday ? t('titel') : t('titelDag', { dag: dayLabel })}</span>
        <span className={styles.value}>
          {per !== null ? <>{fmt(per)}<span className={styles.unit}> L</span></> : '—'}
        </span>
        <span className={styles.sub}>
          {!data.measured
            ? t('geenMeting')
            : !dayTotal
            ? t('vandaagDetail', { liters: fmt(data.waterLiters), wasbeurten: fmt(data.washes) })
            : data.washes > 0
            ? t('teWeinigWasbeurten', { count: data.washes })
            : data.isToday ? t('nogGeenWasbeurten') : t('geenWasbeurten')}
        </span>
        {data.wellWater ? (
          <span className={styles.compare}>{t('putwater')}</span>
        ) : avg !== null && (
          <span className={[styles.compare, styles[`cmp_${tone}`]].join(' ')}>
            {dayTotal
              ? t(tone === 'alert' ? 'dagVeelMeer' : 'dagNormaal', { gem: fmt(avg) })
              : diffPct !== null
              ? t('tovGemiddelde', { gem: fmt(avg), verschil: `${diffPct > 0 ? '+' : ''}${diffPct}%` })
              : t('gemiddelde', { gem: fmt(avg) })}
          </span>
        )}
        <span className={styles.meta}>
          {data.waterUntilHour !== null && t('waterTot', { uur: data.waterUntilHour })}
          {updated && `${data.waterUntilHour !== null ? ' · ' : ''}${t('bijgewerkt', { tijd: updated })}`}
        </span>
        <Link href={`/water?site=${siteId}&m=${data.day.slice(0, 7)}#gwc`} className={styles.chartLink}>{t('bekijkGrafiek')} →</Link>
      </div>
    </div>
  );
}
