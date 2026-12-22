'use client';

import { useId } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { tunnelSteps } from '@/lib/brushes';
import { Car, CarDefs, CAR_FLOOR } from './Car';
import { Roll, RollDefs } from './Roll';
import { Frame, FRAME_TOP, GROUND, H, Tunnel, TunnelDefs, VX, VY, W } from './Tunnel';
import styles from './BorstelBeeld.module.scss';

export interface BeeldBorstel {
  id: string;
  category: string;
  label: string;
  place: number | null;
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

// For a wheel brush w is not a width but its length, as a share of the way to the vanishing point
interface Spot { brush: BeeldBorstel; x: number; y: number; w: number; h: number; kind: 'lying' | 'standing' | 'flaps' | 'wheel' }
// One row across the tunnel; scale 1 is at the entrance, smaller is further away
interface Row { scale: number; spots: Spot[] }

const STANDING: Record<string, number> = { verticaal: 158, droog_verticaal: 158, halfhoog: 112 };
const WHEEL = { x: 84, y: GROUND - 14, near: 15, far: 12 };

const typeOf = (b: BeeldBorstel) => b.category.replace(/_(links|rechts)$/, '');

function spotOf(brush: BeeldBorstel): Spot | null {
  const side = brush.category.endsWith('_rechts') ? 1 : -1;
  const type = typeOf(brush);
  if (type === 'dak' || type === 'droog_horizontaal') return { brush, x: -122, y: 100, w: 244, h: 27, kind: 'lying' };
  if (type === 'wiel') return { brush, x: side * WHEEL.x, y: WHEEL.y, w: 0, h: WHEEL.near * 2, kind: 'wheel' };
  if (type === 'flappen') return { brush, x: -60, y: 101, w: 120, h: 100, kind: 'flaps' };
  const h = STANDING[type];
  return h ? { brush, x: side * 146 - 14, y: GROUND - h, w: 28, h, kind: 'standing' } : null;
}

// Rows in the order the car meets them. Brushes that follow each other but hang somewhere else (roof, side, wheel)
// share a row; the next one on a spot that is taken starts a new row further down the tunnel.
// Seen from behind the car, so left in the picture is the left side of the car.
function layout(brushes: BeeldBorstel[]): { rows: Row[]; ratio: number } {
  const filled: Spot[][] = [];
  let taken = new Set<string>();
  let wasFixed = false;
  for (const step of tunnelSteps(brushes)) {
    const spots = step.brushes.map(spotOf).filter((x): x is Spot => x !== null);
    if (spots.length === 0) continue;
    const places = spots.map((s) => `${s.kind}${Math.sign(s.x)}`);
    if (filled.length === 0 || step.fixed || wasFixed || places.some((x) => taken.has(x))) {
      filled.push([]);
      taken = new Set();
    }
    filled[filled.length - 1].push(...spots);
    places.forEach((x) => taken.add(x));
    wasFixed = step.fixed;
  }
  const ratio = filled.length <= 3 ? 0.78 : filled.length <= 5 ? 0.82 : filled.length <= 8 ? 0.85 : 0.88;
  // A wheel brush ends just before the next row
  const spotsOf = (spots: Spot[]) => spots.map((s) => (s.kind === 'wheel' ? { ...s, w: r(0.98 - ratio) } : s));
  return { ratio, rows: filled.map((spots, i) => ({ scale: r(ratio ** i), spots: spotsOf(spots) })) };
}

// Lies along the car, so it runs towards the exit like everything else in the tunnel
function wheelLine(spot: Spot) {
  const dx = Math.abs(spot.x) * spot.w;
  const dy = -spot.y * spot.w;
  return { dx, dy, length: r(Math.hypot(dx, dy)), angle: r((Math.atan2(dy, dx) * 180) / Math.PI) };
}

function WheelBrush({ spot, id, clip, thin }: { spot: Spot; id: string; clip: string; thin: number }) {
  const near = r(WHEEL.near * thin);
  const { length, angle } = wheelLine(spot);
  return (
    <>
      <ellipse cx={spot.x} cy={spot.y + 8} rx="21" ry="7" className={styles.shadow} />
      <g transform={`translate(${spot.x} ${spot.y}) scale(${spot.x > 0 ? -1 : 1} 1) rotate(${angle})`}>
        <path d={`M${r(length - 2)} 0 h9`} className={styles.axle} />
        <Roll id={id} clip={clip} length={length} from={near} to={r(WHEEL.far * thin)} bend={[-4.5, -3.5]} />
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
  // Seen from above, so every ring hangs down in the middle, the lowest ones most
  const bend = (at: number) => r((at / GROUND) * w * 0.24);
  return (
    <>
      <ellipse cx={cx} cy={y + h} rx={r(w * 0.68)} ry="6" className={styles.shadow} />
      <rect x={r(cx - radius)} y={y + h + 2} width={r(radius * 2)} height="26" mask={`url(#${id}-mirror)`} className={styles.colourShine} />
      <rect x={r(cx - 2)} y={FRAME_TOP + 6} width="4" height={r(y - FRAME_TOP)} fill={`url(#${id}-steelV)`} />
      {/* From bottom to top; mirrored on the right, so the light always comes from the middle of the tunnel */}
      <g transform={`translate(${cx} ${y + h - 3}) rotate(-90) scale(1 ${x > 0 ? 1 : -1})`}>
        <Roll id={id} clip={clip} length={h - 6} from={radius} to={radius} bend={[-bend(y + h), -bend(y)]} />
      </g>
      <ellipse cx={cx} cy={y + 3} rx={r(radius * 0.96)} ry={r(radius * 0.32)} className={styles.lid} />
      <rect x={cx - 6} y={y - 9} width="12" height="12" rx="2" className={styles.motor} />
      <ellipse cx={cx} cy={y - 9} rx="6" ry="2" fill={`url(#${id}-steel)`} />
      <rect x={cx - 2} y={y - 16} width="4" height="7" fill={`url(#${id}-steelV)`} />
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
          <rect x={r(at + 2.5)} y={FRAME_TOP + 6} width="3" height={r(cy - FRAME_TOP - 6)} fill={`url(#${id}-steelV)`} />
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
    </>
  );
}

const wornShare = (b: BeeldBorstel) => Math.min(1, brushWear(b) ?? 0);

function Brush({ spot, id, selected, onSelect, name }: { spot: Spot; id: string; selected: boolean; onSelect: () => void; name: string }) {
  const { kind, brush } = spot;
  // Textile gets shorter as it wears, so the brush gets thinner
  const part = { spot, id, clip: `${id}-${brush.id}`, thin: 1 - wornShare(brush) * 0.28 };
  return (
    <g
      className={[styles.brush, styles[`tone_${wearTone(brushWear(brush))}`], selected ? styles.selected : ''].filter(Boolean).join(' ')}
      role="button"
      tabIndex={0}
      aria-label={name}
      onClick={onSelect}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(); } }}
    >
      <title>{name}</title>
      {kind === 'wheel' ? <WheelBrush {...part} /> : kind === 'standing' ? <StandingBrush {...part} /> : kind === 'lying' ? <LyingBrush {...part} /> : <Flaps {...part} />}
    </g>
  );
}

const middleSize = (scale: number) => Math.max(8.5, 13.5 * scale);

// Roof brushes and flaps all hang in the middle, so their numbers can meet: from near to far,
// each one moves up just enough to stay clear of the one below it. Gives the height per brush.
function middleTags(rows: Row[]): Map<string, number> {
  const tags = rows.flatMap(({ scale, spots }) => spots.filter((s) => s.kind === 'lying' || s.kind === 'flaps').map((s) => ({
    id: s.brush.id,
    y: VY + (s.y + (s.kind === 'flaps' ? 52 : s.h / 2)) * scale,
    half: middleSize(scale) * 0.65,
  }))).sort((a, b) => b.y - a.y);
  tags.forEach((tag, i) => { if (i > 0) tag.y = Math.min(tag.y, tags[i - 1].y - tags[i - 1].half - tag.half - 0.8); });
  return new Map(tags.map((tag) => [tag.id, tag.y]));
}

// The number on a brush. Drawn over everything and shrinks less than the brush, so it stays readable further away.
function Tag({ spot, scale, middle, value, onSelect }: { spot: Spot; scale: number; middle?: number; value: string; onSelect: () => void }) {
  const { x, y, w, h, kind } = spot;
  const line = wheelLine(spot);
  const inward = x > 0 ? -1 : 1;
  const [cx, cy, angle] = kind === 'wheel' ? [x + inward * line.dx * 0.58, y + line.dy * 0.58, inward * line.angle]
    : kind === 'standing' ? [x + w / 2, y + h * 0.56, -90]
    : [0, 0, 0];
  const size = kind === 'wheel' ? Math.max(6.5, Math.min(11 * scale, (line.length * scale) / (value.length * 0.6 + 0.6)))
    : kind === 'standing' ? Math.max(8.5, 11 * scale) : middleSize(scale);
  const tall = size * 1.3;
  const wide = value.length * size * 0.6 + size * 0.6;
  return (
    <g transform={`translate(${r(VX + cx * scale)} ${r(middle ?? VY + cy * scale)}) rotate(${angle})`} className={[styles.tag, styles[`tone_${wearTone(brushWear(spot.brush))}`]].join(' ')} onClick={onSelect}>
      <rect x={r(-wide / 2)} y={r(-tall / 2)} width={r(wide)} height={r(tall)} rx={r(tall / 2)} />
      <text fontSize={r(size)}>{value}</text>
    </g>
  );
}

const CAR_SCALE = 0.93;
const CAR_PLACE = `translate(${VX} ${VY}) scale(${CAR_SCALE}) translate(-180 ${GROUND - CAR_FLOOR})`;
const CAR_BASE = VY + GROUND * CAR_SCALE;

// The tunnel as a moving picture, brushes in the order the car meets them: every brush turns, shows its number of washes and gets
// thinner and changes colour as it wears.
export function BorstelBeeld({ brushes, selectedId, onSelect }: { brushes: BeeldBorstel[]; selectedId: string | null; onSelect: (id: string) => void }) {
  const t = useTranslations('brushes');
  const locale = useLocale();
  const id = `bb${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const num = (n: number | null) => (n == null ? '–' : n.toLocaleString(locale === 'fr' ? 'fr-BE' : 'nl-BE'));
  const { rows, ratio } = layout(brushes);
  if (rows.length === 0) return null;
  const end = r(rows[rows.length - 1].scale * ratio);
  const middle = middleTags(rows);
  const farToNear = [...rows].reverse();
  return (
    <div className={styles.wrap}>
      <figure className={styles.scene}>
        <figcaption className={styles.caption}>{t('wastunnel')}</figcaption>
        {/* Tunnel and car stand still in their own layer, so a phone only redraws what moves */}
        <div className={styles.picture}>
          <svg viewBox={`0 0 ${W} ${H}`} className={styles.backdrop} aria-hidden="true">
            <defs>
              <TunnelDefs id={id} />
              <CarDefs id={id} />
              <RollDefs id={id} />
              <linearGradient id={`${id}-fold`}><stop offset="0" stopColor="#020716" stopOpacity="0.55" /><stop offset="0.35" stopColor="#fff" stopOpacity="0.35" /><stop offset="1" stopColor="#020716" stopOpacity="0.6" /></linearGradient>
              <radialGradient id={`${id}-mist`}><stop offset="0" stopColor="#dbe8ff" stopOpacity="0.3" /><stop offset="1" stopColor="#dbe8ff" stopOpacity="0" /></radialGradient>
              <linearGradient id={`${id}-floorfade`} gradientUnits="userSpaceOnUse" x1="0" y1={r(CAR_BASE)} x2="0" y2={H}><stop offset="0" stopColor="#fff" stopOpacity="0.45" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
              <mask id={`${id}-water`} maskUnits="userSpaceOnUse" x="0" y={r(CAR_BASE)} width={W} height={r(H - CAR_BASE)}><rect y={r(CAR_BASE)} width={W} height={r(H - CAR_BASE)} fill={`url(#${id}-floorfade)`} /></mask>
            </defs>
            <Tunnel id={id} end={end} />
            <g mask={`url(#${id}-water)`}><g transform={`translate(0 ${r(CAR_BASE * 2)}) scale(1 -1)`}><use href={`#${id}-car`} transform={CAR_PLACE} /></g></g>
            <ellipse cx={VX} cy={r(CAR_BASE - 3)} rx="64" ry="9" className={styles.shadow} />
            <g transform={CAR_PLACE}><Car id={id} /></g>
          </svg>
          <svg viewBox={`0 0 ${W} ${H}`} className={styles.svg} role="group" aria-label={t('wastunnel')}>
            {farToNear.map((row) => (
              <g key={row.scale} transform={`translate(${VX} ${VY}) scale(${row.scale})`}>
                <Frame id={id} />
                {row.spots.map((s) => (
                  <Brush key={s.brush.id} spot={s} id={id} selected={selectedId === s.brush.id} onSelect={() => onSelect(s.brush.id)}
                    name={`${s.brush.label}: ${t('wasbeurtenSindsVervanging', { count: num(s.brush.washes) })}`} />
                ))}
              </g>
            ))}
            <g className={styles.drops} aria-hidden="true">
              <ellipse cx="136" cy="318" rx="80" ry="18" fill={`url(#${id}-mist)`} className={styles.mist} />
              <ellipse cx="230" cy="312" rx="84" ry="20" fill={`url(#${id}-mist)`} className={styles.mist} style={{ animationDelay: '-4s' }} />
              {Array.from({ length: 34 }, (_, i) => (
                <path key={i} d={`M${100 + ((i * 47) % 162)} ${150 + ((i * 29) % 40)} v${4 + (i % 3) * 2}`} style={{ animationDelay: `${-((i * 37) % 100) / 100}s` }} />
              ))}
            </g>
            <g aria-hidden="true">
              {farToNear.flatMap((row) => row.spots.map((s) => <Tag key={s.brush.id} spot={s} scale={row.scale} middle={middle.get(s.brush.id)} value={num(s.brush.washes)} onSelect={() => onSelect(s.brush.id)} />))}
            </g>
          </svg>
        </div>
      </figure>
      <p className={styles.hint}>{t('beeldUitleg')}</p>
    </div>
  );
}
