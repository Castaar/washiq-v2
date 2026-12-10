'use client';

import { useLocale, useTranslations } from 'next-intl';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from 'recharts';
import type { WashWaterPoint } from '@/lib/water';
import styles from './WashWaterChart.module.scss';

const DAY = '#93b4f5';
const AVERAGE = '#2563eb';

// Liters per wasbeurt over time: each day, and the average over 7 days. A day with a leak
// can be many times the normal use; the axis stops at 3x the typical day so the other days
// stay readable (the tooltip gives the real figure).
export function WashWaterChart({ points }: { points: WashWaterPoint[] }) {
  const t = useTranslations('water');
  const loc = useLocale() === 'fr' ? 'fr-BE' : 'nl-BE';
  const axis = { fontSize: 11, fill: 'var(--color-text-muted)' };
  const fmtDay = (d: string) => d.split('-').reverse().slice(0, 2).join('/');

  const sorted = points.map((p) => p.perWash).sort((a, b) => a - b);
  const typical = sorted[Math.floor(sorted.length / 2)];
  const highest = sorted[sorted.length - 1];
  const limit = typical > 0 && highest > typical * 3 ? Math.ceil((typical * 3) / 50) * 50 : null;

  return (
    <>
      <ResponsiveContainer width="100%" height={260}>
        <LineChart data={points} margin={{ top: 8, right: 8, left: 0, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(127,127,127,0.15)" vertical={false} />
          <XAxis dataKey="date" tickFormatter={fmtDay} tick={axis} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={24} />
          <YAxis tick={axis} tickLine={false} axisLine={false} width={44} unit=" L" domain={[0, limit ?? 'auto']} allowDataOverflow={limit !== null} />
          <Tooltip
            contentStyle={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 8, fontSize: 12 }}
            labelFormatter={(d) => fmtDay(String(d))}
            formatter={(v) => `${Number(v).toLocaleString(loc)} L`}
          />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Line type="linear" dataKey="perWash" name={t('gwcDag')} stroke={DAY} strokeWidth={1.5} dot={{ r: 2 }} isAnimationActive={false} />
          <Line type="monotone" dataKey="average" name={t('gwcGemiddelde')} stroke={AVERAGE} strokeWidth={2.5} dot={false} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
      {limit !== null && <p className={styles.note}>{t('gwcAfgekapt', { liters: highest.toLocaleString(loc) })}</p>}
    </>
  );
}
