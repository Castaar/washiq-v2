import styles from './BorstelBeeld.module.scss';

const r = (n: number) => Math.round(n * 100) / 100;

export function RollDefs({ id }: { id: string }) {
  return (
    <>
      {/* Light from one side, dark underneath, and a thin line of reflected light at the edge */}
      <linearGradient id={`${id}-round`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#020716" stopOpacity="0.7" /><stop offset="0.16" stopColor="#020716" stopOpacity="0.2" />
        <stop offset="0.32" stopColor="#fff" stopOpacity="0.42" /><stop offset="0.5" stopColor="#fff" stopOpacity="0.04" />
        <stop offset="0.86" stopColor="#020716" stopOpacity="0.72" /><stop offset="1" stopColor="#5f7fc4" stopOpacity="0.45" />
      </linearGradient>
      <pattern id={`${id}-strands`} width="9" height="14" patternUnits="userSpaceOnUse">
        <path d="M1 0 q1.500 3 0.500 6 M4 5 q1.500 3 0.500 6 M7.500 1 q1.200 3 0.300 6" className={styles.strandLight} />
        <path d="M2.600 7 q1.500 3 0.500 6 M6 0 q1.200 3 0.400 5 M8.500 8 q1 3 0.200 5" className={styles.strandDark} />
      </pattern>
    </>
  );
}

// A round brush built from rings of textile. Drawn along the x-axis from 0 to length; the caller turns it into place.
// bend: how far each ring curves at the start and at the end, which is what makes it look round.
export function Roll({ id, clip, length, from, to, bend }: { id: string; clip: string; length: number; from: number; to: number; bend: [number, number] }) {
  const count = Math.max(4, Math.round(length / 7.5));
  const step = length / count;
  const radius = (x: number) => from + ((to - from) * x) / length;
  const curve = (x: number) => bend[0] + ((bend[1] - bend[0]) * x) / length;
  const rings = Array.from({ length: count }, (_, i) => {
    const a = i * step;
    const b = a + step;
    const ra = radius(a) * 0.93;
    const rb = radius(b) * 0.93;
    const top = radius(a + step / 2) * 1.05;
    const side = `Q${r(a + step * 0.15)} ${r(-top)} ${r(a + step / 2)} ${r(-top)} Q${r(b - step * 0.15)} ${r(-top)} ${r(b)} ${r(-rb)}`;
    const back = `Q${r(b - step * 0.15)} ${r(top)} ${r(a + step / 2)} ${r(top)} Q${r(a + step * 0.15)} ${r(top)} ${r(a)} ${r(ra)}`;
    return {
      outline: `M${r(a)} ${r(-ra)} ${side} Q${r(b + curve(b) * 2)} 0 ${r(b)} ${r(rb)} ${back} Q${r(a + curve(a) * 2)} 0 ${r(a)} ${r(-ra)} Z`,
      seam: `M${r(b)} ${r(-rb)} Q${r(b + curve(b) * 2)} 0 ${r(b)} ${r(rb)}`,
    };
  });
  const body = rings.map((ring) => ring.outline).join(' ');
  const big = Math.max(from, to) + 16;
  return (
    <g>
      <clipPath id={clip}><path d={body} /></clipPath>
      <path d={body} className={styles.fringe} />
      <path d={body} className={styles.core} />
      <g clipPath={`url(#${clip})`}>
        <rect x="-16" y={r(-big)} width={r(length + 32)} height={r(big * 2)} fill={`url(#${id}-strands)`} className={styles.roll} />
        <path d={rings.slice(0, -1).map((ring) => ring.seam).join(' ')} className={styles.ringSeam} />
      </g>
      <path d={body} fill={`url(#${id}-round)`} className={styles.shade} />
    </g>
  );
}
