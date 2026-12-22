'use client';

import { useId } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Car, CarDefs, CAR_FLOOR } from './Car';
import { Roll, RollDefs } from './Roll';
import { H, Tunnel, TunnelDefs, W } from './Tunnel';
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

const r = (n: number) => Math.round(n * 100) / 100;

// Standing brushes, from the outside in: how high they are
const STANDING: { key: string; height: number }[] = [
  { key: 'verticaal', height: 158 },
  { key: 'droog_verticaal', height: 158 },
  { key: 'halfhoog', height: 112 },
];
const LYING = ['dak', 'droog_horizontaal'];
const DRY = ['droog_horizontaal', 'droog_verticaal_links', 'droog_verticaal_rechts', 'flappen'];

interface Spot { brush: BeeldBorstel; x: number; y: number; w: number; h: number; kind: 'lying' | 'standing' | 'flaps' | 'wheel' }

// Wheel brushes lie low beside the car, in the driving direction: from close by (x, y) to further away
const WHEEL = { x: 84, y: 264, dx: 31, dy: -47, near: 16.5, far: 11, step: 25 };
const WHEEL_LENGTH = r(Math.hypot(WHEEL.dx, WHEEL.dy));
const WHEEL_ANGLE = r((Math.atan2(WHEEL.dy, WHEEL.dx) * 180) / Math.PI);
const EYE = 150; // height of the viewer: rings above it curve up, below it down

// Seen from behind the car, so left in the picture is the left side of the car.
// Ordered from far to near, so that what is close lies on top.
function layout(brushes: BeeldBorstel[]): Spot[] {
  const spots: Spot[] = [];
  const flaps = brushes.find((b) => b.category === 'flappen');
  if (flaps) spots.push({ brush: flaps, x: 122, y: 58, w: 116, h: 86, kind: 'flaps' });
  brushes.filter((b) => LYING.includes(b.category)).map((brush, i) => ({ brush, i })).reverse().forEach(({ brush, i }) => {
    const w = 236 - i * 20;
    spots.push({ brush, x: (W - w) / 2, y: 19 + i * 29, w, h: 26 - i, kind: 'lying' });
  });
  for (const side of ['links', 'rechts'] as const) {
    const column = STANDING.flatMap((s) => brushes.filter((b) => b.category === `${s.key}_${side}`).map((brush) => ({ brush, h: s.height })));
    const wheels = brushes.filter((b) => b.category === `wiel_${side}`);
    const room = 101 - (wheels.length ? 32 + (wheels.length - 1) * 12 : 0);
    const gap = 2;
    const w = Math.min(27, (room - gap * (column.length - 1)) / Math.max(1, column.length));
    // Each next one stands a bit further down the tunnel: higher up on the floor and shorter
    column.map(({ brush, h }, i) => ({ brush, i, h: h * (1 - i * 0.03), fromEdge: 11 + i * (w + gap) })).reverse().forEach(({ brush, i, h, fromEdge }) => {
      spots.push({ brush, x: side === 'links' ? fromEdge : W - fromEdge - w, y: 274 - i * 5 - h, w, h, kind: 'standing' });
    });
    // Outer ones first, so the one against the car lies on top
    wheels.map((brush, i) => ({ brush, x: WHEEL.x - i * WHEEL.step })).reverse().forEach(({ brush, x }) => {
      spots.push({ brush, x: side === 'links' ? x : W - x, y: WHEEL.y, w: WHEEL_LENGTH, h: WHEEL.near * 2, kind: 'wheel' });
    });
  }
  return spots;
}

function WheelBrush({ spot, id, clip, thin }: { spot: Spot; id: string; clip: string; thin: number }) {
  const near = r(WHEEL.near * thin);
  const mirrored = spot.x > W / 2;
  return (
    <>
      <ellipse cx={spot.x} cy={spot.y + 14} rx="20" ry="5" className={styles.shadow} />
      <g transform={`translate(${spot.x} ${spot.y}) scale(${mirrored ? -1 : 1} 1) rotate(${WHEEL_ANGLE})`}>
        <path d={`M${WHEEL_LENGTH - 2} 0 h9`} className={styles.axle} />
        <Roll id={id} clip={clip} length={WHEEL_LENGTH} from={near} to={r(WHEEL.far * thin)} bend={[-4.5, -3]} />
        <g transform="scale(0.6 1)">
          <circle r={near} className={styles.wheelEnd} />
          <g className={styles.spin}>
            <circle r={near} className={styles.spinBox} />
            {Array.from({ length: 24 }, (_, i) => <path key={i} d={`M${r(near * 0.38)} 0 Q${r(near * 0.7)} 1.500 ${near} 0`} transform={`rotate(${i * 15})`} className={i % 2 ? styles.strandDark : styles.strandLight} />)}
          </g>
          <circle r={r(near * 0.36)} fill={`url(#${id}-steel)`} className={styles.hub} />
          <circle r={r(near * 0.13)} className={styles.hubHole} />
        </g>
      </g>
    </>
  );
}

function StandingBrush({ spot, id, clip, thin }: { spot: Spot; id: string; clip: string; thin: number }) {
  const { x, y, w, h } = spot;
  const cx = r(x + w / 2);
  const radius = r((w / 2 - 0.8) * thin);
  const cap = r(Math.min(8, w * 0.36));
  const bend = (at: number) => r(((at - EYE) / EYE) * w * 0.16);
  const flip = x > W / 2;
  return (
    <>
      <ellipse cx={cx} cy={r(y + h)} rx={r(w * 0.62)} ry="4" className={styles.shadow} />
      <g mask={`url(#${id}-mirror)`}><rect x={r(cx - radius)} y={r(y + h)} width={r(radius * 2)} height="26" className={styles.colourShine} /></g>
      <rect x={r(cx - 2)} y={r(y - 9)} width="4" height={r(h + 10)} fill={`url(#${id}-steelV)`} />
      {/* From bottom to top; mirrored on the right, so the light always comes from the middle of the tunnel */}
      <g transform={`translate(${cx} ${r(y + h - 2)}) rotate(-90) scale(1 ${flip ? 1 : -1})`}>
        <Roll id={id} clip={clip} length={r(h - 3)} from={radius} to={radius} bend={[-bend(y + h), -bend(y)]} />
      </g>
      <rect x={r(cx - cap)} y={r(y - 5)} width={r(cap * 2)} height="6" rx="1.500" fill={`url(#${id}-steelV)`} />
      <rect x={r(cx - cap * 0.65)} y={r(y - 14)} width={r(cap * 1.3)} height="9" rx="2" className={styles.motor} />
    </>
  );
}

function LyingBrush({ spot, id, clip, thin }: { spot: Spot; id: string; clip: string; thin: number }) {
  const { x, y, w, h } = spot;
  const cy = r(y + h / 2);
  const radius = r((h / 2) * thin);
  return (
    <>
      <path d={`M${x - 12} ${cy} H${x + w + 12}`} className={styles.axle} />
      {[x - 16, x + w + 8].map((at) => (
        <g key={at}>
          <rect x={r(at + 2.5)} y="6" width="3" height={r(cy - 6)} fill={`url(#${id}-steelV)`} />
          <rect x={r(at)} y={r(cy - 7)} width="8" height="14" rx="2" className={styles.motor} />
        </g>
      ))}
      <g transform={`translate(${x} ${cy})`}><Roll id={id} clip={clip} length={w} from={radius} to={radius} bend={[-3.5, 3.5]} /></g>
      {[x - 3, x + w - 1].map((at) => <rect key={at} x={r(at)} y={r(cy - 8)} width="4" height="16" rx="1.500" fill={`url(#${id}-steel)`} />)}
    </>
  );
}

function Flaps({ spot, id, thin }: { spot: Spot; id: string; thin: number }) {
  const { x, y, w, h } = spot;
  const count = 11;
  const one = w / count;
  return (
    <>
      {[0, 1].map((row) => Array.from({ length: count }, (_, i) => {
        const at = { x: r(x + i * one + (row ? 0 : one / 2) + 0.3), y, width: r(one - 0.6), height: r((h - Math.abs(i - 5) * -2 - (row ? 0 : 6)) * thin), rx: 3 };
        if (!row && i === count - 1) return null;
        return (
          <g key={`${row}${i}`} className={[styles.flap, row ? '' : styles.flapBack].join(' ')} style={{ animationDelay: `${r(i * -0.13 - (row ? 0 : 0.9))}s` }}>
            <rect {...at} className={styles.core} />
            <rect {...at} fill={`url(#${id}-fold)`} className={styles.flapEdge} />
          </g>
        );
      }))}
      <rect x={x - 12} y={y - 5} width={w + 24} height="8" rx="2" fill={`url(#${id}-steel)`} />
      <path d={`M${x - 6} ${y - 5} V8 M${x + w + 6} ${y - 5} V8`} className={styles.axle} />
    </>
  );
}

function Brush({ spot, id, selected, onSelect, name, value }: { spot: Spot; id: string; selected: boolean; onSelect: () => void; name: string; value: string }) {
  const { x, y, w, h, kind, brush } = spot;
  const wear = brushWear(brush);
  // Textile gets shorter as it wears, so the brush gets thinner
  const worn = Math.min(1, wear ?? 0);
  const part = { spot, id, clip: `${id}-${brush.id}`, thin: 1 - worn * 0.28 };
  const inward = x > W / 2 ? -1 : 1;
  const [cx, cy, angle] = kind === 'wheel' ? [x + inward * WHEEL.dx * 0.6, y + WHEEL.dy * 0.6, inward * WHEEL_ANGLE]
    : kind === 'standing' ? [x + w / 2, y + h / 2, -90]
    : [x + w / 2, kind === 'flaps' ? y + 30 : y + h / 2, 0];
  const small = kind === 'standing' || kind === 'wheel';
  const size = kind === 'wheel' ? 9.5 : small ? 10.5 : 13;
  const tall = size * (kind === 'wheel' ? 1.15 : 1.44);
  const tag = value.length * size * 0.6 + (kind === 'wheel' ? 5 : 9);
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
      {kind === 'wheel' ? <WheelBrush {...part} /> : kind === 'standing' ? <StandingBrush {...part} /> : kind === 'lying' ? <LyingBrush {...part} /> : <Flaps {...part} />}
      {(kind !== 'standing' || w >= 13) && (
        <g transform={`translate(${r(cx)} ${r(cy)}) rotate(${angle})`} className={styles.tag}>
          <rect x={r(-tag / 2)} y={r(-tall / 2)} width={r(tag)} height={r(tall)} rx={r(tall / 2)} />
          <text fontSize={size}>{value}</text>
        </g>
      )}
    </g>
  );
}

function Scene({ title, brushes, wet, selectedId, onSelect }: { title: string; brushes: BeeldBorstel[]; wet: boolean; selectedId: string | null; onSelect: (id: string) => void }) {
  const t = useTranslations('brushes');
  const locale = useLocale();
  const id = `bb${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const num = (n: number | null) => (n == null ? '–' : n.toLocaleString(locale === 'fr' ? 'fr-BE' : 'nl-BE'));
  return (
    <figure className={styles.scene}>
      <figcaption className={styles.caption}>{title}</figcaption>
      {/* Tunnel and car stand still in their own layer, so a phone only redraws what moves */}
      <div className={styles.picture}>
        <svg viewBox={`0 0 ${W} ${H}`} className={styles.backdrop} aria-hidden="true">
          <defs>
            <TunnelDefs id={id} />
            <CarDefs id={id} />
            <RollDefs id={id} />
            <linearGradient id={`${id}-fold`}><stop offset="0" stopColor="#020716" stopOpacity="0.55" /><stop offset="0.35" stopColor="#fff" stopOpacity="0.35" /><stop offset="1" stopColor="#020716" stopOpacity="0.6" /></linearGradient>
            <radialGradient id={`${id}-mist`}><stop offset="0" stopColor="#dbe8ff" stopOpacity="0.34" /><stop offset="1" stopColor="#dbe8ff" stopOpacity="0" /></radialGradient>
          </defs>
          <Tunnel id={id} />
          <g mask={`url(#${id}-mirror)`}><use href={`#${id}-car`} transform={`translate(0 ${CAR_FLOOR * 2}) scale(1 -1)`} /></g>
          <ellipse cx="180" cy={CAR_FLOOR - 2} rx="68" ry="7" className={styles.shadow} />
          <Car id={id} wet={wet} />
        </svg>
        <svg viewBox={`0 0 ${W} ${H}`} className={styles.svg} role="group" aria-label={title}>
          <g aria-hidden="true">
            {wet ? (
              <>
                <ellipse cx="140" cy="262" rx="74" ry="17" fill={`url(#${id}-mist)`} className={styles.mist} />
                <ellipse cx="226" cy="258" rx="78" ry="19" fill={`url(#${id}-mist)`} className={styles.mist} style={{ animationDelay: '-4s' }} />
              </>
            ) : (
              <path d="M136 112 q8 14 0 28 t0 28 M158 104 q8 14 0 28 M202 104 q-8 14 0 28 M224 112 q-8 14 0 28 t0 28" className={styles.air} />
            )}
          </g>
          {layout(brushes).map((s) => (
            <Brush key={s.brush.id} spot={s} id={id} selected={selectedId === s.brush.id} onSelect={() => onSelect(s.brush.id)} value={num(s.brush.washes)}
              name={`${s.brush.label}: ${t('wasbeurtenSindsVervanging', { count: num(s.brush.washes) })}`} />
          ))}
          {wet && (
            <g className={styles.drops} aria-hidden="true">
              {Array.from({ length: 34 }, (_, i) => (
                <path key={i} d={`M${100 + ((i * 47) % 162)} ${104 + ((i * 29) % 40)} v${4 + (i % 3) * 2}`} style={{ animationDelay: `${-((i * 37) % 100) / 100}s` }} />
              ))}
            </g>
          )}
        </svg>
      </div>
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
