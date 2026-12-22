import styles from './BorstelBeeld.module.scss';

export const W = 360;
export const H = 356;
// The viewer stands high behind the car. Everything runs to the point (VX, VY), so a row of brushes further
// down the tunnel is the same drawing, only scaled towards that point. In that drawing x = 0 is the middle
// of the tunnel, GROUND is the floor and heights are measured up from there.
export const VX = 180;
export const VY = 10;
export const GROUND = 330;
const FRONT = 1.04;
const WALL = 172;
const WALL_TOP = 80;

const r = (n: number) => Math.round(n * 100) / 100;
const p = (x: number, y: number, s: number) => `${r(VX + x * s)} ${r(VY + y * s)}`;
// A strip between two lines that run down the tunnel, from scale a to scale b
const strip = (x1: number, y1: number, x2: number, y2: number, a: number, b: number) => `M${p(x1, y1, a)} L${p(x2, y2, a)} L${p(x2, y2, b)} L${p(x1, y1, b)} Z`;

export function TunnelDefs({ id }: { id: string }) {
  return (
    <>
      <linearGradient id={`${id}-hall`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#101b33" /><stop offset="1" stopColor="#050912" /></linearGradient>
      <linearGradient id={`${id}-wallL`}><stop offset="0" stopColor="#0c1628" /><stop offset="1" stopColor="#3d5b90" /></linearGradient>
      <linearGradient id={`${id}-wallR`}><stop offset="0" stopColor="#3d5b90" /><stop offset="1" stopColor="#0c1628" /></linearGradient>
      <linearGradient id={`${id}-floor`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#6d90cc" /><stop offset="0.35" stopColor="#263858" /><stop offset="1" stopColor="#0a101d" /></linearGradient>
      <linearGradient id={`${id}-day`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#e4eeff" /><stop offset="0.7" stopColor="#a9c6ff" /><stop offset="1" stopColor="#7a9de0" /></linearGradient>
      <radialGradient id={`${id}-halo`}><stop offset="0" stopColor="#a9c6ff" stopOpacity="0.7" /><stop offset="0.5" stopColor="#5b84ff" stopOpacity="0.22" /><stop offset="1" stopColor="#5b84ff" stopOpacity="0" /></radialGradient>
      <linearGradient id={`${id}-steel`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#dfe7f3" /><stop offset="0.35" stopColor="#8291ab" /><stop offset="1" stopColor="#333e53" /></linearGradient>
      <linearGradient id={`${id}-steelV`}><stop offset="0" stopColor="#dfe7f3" /><stop offset="0.35" stopColor="#8291ab" /><stop offset="1" stopColor="#333e53" /></linearGradient>
      <linearGradient id={`${id}-fade`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity="0.5" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
      <mask id={`${id}-mirror`} maskContentUnits="objectBoundingBox"><rect width="1" height="1" fill={`url(#${id}-fade)`} /></mask>
    </>
  );
}

// end: scale at the exit
export function Tunnel({ id, end }: { id: string; end: number }) {
  // Equal steps in depth get closer together further away
  const depths = Array.from({ length: 40 }, (_, i) => r(1 / (1 + i * 0.09))).filter((s) => s > end);
  const lamps = [1, 0.8, 0.66, 0.55, 0.47, 0.41].filter((s) => s > end);
  return (
    <g>
      <rect width={W} height={H} fill={`url(#${id}-hall)`} />
      {lamps.map((s) => <path key={s} d={strip(-62, 34, 62, 34, s, s * 0.93)} className={styles.lamp} />)}
      <path d={strip(-WALL, WALL_TOP, -WALL, GROUND, FRONT, end)} fill={`url(#${id}-wallL)`} />
      <path d={strip(WALL, WALL_TOP, WALL, GROUND, FRONT, end)} fill={`url(#${id}-wallR)`} />
      <path d={strip(-WALL, GROUND, WALL, GROUND, FRONT, end)} fill={`url(#${id}-floor)`} />

      {/* Panels and floor joints */}
      {depths.map((s) => <path key={s} d={`M${p(-WALL, WALL_TOP, s)} L${p(-WALL, GROUND, s)} L${p(WALL, GROUND, s)} L${p(WALL, WALL_TOP, s)}`} className={styles.joint} />)}
      <path d={[[-WALL, 165], [-WALL, 250], [WALL, 165], [WALL, 250], [-110, GROUND], [110, GROUND]].map(([x, y]) => `M${p(x, y, FRONT)} L${p(x, y, end)}`).join(' ')} className={styles.joint} />
      {[-1, 1].map((side) => (
        <g key={side}>
          <path d={strip(side * 52, GROUND, side * 60, GROUND, FRONT, end)} className={styles.rail} />
          <path d={strip(side * WALL, 150, side * WALL, 155, FRONT, end)} className={styles.ledLine} />
          <path d={strip(side * WALL, 306, side * WALL, 309, FRONT, end)} className={styles.ledLineLow} />
          {/* Top of the wall: the roof is left out so you can look in */}
          <path d={strip(side * WALL, WALL_TOP, side * (WALL + 16), WALL_TOP, FRONT, end)} className={styles.wallTop} />
          <path d={strip(side * 128, GROUND, side * 140, GROUND, FRONT, end)} className={styles.floorShineSoft} />
        </g>
      ))}

      {/* Daylight at the exit, shining over the wet floor */}
      <path d={`M${p(-WALL, WALL_TOP, end)} L${p(WALL, WALL_TOP, end)} L${p(WALL, GROUND, end)} L${p(-WALL, GROUND, end)} Z`} fill={`url(#${id}-day)`} />
      <ellipse cx={VX} cy={r(VY + 210 * end)} rx={r(300 * end)} ry={r(230 * end)} fill={`url(#${id}-halo)`} />
      <path d={strip(-30, GROUND, 30, GROUND, FRONT, end)} className={styles.floorShine} />
    </g>
  );
}

// Steel frame the brushes of one row hang on, in the coordinates of that row
export const FRAME_TOP = 86;
export function Frame({ id }: { id: string }) {
  return (
    <g>
      {[-167, 161].map((x) => <rect key={x} x={x} y={FRAME_TOP} width="6" height={GROUND - FRAME_TOP} fill={`url(#${id}-steelV)`} />)}
      {[-172, 156].map((x) => <rect key={x} x={x} y={GROUND - 4} width="16" height="5" rx="1" fill={`url(#${id}-steel)`} />)}
      <rect x="-168" y={FRAME_TOP} width="336" height="8" rx="1" fill={`url(#${id}-steel)`} />
      {[-150, -100, -50, 50, 100, 150].map((x) => <circle key={x} cx={x} cy={FRAME_TOP + 4} r="1.200" className={styles.bolt} />)}
    </g>
  );
}
