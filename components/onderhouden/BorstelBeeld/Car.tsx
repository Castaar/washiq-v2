import styles from './BorstelBeeld.module.scss';

export const CAR_FLOOR = 262;

// Colours the car needs; rendered once inside the scene's <defs>
export function CarDefs({ id }: { id: string }) {
  return (
    <>
      <linearGradient id={`${id}-paint`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ffffff" /><stop offset="0.3" stopColor="#d5deeb" /><stop offset="0.68" stopColor="#8d9ab0" /><stop offset="1" stopColor="#465065" /></linearGradient>
      <linearGradient id={`${id}-side`}><stop offset="0" stopColor="#050a16" stopOpacity="0.62" /><stop offset="0.2" stopColor="#050a16" stopOpacity="0" /><stop offset="0.8" stopColor="#050a16" stopOpacity="0" /><stop offset="1" stopColor="#050a16" stopOpacity="0.62" /></linearGradient>
      <linearGradient id={`${id}-glass`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#5f79ab" /><stop offset="0.4" stopColor="#1b2740" /><stop offset="1" stopColor="#070c17" /></linearGradient>
      <linearGradient id={`${id}-tail`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ff6a70" /><stop offset="0.5" stopColor="#e3141f" /><stop offset="1" stopColor="#7d0710" /></linearGradient>
      <linearGradient id={`${id}-tyre`}><stop offset="0" stopColor="#020305" /><stop offset="0.5" stopColor="#23272f" /><stop offset="1" stopColor="#020305" /></linearGradient>
      <radialGradient id={`${id}-glow`}><stop offset="0" stopColor="#ff2a36" stopOpacity="0.65" /><stop offset="1" stopColor="#ff2a36" stopOpacity="0" /></radialGradient>
      <clipPath id={`${id}-glassclip`}><path d={GLASS} /></clipPath>
    </>
  );
}

const CABIN = 'M138 192 C143 168 149 152 159 146 Q180 140 201 146 C211 152 217 168 222 192 Z';
const GLASS = 'M149 186 C152 172 157 162 163 158 Q180 155 197 158 C203 162 208 172 211 186 Q180 191 149 186 Z';
const BODY = 'M121 214 C121 200 127 192 140 188 Q180 194 220 188 C233 192 239 200 239 214 L239 238 Q239 250 228 252 H132 Q121 250 121 238 Z';
const FOAM = [[158, 147, 4.5], [165, 144, 5.5], [173, 143, 4], [190, 143, 5], [198, 146, 4], [140, 188, 4], [146, 190, 3], [217, 189, 4.5], [210, 191, 3], [153, 163, 2.2], [208, 175, 2.4]];
const BEADS = [[132, 222], [144, 219], [152, 199], [169, 200], [188, 199], [204, 200], [214, 220], [227, 223], [136, 229], [222, 230], [158, 176], [199, 180], [176, 184]];

// The rear of a car, driving away from you
export function Car({ id, wet }: { id: string; wet: boolean }) {
  return (
    <g id={`${id}-car`}>
      {[125, 215].map((x) => (
        <g key={x}>
          <rect x={x} y="236" width="20" height="26" rx="5" fill={`url(#${id}-tyre)`} />
          <path d={`M${x + 5} 252 v10 M${x + 10} 252 v10 M${x + 15} 252 v10`} className={styles.tread} />
        </g>
      ))}
      <path d="M136 186 l-11 -2.500 q-5 0 -4 6 q1 5 7 5 h8 Z M224 186 l11 -2.500 q5 0 4 6 q-1 5 -7 5 h-8 Z" className={styles.mirror} />
      <path d="M178 144 q1 -7 5 -7.500 l1.500 7.500 Z" className={styles.mirror} />
      <path d={CABIN} fill={`url(#${id}-paint)`} />
      <path d={CABIN} fill={`url(#${id}-side)`} />
      <path d={GLASS} fill={`url(#${id}-glass)`} />
      <g clipPath={`url(#${id}-glassclip)`}>
        <path d="M157 188 v-9 q0 -5 5 -5 h5 q5 0 5 5 v9 Z M188 188 v-9 q0 -5 5 -5 h5 q5 0 5 5 v9 Z" className={styles.seat} />
        <path d="M160 154 L170 154 L156 192 L144 192 Z M174 154 L177 154 L164 192 L160 192 Z" className={styles.shine} />
      </g>
      <path d="M155 154 Q180 145 205 154 L201 160 Q180 155 159 160 Z" className={styles.spoiler} />
      <path d="M172 154.500 h16" className={styles.brakeLight} />
      <path d="M180 188 L200 180" className={styles.wiper} />

      <path d={BODY} fill={`url(#${id}-paint)`} />
      <path d={BODY} fill={`url(#${id}-side)`} />
      <path d="M126 201 Q131 193 142 190.500 Q180 196.500 218 190.500 Q229 193 234 201" className={styles.edgeLight} />
      <path d="M150 196 L153 230 H207 L210 196" className={styles.seam} />
      <path d="M124 231 Q180 235 236 231" className={styles.seam} />

      <ellipse cx="134" cy="208" rx="26" ry="18" fill={`url(#${id}-glow)`} />
      <ellipse cx="226" cy="208" rx="26" ry="18" fill={`url(#${id}-glow)`} />
      <path d="M122.500 206 Q131 200 152 202 H208 Q229 200 237.500 206 L237.500 213 Q226 215 211 210 H149 Q134 215 122.500 213 Z" className={styles.tailHousing} />
      <path d="M124 206.500 Q132 201.500 150 203.500 L148 209 Q135 213.500 124 212 Z M236 206.500 Q228 201.500 210 203.500 L212 209 Q225 213.500 236 212 Z" fill={`url(#${id}-tail)`} />
      <path d="M126 207.500 Q134 204 149 205.500 H211 Q226 204 234 207.500" className={styles.lightLine} />
      <circle cx="180" cy="198.500" r="2.600" className={styles.badge} />

      <path d="M157 214 H203 L200 228 H160 Z" className={styles.recess} />
      <rect x="161" y="216" width="38" height="10" rx="1.500" className={styles.plate} />
      <text x="180" y="223.400" textAnchor="middle" className={styles.plateText}>GLOSIV</text>

      <path d="M123 236 Q180 240 237 236 L235 249 Q233 253 228 253 H132 Q127 253 125 249 Z" className={styles.bumper} />
      <path d="M160 243 H200 L197 254 H163 Z" className={styles.recess} />
      <path d="M169 244 l1 9 M176.500 244 l0.500 9 M183.500 244 l-0.500 9 M191 244 l-1 9" className={styles.fins} />
      <path d="M128 240.500 h11 M221 240.500 h11" className={styles.reflector} />
      <rect x="143" y="245" width="14" height="5.500" rx="2.700" className={styles.exhaust} />
      <rect x="203" y="245" width="14" height="5.500" rx="2.700" className={styles.exhaust} />

      {BEADS.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={i % 3 === 0 ? 1 : 0.7} className={styles.bead} />)}
      {wet && FOAM.map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} className={styles.foam} />)}
    </g>
  );
}
