'use client';

import { useId } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import styles from './BorstelBeeld.module.scss';

export interface BeeldBorstel {
  id: string;
  category: string;
  label: string;
  washes: number | null; // since the last new textile
  lifetime: number | null;
}

// How far a brush is through its life (1 = replace now); null while the owner chose no limit
export function brushWear(b: { washes: number | null; lifetime: number | null }): number | null {
  return b.washes != null && b.lifetime ? b.washes / b.lifetime : null;
}
export function wearTone(wear: number | null): 'ok' | 'warn' | 'alert' {
  return wear == null || wear < 0.8 ? 'ok' : wear < 1 ? 'warn' : 'alert';
}

const W = 360;
const FLOOR = 262;

// Standing brushes, from the outside in: how high they are
const STANDING: { key: string; height: number }[] = [
  { key: 'verticaal', height: 150 },
  { key: 'droog_verticaal', height: 150 },
  { key: 'halfhoog', height: 104 },
  { key: 'wiel', height: 62 },
];
const LYING = ['dak', 'droog_horizontaal'];
const DRY = ['droog_horizontaal', 'droog_verticaal_links', 'droog_verticaal_rechts', 'flappen'];

interface Spot { brush: BeeldBorstel; x: number; y: number; w: number; h: number; kind: 'lying' | 'standing' | 'flaps' }

function layout(brushes: BeeldBorstel[]): Spot[] {
  const spots: Spot[] = [];
  brushes.filter((b) => LYING.includes(b.category)).forEach((brush, i) => {
    spots.push({ brush, x: 66, y: 20 + i * 29, w: 228, h: 24, kind: 'lying' });
  });
  for (const side of ['links', 'rechts'] as const) {
    const column = STANDING.flatMap((s) => brushes.filter((b) => b.category === `${s.key}_${side}`).map((brush) => ({ brush, h: s.height })));
    const gap = 3;
    const w = Math.min(26, (102 - gap * (column.length - 1)) / Math.max(1, column.length));
    column.forEach(({ brush, h }, i) => {
      const fromEdge = 9 + i * (w + gap);
      spots.push({ brush, x: side === 'links' ? fromEdge : W - fromEdge - w, y: FLOOR - h - i, w, h, kind: 'standing' });
    });
  }
  const flaps = brushes.find((b) => b.category === 'flappen');
  if (flaps) spots.push({ brush: flaps, x: 122, y: 56, w: 116, h: 86, kind: 'flaps' });
  return spots;
}

// A car seen from the front, driving towards you
function Car({ id }: { id: string }) {
  return (
    <g className={styles.car}>
      <ellipse cx="180" cy="259" rx="66" ry="6" className={styles.shadow} />
      <rect x="126" y="232" width="17" height="28" rx="5" className={styles.tyre} />
      <rect x="217" y="232" width="17" height="28" rx="5" className={styles.tyre} />
      <path d="M145 185 Q151 154 163 151 Q180 148 197 151 Q209 154 215 185 Z" fill={`url(#${id}-body)`} />
      <path d="M151 184 Q156 160 166 157 Q180 155 194 157 Q204 160 209 184 Z" fill={`url(#${id}-glass)`} />
      <path d="M141 180 l-13 -2 q-4 1 -3 6 q1 4 6 4 h9 Z M219 180 l13 -2 q4 1 3 6 q-1 4 -6 4 h-9 Z" className={styles.mirror} />
      <path d="M124 209 Q126 190 146 184 Q180 179 214 184 Q234 190 236 209 L237 238 Q236 247 226 248 L134 248 Q124 247 123 238 Z" fill={`url(#${id}-body)`} />
      <path d="M150 188 Q180 183 210 188 L204 206 Q180 203 156 206 Z" className={styles.bonnet} />
      <rect x="155" y="209" width="50" height="17" rx="6" className={styles.grille} />
      <path d="M158 214 h44 M158 218 h44 M158 222 h44" className={styles.grilleLines} />
      <path d="M128 206 q12 -5 23 4 q-2 8 -12 8 q-9 0 -11 -12 Z M232 206 q-12 -5 -23 4 q2 8 12 8 q9 0 11 -12 Z" className={styles.lamp} />
      <rect x="163" y="231" width="34" height="8" rx="1.5" className={styles.plate} />
      <text x="180" y="237.4" textAnchor="middle" className={styles.plateText}>GLOSIV</text>
    </g>
  );
}

function Brush({ spot, id, selected, onSelect, name, value }: { spot: Spot; id: string; selected: boolean; onSelect: () => void; name: string; value: string }) {
  const { x, y, w, h, kind, brush } = spot;
  const wear = brushWear(brush);
  const worn = Math.min(1, wear ?? 0);
  const cx = x + w / 2;
  const cy = y + h / 2;
  const lying = kind === 'lying';
  // Textile gets shorter as it wears, so the brush gets thinner
  const thin = 1 - worn * 0.28;
  const shape = lying ? `scale(1 ${thin})` : kind === 'standing' ? `scale(${thin} 1)` : `scale(1 ${1 - worn * 0.2})`;
  const oy = kind === 'flaps' ? y : cy;
  const clip = `${id}-${brush.id}`;
  return (
    <g
      className={[styles.brush, styles[`tone_${wearTone(wear)}`], selected ? styles.selected : ''].filter(Boolean).join(' ')}
      role="button"
      tabIndex={0}
      aria-label={name}
      onClick={onSelect}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(); } }}
    >
      <title>{name}</title>
      <g transform={`translate(${cx} ${oy}) ${shape} translate(${-cx} ${-oy})`}>
        {kind === 'flaps' ? (
          Array.from({ length: 9 }, (_, i) => (
            <rect key={i} x={x + i * (w / 9) + 0.7} y={y} width={w / 9 - 1.4} height={h - Math.abs(i - 4) * -4} rx="4" className={styles.flap} style={{ animationDelay: `${i * -0.1}s` }} />
          ))
        ) : (
          <>
            <clipPath id={clip}><rect x={x} y={y} width={w} height={h} rx="6" /></clipPath>
            <rect x={x} y={y} width={w} height={h} rx="6" className={styles.fringe} />
            <g clipPath={`url(#${clip})`}>
              <rect x={x} y={y} width={w} height={h} className={styles.core} />
              <rect x={x - 12} y={y - 12} width={w + 24} height={h + 24} fill={`url(#${id}-${lying ? 'lie' : 'stand'})`} className={lying ? styles.rollDown : styles.rollSide} />
              <rect x={x} y={y} width={w} height={h} fill={`url(#${id}-${lying ? 'roundLie' : 'roundStand'})`} />
            </g>
          </>
        )}
      </g>
      {lying && <path d={`M${x - 9} ${cy} h9 M${x + w} ${cy} h9`} className={styles.axle} />}
      {(kind !== 'standing' || w >= 13) && (
        <text x={cx} y={kind === 'flaps' ? y + 30 : cy} className={kind === 'standing' ? styles.valueSmall : styles.value} transform={kind === 'standing' ? `rotate(-90 ${cx} ${cy})` : undefined}>{value}</text>
      )}
    </g>
  );
}

function Scene({ title, brushes, wet, selectedId, onSelect }: { title: string; brushes: BeeldBorstel[]; wet: boolean; selectedId: string | null; onSelect: (id: string) => void }) {
  const t = useTranslations('brushes');
  const locale = useLocale();
  const id = `bb${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const num = (n: number | null) => (n == null ? '–' : n.toLocaleString(locale === 'fr' ? 'fr-BE' : 'nl-BE'));
  const spots = layout(brushes);
  const flapsFirst = [...spots].sort((a, b) => Number(b.kind === 'flaps') - Number(a.kind === 'flaps'));
  return (
    <figure className={styles.scene}>
      <figcaption className={styles.caption}>{title}</figcaption>
      <svg viewBox={`0 0 ${W} 280`} className={styles.svg} role="group" aria-label={title}>
        <defs>
          <linearGradient id={`${id}-wall`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0b1220" /><stop offset="1" stopColor="#1a2740" /></linearGradient>
          <radialGradient id={`${id}-exit`}><stop offset="0" stopColor="#bcd2ff" stopOpacity="0.75" /><stop offset="1" stopColor="#5b84ff" stopOpacity="0" /></radialGradient>
          <linearGradient id={`${id}-floor`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2b3a57" /><stop offset="1" stopColor="#0a101c" /></linearGradient>
          <linearGradient id={`${id}-body`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#6d7686" /><stop offset="0.45" stopColor="#343b48" /><stop offset="1" stopColor="#151920" /></linearGradient>
          <linearGradient id={`${id}-glass`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#9db7e8" /><stop offset="0.5" stopColor="#24304a" /><stop offset="1" stopColor="#10172a" /></linearGradient>
          <linearGradient id={`${id}-roundLie`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#000" stopOpacity="0.55" /><stop offset="0.38" stopColor="#fff" stopOpacity="0.2" /><stop offset="1" stopColor="#000" stopOpacity="0.65" /></linearGradient>
          <linearGradient id={`${id}-roundStand`}><stop offset="0" stopColor="#000" stopOpacity="0.55" /><stop offset="0.38" stopColor="#fff" stopOpacity="0.2" /><stop offset="1" stopColor="#000" stopOpacity="0.65" /></linearGradient>
          <pattern id={`${id}-lie`} width="6" height="12" patternUnits="userSpaceOnUse"><path d="M1.5 0 l1 5 M4.500 6 l1 5" className={styles.bristle} /></pattern>
          <pattern id={`${id}-stand`} width="12" height="6" patternUnits="userSpaceOnUse"><path d="M0 1.5 l5 1 M6 4.500 l5 1" className={styles.bristle} /></pattern>
        </defs>
        <rect width={W} height="280" fill={`url(#${id}-wall)`} />
        <ellipse cx="180" cy="150" rx="110" ry="90" fill={`url(#${id}-exit)`} />
        <path d="M0 280 L118 196 H242 L360 280 Z" fill={`url(#${id}-floor)`} />
        <path d="M96 280 L150 200 M264 280 L210 200" className={styles.rail} />
        <path d="M4 280 V10 H356 V280" className={styles.frame} />
        {flapsFirst.filter((s) => s.kind === 'flaps').map((s) => <path key="bar" d={`M${s.x - 14} ${s.y} H${s.x + s.w + 14}`} className={styles.frame} />)}
        <Car id={id} />
        {flapsFirst.map((s) => (
          <Brush key={s.brush.id} spot={s} id={id} selected={selectedId === s.brush.id} onSelect={() => onSelect(s.brush.id)} value={num(s.brush.washes)}
            name={`${s.brush.label}: ${t('wasbeurtenSindsVervanging', { count: num(s.brush.washes) })}`} />
        ))}
        {wet && (
          <g className={styles.drops} aria-hidden="true">
            {Array.from({ length: 18 }, (_, i) => (
              <path key={i} d={`M${112 + ((i * 47) % 138)} 108 v7`} style={{ animationDelay: `${-((i * 37) % 100) / 100}s` }} />
            ))}
          </g>
        )}
      </svg>
    </figure>
  );
}

// The tunnel as a moving picture: every brush turns, shows its number of washes and gets
// thinner and changes colour as it wears.
export function BorstelBeeld({ brushes, selectedId, onSelect }: { brushes: BeeldBorstel[]; selectedId: string | null; onSelect: (id: string) => void }) {
  const t = useTranslations('brushes');
  const wash = brushes.filter((b) => !DRY.includes(b.category));
  const dry = brushes.filter((b) => DRY.includes(b.category));
  if (brushes.length === 0) return null;
  return (
    <div className={styles.wrap}>
      <div className={styles.scenes}>
        {wash.length > 0 && <Scene title={t('wastunnel')} brushes={wash} wet selectedId={selectedId} onSelect={onSelect} />}
        {dry.length > 0 && <Scene title={t('droogzone')} brushes={dry} wet={false} selectedId={selectedId} onSelect={onSelect} />}
      </div>
      <p className={styles.hint}>{t('beeldUitleg')}</p>
    </div>
  );
}
