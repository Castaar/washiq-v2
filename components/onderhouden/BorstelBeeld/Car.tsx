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
      <linearGradient id={`${id}-top`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#7f8da6" /><stop offset="1" stopColor="#dbe3ef" /></linearGradient>
      <clipPath id={`${id}-glassclip`}><path d={GLASS} /></clipPath>
    </>
  );
}

const CABIN = 'M136 192 C140 168 144 152 153 146 Q180 140 207 146 C216 152 220 168 224 192 Z';
const GLASS = 'M147 186 C149 172 152 162 158 158 Q180 154.5 202 158 C208 162 211 172 213 186 Q180 191 147 186 Z';
const BODY = 'M121 214 C121 200 127 192 140 188 Q180 194 220 188 C233 192 239 200 239 214 L239 238 Q239 250 228 252 H132 Q121 250 121 238 Z';
const FOAM = [[161, 132, 4], [160, 141, 5], [167, 145, 4], [196, 122, 3.5], [199, 130, 4.5], [193, 145, 4.5], [200, 143, 3.5], [140, 188, 4], [146, 190, 3], [217, 189, 4.5], [210, 191, 3], [153, 163, 2.2], [208, 175, 2.4]];
const BEADS = [[132, 222], [144, 219], [152, 199], [169, 200], [188, 199], [204, 200], [214, 220], [227, 223], [136, 229], [222, 230], [158, 176], [199, 180], [176, 184]];

// A car driving away from you, seen from behind and a bit from above
export function Car({ id }: { id: string }) {
  return (
    <g id={`${id}-car`}>
      {[125, 215].map((x) => (
        <g key={x}>
          <rect x={x} y="236" width="20" height="26" rx="5" fill={`url(#${id}-tyre)`} />
          <path d={`M${x + 5} 252 v10 M${x + 10} 252 v10 M${x + 15} 252 v10`} className={styles.tread} />
        </g>
      ))}
      {/* Body, side windows and roof running away from you */}
      <path d="M122 204 L135 140 Q138 124 150 120 Q180 115 210 120 Q222 124 225 140 L238 204 Z" fill={`url(#${id}-top)`} />
      <path d="M126 200 L138 140 Q140 129 148 125 M234 200 L222 140 Q220 129 212 125" className={styles.edgeLight} />
      <path d="M135 147 l-10 -3 q-5 0 -4 5 q1 5 6 5 h7 Z M225 147 l10 -3 q5 0 4 5 q-1 5 -6 5 h-7 Z" className={styles.mirror} />
      <path d="M136 190 L141 146 Q146 124 158 110 L154 147 Q142 156 136 190 Z M224 190 L219 146 Q214 124 202 110 L206 147 Q218 156 224 190 Z" className={styles.sideGlass} />
      <path d="M152 149 L157 111 Q180 104 203 111 L208 149 Q180 142 152 149 Z" fill={`url(#${id}-paint)`} />
      <path d="M159 138 L163 116 Q180 111 197 116 L201 138 Q180 134 159 138 Z" className={styles.sunroof} />
      <path d="M168 136 L171 114 L177 113 L175 135 Z" className={styles.shine} />
      <path d={CABIN} fill={`url(#${id}-paint)`} />
      <path d={CABIN} fill={`url(#${id}-side)`} />
      <path d={GLASS} fill={`url(#${id}-glass)`} />
      <g clipPath={`url(#${id}-glassclip)`}>
        <path d="M157 188 v-9 q0 -5 5 -5 h5 q5 0 5 5 v9 Z M188 188 v-9 q0 -5 5 -5 h5 q5 0 5 5 v9 Z" className={styles.seat} />
        <path d="M160 154 L170 154 L156 192 L144 192 Z M174 154 L177 154 L164 192 L160 192 Z" className={styles.shine} />
      </g>
      <path d="M149 154 Q180 145 211 154 L207 160 Q180 155 153 160 Z" className={styles.spoiler} />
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
      {FOAM.map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} className={styles.foam} />)}
    </g>
  );
}
