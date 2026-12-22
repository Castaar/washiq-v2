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
];
const LYING = ['dak', 'droog_horizontaal'];
const DRY = ['droog_horizontaal', 'droog_verticaal_links', 'droog_verticaal_rechts', 'flappen'];

interface Spot { brush: BeeldBorstel; x: number; y: number; w: number; h: number; kind: 'lying' | 'standing' | 'flaps' | 'wheel' }

// Wheel brushes lie low beside the car, in the driving direction: from close by (x, y) to further away
const WHEEL = { x: 90, y: 257, dx: 25, dy: -49, near: 15, far: 9.5, step: 25 };
const WHEEL_LENGTH = Math.hypot(WHEEL.dx, WHEEL.dy);
const WHEEL_ANGLE = (Math.atan2(WHEEL.dy, WHEEL.dx) * 180) / Math.PI;

// Seen from behind the car, so left in the picture is the left side of the car
function layout(brushes: BeeldBorstel[]): Spot[] {
  const spots: Spot[] = [];
  brushes.filter((b) => LYING.includes(b.category)).forEach((brush, i) => {
    spots.push({ brush, x: 66, y: 20 + i * 29, w: 228, h: 24, kind: 'lying' });
  });
  for (const side of ['links', 'rechts'] as const) {
    const column = STANDING.flatMap((s) => brushes.filter((b) => b.category === `${s.key}_${side}`).map((brush) => ({ brush, h: s.height })));
    const wheels = brushes.filter((b) => b.category === `wiel_${side}`);
    const room = 102 - (wheels.length ? 32 + (wheels.length - 1) * 12 : 0);
    const gap = 3;
    const w = Math.min(26, (room - gap * (column.length - 1)) / Math.max(1, column.length));
    column.forEach(({ brush, h }, i) => {
      const fromEdge = 9 + i * (w + gap);
      spots.push({ brush, x: side === 'links' ? fromEdge : W - fromEdge - w, y: FLOOR - h - i, w, h, kind: 'standing' });
    });
    // Outer ones first, so the one against the car lies on top
    wheels.map((brush, i) => ({ brush, x: WHEEL.x - i * WHEEL.step })).reverse().forEach(({ brush, x }) => {
      spots.push({ brush, x: side === 'links' ? x : W - x, y: WHEEL.y, w: WHEEL_LENGTH, h: WHEEL.near * 2, kind: 'wheel' });
    });
  }
  const flaps = brushes.find((b) => b.category === 'flappen');
  if (flaps) spots.push({ brush: flaps, x: 122, y: 56, w: 116, h: 86, kind: 'flaps' });
  return spots;
}

// A car seen from behind, driving away from you
function Car({ id }: { id: string }) {
  return (
    <g className={styles.car}>
      <ellipse cx="180" cy="259" rx="66" ry="6" className={styles.shadow} />
      <rect x="126" y="230" width="19" height="30" rx="5" className={styles.tyre} />
      <rect x="215" y="230" width="19" height="30" rx="5" className={styles.tyre} />
      <path d="M137 181 l-10 -2 q-4 1 -3 6 q1 4 6 4 h8 Z M223 181 l10 -2 q4 1 3 6 q-1 4 -6 4 h-8 Z" className={styles.mirror} />
      <path d="M140 193 Q146 156 158 151 Q180 147 202 151 Q214 156 220 193 Z" fill={`url(#${id}-body)`} />
      <path d="M149 187 Q154 162 163 158 Q180 155 197 158 Q206 162 211 187 Q180 191 149 187 Z" fill={`url(#${id}-glass)`} />
      <path d="M180 186 L198 176" className={styles.wiper} />
      <path d="M124 208 Q126 193 141 188 Q180 194 219 188 Q234 193 236 208 L237 238 Q236 248 226 249 L134 249 Q124 248 123 238 Z" fill={`url(#${id}-body)`} />
      <path d="M152 197 Q180 201 208 197 L205 229 H155 Z" className={styles.boot} />
      <path d="M125 204 Q134 198 151 201 L149 214 Q136 216 125 214 Z M235 204 Q226 198 209 201 L211 214 Q224 216 235 214 Z" className={styles.tailLamp} />
      <path d="M152 204 H208" className={styles.lightBar} />
      <rect x="161" y="212" width="38" height="10" rx="1.5" className={styles.plate} />
      <text x="180" y="219.4" textAnchor="middle" className={styles.plateText}>GLOSIV</text>
      <path d="M127 234 H233 L231 247 H129 Z" className={styles.bumper} />
      <path d="M141 244 h13 M206 244 h13" className={styles.exhaust} />
    </g>
  );
}

// A wheel brush lying along the car. Drawn flat from the near end (0) to the far end, then turned into the depth.
function WheelBrush({ spot, id, thin }: { spot: Spot; id: string; thin: number }) {
  const near = WHEEL.near * thin;
  const far = WHEEL.far * thin;
  const mirrored = spot.x > W / 2;
  const body = `M0 ${-near} L${WHEEL_LENGTH} ${-far} A${far * 0.5} ${far} 0 0 1 ${WHEEL_LENGTH} ${far} L0 ${near} Z`;
  const clip = `${id}-${spot.brush.id}`;
  return (
    <g transform={`translate(${spot.x} ${spot.y}) scale(${mirrored ? -1 : 1} 1) rotate(${WHEEL_ANGLE})`}>
      <clipPath id={clip}><path d={body} /></clipPath>
      <path d={`M${WHEEL_LENGTH} 0 h9`} className={styles.axle} />
      <path d={body} className={styles.fringe} />
      <g clipPath={`url(#${clip})`}>
        <path d={body} className={styles.core} />
        <rect x="-12" y={-near - 12} width={WHEEL_LENGTH + 24} height={near * 2 + 24} fill={`url(#${id}-lie)`} className={styles.rollDown} />
        <path d={body} fill={`url(#${id}-roundLie)`} />
      </g>
      <g transform="scale(0.6 1)">
        <circle r={near} className={styles.wheelEnd} />
        <g className={styles.spin}>
          <circle r={near} className={styles.spinBox} />
          {Array.from({ length: 12 }, (_, i) => <path key={i} d={`M${near * 0.35} 0 H${near}`} transform={`rotate(${i * 30})`} className={styles.bristle} />)}
        </g>
        <circle r={near * 0.3} className={styles.hub} />
      </g>
    </g>
  );
}

function Brush({ spot, id, selected, onSelect, name, value }: { spot: Spot; id: string; selected: boolean; onSelect: () => void; name: string; value: string }) {
  const { x, y, w, h, kind, brush } = spot;
  const wear = brushWear(brush);
  const worn = Math.min(1, wear ?? 0);
  const wheel = kind === 'wheel';
  const inward = x > W / 2 ? -1 : 1;
  // The number of a wheel brush sits on its length, clear of the round end
  const cx = wheel ? x + inward * WHEEL.dx * 0.58 : x + w / 2;
  const cy = wheel ? y + WHEEL.dy * 0.58 : y + h / 2;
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
      {wheel ? <WheelBrush spot={spot} id={id} thin={thin} /> : <g transform={`translate(${cx} ${oy}) ${shape} translate(${-cx} ${-oy})`}>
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
      </g>}
      {lying && <path d={`M${x - 9} ${cy} h9 M${x + w} ${cy} h9`} className={styles.axle} />}
      {(kind !== 'standing' || w >= 13) && (
        <text x={cx} y={kind === 'flaps' ? y + 30 : cy} className={kind === 'standing' || wheel ? styles.valueSmall : styles.value}
          transform={kind === 'standing' ? `rotate(-90 ${cx} ${cy})` : wheel ? `rotate(${inward * WHEEL_ANGLE} ${cx} ${cy})` : undefined}>{value}</text>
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
