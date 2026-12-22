import styles from './BorstelBeeld.module.scss';

export const W = 360;
export const H = 300;
// Everything in the tunnel runs to this point
const VX = 180;
const VY = 150;
const END = 0.72;

const r = (n: number) => Math.round(n * 100) / 100;
// A point on the front edge, moved a share t of the way to the vanishing point
const p = (x: number, y: number, t: number) => `${r(x + (VX - x) * t)} ${r(y + (VY - y) * t)}`;
// A strip between two front points, from depth a to depth b
const strip = (x1: number, y1: number, x2: number, y2: number, a: number, b: number) => `M${p(x1, y1, a)} L${p(x2, y2, a)} L${p(x2, y2, b)} L${p(x1, y1, b)} Z`;
// Equal steps in depth get closer together further away
const DEPTHS = [0.14, 0.26, 0.36, 0.44, 0.51, 0.57, 0.62, 0.66, 0.69];
const LAMPS = [[0.1, 0.16], [0.3, 0.345], [0.45, 0.48], [0.56, 0.58], [0.64, 0.655]];

export function TunnelDefs({ id }: { id: string }) {
  return (
    <>
      <linearGradient id={`${id}-wallL`}><stop offset="0" stopColor="#0a1222" /><stop offset="1" stopColor="#35507f" /></linearGradient>
      <linearGradient id={`${id}-wallR`}><stop offset="0" stopColor="#35507f" /><stop offset="1" stopColor="#0a1222" /></linearGradient>
      <linearGradient id={`${id}-roof`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#060b16" /><stop offset="1" stopColor="#2b426c" /></linearGradient>
      <linearGradient id={`${id}-floor`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#5b7db8" /><stop offset="0.3" stopColor="#22324f" /><stop offset="1" stopColor="#080d18" /></linearGradient>
      <linearGradient id={`${id}-day`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#dbe9ff" /><stop offset="0.7" stopColor="#9fc0ff" /><stop offset="1" stopColor="#6f93d8" /></linearGradient>
      <radialGradient id={`${id}-halo`}><stop offset="0" stopColor="#a9c6ff" stopOpacity="0.75" /><stop offset="0.5" stopColor="#5b84ff" stopOpacity="0.25" /><stop offset="1" stopColor="#5b84ff" stopOpacity="0" /></radialGradient>
      <linearGradient id={`${id}-steel`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#dfe7f3" /><stop offset="0.35" stopColor="#8291ab" /><stop offset="1" stopColor="#333e53" /></linearGradient>
      <linearGradient id={`${id}-steelV`}><stop offset="0" stopColor="#dfe7f3" /><stop offset="0.35" stopColor="#8291ab" /><stop offset="1" stopColor="#333e53" /></linearGradient>
      <linearGradient id={`${id}-fade`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity="0.5" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
      <mask id={`${id}-mirror`} maskUnits="userSpaceOnUse" x="0" y="262" width={W} height="38"><rect x="0" y="262" width={W} height="38" fill={`url(#${id}-fade)`} /></mask>
    </>
  );
}

export function Tunnel({ id }: { id: string }) {
  return (
    <g aria-hidden="true">
      <path d={strip(0, 0, W, 0, 0, END)} fill={`url(#${id}-roof)`} />
      <path d={strip(0, 0, 0, H, 0, END)} fill={`url(#${id}-wallL)`} />
      <path d={strip(W, 0, W, H, 0, END)} fill={`url(#${id}-wallR)`} />
      <path d={strip(0, H, W, H, 0, END)} fill={`url(#${id}-floor)`} />

      {/* Panels, floor joints and the two guide rails */}
      {DEPTHS.map((t) => <path key={t} d={`M${p(0, H, t)} L${p(0, 0, t)} L${p(W, 0, t)} L${p(W, H, t)} Z`} className={styles.joint} />)}
      <path d={[[0, 100], [0, 200], [W, 100], [W, 200], [120, 0], [240, 0]].map(([x, y]) => `M${p(x, y, 0)} L${p(x, y, END)}`).join(' ')} className={styles.joint} />
      {[strip(66, H, 74, H, 0, END), strip(286, H, 294, H, 0, END)].map((d) => <path key={d} d={d} className={styles.rail} />)}

      {/* Lamps in the ceiling and light lines along the walls */}
      {LAMPS.map(([a, b]) => <path key={a} d={strip(110, 0, 250, 0, a, b)} className={styles.lamp} />)}
      <path d={strip(0, 62, 0, 68, 0, END)} className={styles.ledLine} />
      <path d={strip(W, 62, W, 68, 0, END)} className={styles.ledLine} />
      <path d={strip(0, 238, 0, 241, 0, END)} className={styles.ledLineLow} />
      <path d={strip(W, 238, W, 241, 0, END)} className={styles.ledLineLow} />

      {/* Daylight at the exit, shining over the wet floor */}
      <rect x="129.600" y="108" width="100.800" height="84" fill={`url(#${id}-day)`} />
      <ellipse cx="180" cy="150" rx="128" ry="104" fill={`url(#${id}-halo)`} />
      <path d={strip(150, H, 210, H, 0, END)} className={styles.floorShine} />
      <path d={strip(20, H, 34, H, 0, END)} className={styles.floorShineSoft} />
      <path d={strip(326, H, 340, H, 0, END)} className={styles.floorShineSoft} />

      {/* Steel portal in front */}
      <rect x="0" y="0" width="7" height={H} fill={`url(#${id}-steelV)`} />
      <rect x={W - 7} y="0" width="7" height={H} fill={`url(#${id}-steelV)`} />
      <rect x="0" y="0" width={W} height="9" fill={`url(#${id}-steel)`} />
      {[30, 80, 130, 230, 280, 330].map((x) => <circle key={x} cx={x} cy="4.500" r="1.300" className={styles.bolt} />)}
      {[40, 100, 160, 220, 280].map((y) => <path key={y} d={`M3.500 ${y} h0 M${W - 3.5} ${y} h0`} className={styles.boltDot} />)}
    </g>
  );
}
