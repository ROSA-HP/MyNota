import { C, LINE } from './palette'
import { BUILD, frame, type Phase } from './phases'

const ink = { stroke: C.ink, strokeLinejoin: 'round', strokeLinecap: 'round' } as const

/** Phase 1: two leaves on a stalk. */
export function Sprout({ x, y }: { x: number; y: number }) {
  return (
    <g data-part="sprout" transform={`translate(${x} ${y})`} {...ink}>
      <path d="M0 4C-2-6 2-14 1-24" fill="none" strokeWidth={9} />
      <path d="M0 4C-2-6 2-14 1-24" fill="none" stroke={C.deep} strokeWidth={3.8} />
      <path
        d="M1-21C-4-37-20-42-33-36C-31-23-15-14 1-21Z"
        fill={C.cover}
        strokeWidth={LINE.outer}
      />
      <path d="M1-22C3-41 18-50 33-46C34-31 19-18 1-22Z" fill={C.cover} strokeWidth={LINE.outer} />
      <path
        d="M1-21C-9-22-20-26-33-36C-31-23-15-14 1-21ZM1-22C12-26 24-34 33-46C34-31 19-18 1-22Z"
        fill={C.ink}
        stroke="none"
        opacity={0.2}
      />
      <path
        d="M-5-24C-13-27-19-30-24-33M7-26C15-31 21-36 26-41"
        fill="none"
        strokeWidth={LINE.fine}
      />
    </g>
  )
}

/** Phase 3: round glasses, in the face's own coordinates. */
export function Glasses() {
  return (
    <g data-part="glasses" fill="none" {...ink}>
      <path d="M-43-3C-50-5-55-6-60-6M37-5C41-6 44-7 47-8M0-6C1-10 3-10 4-7" strokeWidth={7.6} />
      <path
        d="M-43-3C-50-5-55-6-60-6M37-5C41-6 44-7 47-8M0-6C1-10 3-10 4-7"
        stroke={C.gold}
        strokeWidth={3}
      />
      <circle cx={-20.5} cy={0.5} r={26} strokeWidth={8} />
      <circle cx={-20.5} cy={0.5} r={26} stroke={C.gold} strokeWidth={3.4} />
      <circle cx={20.5} cy={-2} r={23.5} strokeWidth={8} />
      <circle cx={20.5} cy={-2} r={23.5} stroke={C.gold} strokeWidth={3.4} />
    </g>
  )
}

/** A stubby pencil, point down-right; its middle is the origin. */
export function Pencil() {
  return (
    <g data-part="pencil" {...ink}>
      <path
        d="M-32-6L18-6L33 0L18 6L-32 6C-35 3-35-3-32-6Z"
        fill={C.ink}
        strokeWidth={LINE.outer * 1.8}
      />
      <path d="M-22-6L18-6L18 6L-22 6Z" fill={C.gold} stroke="none" />
      <path d="M-22 1.5L18 1.5L18 6L-22 6Z" fill={C.ink} stroke="none" opacity={0.2} />
      <path d="M18-6L33 0L18 6C20 3 16 2 18 0C20-2 16-3 18-6Z" fill={C.cream} stroke="none" />
      <path d="M27-2.5L33 0L27 2.5Z" fill={C.ink} stroke="none" />
      <path d="M-28-6L-22-6L-22 6L-28 6Z" fill={C.mist} stroke="none" />
      <path d="M-28-6L-32-6C-35-3-35 3-32 6L-28 6Z" fill={C.coral} stroke="none" />
      <path
        d="M-22-6L-22 6M-28-6L-28 6M18-6C16-3 20-2 18 0C16 2 20 3 18 6"
        fill="none"
        strokeWidth={LINE.fine}
      />
    </g>
  )
}

/** Phase 4: graduation cap, sitting on the page block. */
export function GradCap({ x, y }: { x: number; y: number }) {
  return (
    <g data-part="graduation-cap" transform={`translate(${x} ${y}) rotate(-6)`} {...ink}>
      <path
        d="M-33-12C-34 0-33 8-31 12C-14 20 16 20 33 11C35 6 35-2 33-13Z"
        fill={C.deep}
        strokeWidth={LINE.outer}
      />
      <path
        d="M-31 5C-12 14 16 13 34 4C34.5 7 34 9 33 11C16 20-14 20-31 12Z"
        fill={C.gold}
        stroke="none"
      />
      <path d="M-32 5C-12 14 16 13 34 4" fill="none" strokeWidth={LINE.fine} />
      <path
        d="M0-41C22-35 44-28 62-20C44-11 22-4 2 1C-20-5-42-12-61-21C-42-29-20-36 0-41Z"
        fill={C.cover}
        strokeWidth={LINE.outer}
      />
      <path
        d="M-61-21C-42-17-20-11 2-6C22-10 44-15 62-20C44-11 22-4 2 1C-20-5-42-12-61-21Z"
        fill={C.ink}
        stroke="none"
        opacity={0.22}
      />
      <path
        d="M-28-24C-18-28-8-31 0-33"
        fill="none"
        stroke={C.cream}
        strokeWidth={3.4}
        opacity={0.9}
      />
      <path d="M1-21C20-20 36-17 47-13C50-5 50 4 49 11" fill="none" strokeWidth={6.4} />
      <path
        d="M1-21C20-20 36-17 47-13C50-5 50 4 49 11"
        fill="none"
        stroke={C.gold}
        strokeWidth={2.6}
      />
      <path
        d="M45 9C47 7 51 7 53 9C54 17 56 24 57 31C51 34 46 34 41 31C43 24 44 17 45 9Z"
        fill={C.gold}
        strokeWidth={LINE.inner}
      />
      <path d="M44.5 14L53.7 14M48 19L47 31M51 19L52 31" fill="none" strokeWidth={LINE.fine} />
      <ellipse cx={1} cy={-21.5} rx={4.5} ry={2.8} fill={C.gold} strokeWidth={LINE.fine} />
    </g>
  )
}

/** Phase 4: a long striped scarf around the lower part of the book. */
export function Scarf({ phase }: { phase: Phase }) {
  const { l, r } = frame(BUILD[phase])
  const d = BUILD[phase].d
  const a = l - d - 7
  const z = r + 6
  const loop = `M${a} -31C${a + d * 0.6} -21 ${l + 10} -17 ${l + 40} -17C${z - 40} -17 ${z - 14} -21 ${z} -28C${z + 3} -20 ${z + 2} -11 ${z - 3} -7C${z - 30} 4 ${l + 20} 6 ${a + d * 0.6} -2C${a + 6} -6 ${a - 3} -14 ${a} -31Z`
  const tail = `M${l - 2} -4C${l - 14} 6 ${l - 34} 8 ${l - 52} 2C${l - 60} -1 ${l - 66} -2 ${l - 72} 1L${l - 77} 20C${l - 66} 22 ${l - 58} 25 ${l - 44} 26C${l - 24} 27 ${l - 4} 22 ${l + 14} 6Z`
  return (
    <g data-part="scarf" {...ink}>
      <g data-part="scarf-tail">
        <path d={tail} fill={C.coral} strokeWidth={LINE.outer} />
        <path
          d={`M${l - 24} 6C${l - 27} 13 ${l - 28} 19 ${l - 28} 26M${l - 36} 6C${l - 39} 13 ${l - 40} 19 ${l - 40} 26M${l - 57} 1C${l - 60} 8 ${l - 62} 15 ${l - 63} 21`}
          fill="none"
          stroke={C.cream}
          strokeWidth={5}
          strokeLinecap="butt"
        />
        <path d={tail} fill="none" strokeWidth={LINE.inner} />
        <path
          d={`M${l - 72} 1L${l - 80} 0M${l - 73.5} 7L${l - 82} 7M${l - 75} 13.5L${l - 84} 14M${l - 77} 20L${l - 85} 21`}
          fill="none"
          strokeWidth={LINE.inner + 0.8}
        />
      </g>
      <path d={loop} fill={C.coral} strokeWidth={LINE.outer} />
      <path
        d={`M${a - 1} -17C${a + d * 0.5} -7 ${l + 10} -6 ${l + 40} -6C${z - 34} -6 ${z - 14} -11 ${z + 1} -18C${z + 1} -12 ${z} -9 ${z - 3} -7C${z - 30} 4 ${l + 20} 6 ${a + d * 0.6} -2C${a + 6} -6 ${a} -10 ${a - 1} -17Z`}
        fill={C.ink}
        stroke="none"
        opacity={0.2}
      />
      <path
        d={`M${l + 28} -17L${l + 26} 1.5M${l + 40} -16.5L${l + 39} 2M${r - 24} -19L${r - 23} -0.5M${l - d * 0.5} -22L${l - d * 0.44} -2.5`}
        fill="none"
        stroke={C.cream}
        strokeWidth={5}
        strokeLinecap="butt"
      />
      <path d={loop} fill="none" strokeWidth={LINE.inner} />
    </g>
  )
}

/** Phase 5: a short cape behind the book, open like two wings. */
export function Cape({ phase }: { phase: Phase }) {
  const { l, r } = frame(BUILD[phase])
  const { h, d } = BUILD[phase]
  const a = l - d
  const cape = `M${a + 6} ${-h * 0.93}C${a - 14} ${-h * 0.7} ${a - 26} ${-h * 0.32} ${a - 42} -4C${a - 30} -7 ${a - 22} -5 ${a - 15} 3C${a - 6} -5 ${a + 8} -5 ${a + 17} 7C${a + 40} -2 ${r - 36} -2 ${r - 14} 5C${r - 5} -5 ${r + 7} -7 ${r + 16} 0C${r + 23} -8 ${r + 32} -11 ${r + 43} -9C${r + 27} ${-h * 0.36} ${r + 15} ${-h * 0.72} ${r - 6} ${-h * 0.95}Z`
  return (
    <g data-part="cape" {...ink}>
      <path d={cape} fill={C.coral} strokeWidth={LINE.outer * 1.5} />
      <path
        d={`M${a + 6} ${-h * 0.9}C${a - 6} ${-h * 0.6} ${a - 10} ${-h * 0.3} ${a - 15} 3C${a - 6} -5 ${a + 8} -5 ${a + 17} 7L${a + 17} ${-h * 0.8}ZM${r - 6} ${-h * 0.95}C${r + 6} ${-h * 0.6} ${r + 11} ${-h * 0.3} ${r + 16} 0C${r + 7} -7 ${r - 5} -5 ${r - 14} 5Z`}
        fill={C.ink}
        stroke="none"
        opacity={0.25}
      />
      <path
        d={`M${a - 15} 3C${a - 12} ${-h * 0.2} ${a - 9} ${-h * 0.35} ${a - 4} ${-h * 0.5}M${r + 16} 0C${r + 13} ${-h * 0.2} ${r + 10} ${-h * 0.36} ${r + 5} ${-h * 0.52}`}
        fill="none"
        strokeWidth={LINE.inner}
      />
    </g>
  )
}

/** Phase 5: the star on its forehead and the crown-like clasp. */
export function StarClasp({ x, y }: { x: number; y: number }) {
  return (
    <g data-part="star" transform={`translate(${x} ${y})`} {...ink}>
      <path
        d="M0-20C2.5-11 5-7.5 15-6C7-1 5 3 7.5 12C1 7-3 7-9 12C-7 3-9-1-16-6C-6-7.5-3-11 0-20Z"
        fill={C.gold}
        strokeWidth={LINE.outer}
      />
      <path d="M-1.5-12C-2.5-8-4-5.5-7.5-4.3" fill="none" stroke={C.cream} strokeWidth={2.6} />
    </g>
  )
}

/** Phase 5: letters of the app's three languages, floating around the book. */
export function FloatingLetters() {
  const letters: Array<[name: string, d: string, x: number, y: number, turn: number]> = [
    ['a', 'M-9 11C-5 2-2-6 0-12C3-5 6 3 9 11M-5.5 4C-1 3 2 3 6 4', -104, -232, -14],
    ['ba', 'M-13-4C-14 5-7 8 1 8C9 8 14 4 12-4M0 15L0.5 15', 86, -246, 10],
    [
      'ae',
      'M8 10C8 3 8-2 7-6C3-9-7-7-8 2C-8 11 3 12 7 4M-4-15L-3.5-15M4.5-15.5L5-15.5',
      -132,
      -176,
      -8,
    ],
  ]
  return (
    <g data-part="floating-letters" fill="none" strokeLinecap="round" strokeLinejoin="round">
      {letters.map(([name, d, x, y, turn]) => (
        <g key={name} data-letter={name} transform={`translate(${x} ${y}) rotate(${turn})`}>
          <path d={d} stroke={C.ink} strokeWidth={11} />
          <path d={d} stroke={C.gold} strokeWidth={4.8} />
        </g>
      ))}
    </g>
  )
}

/** Back cover: a small mind map whose middle is a star. It has no letters, so it can be mirrored. */
export function Emblem({ x, y }: { x: number; y: number }) {
  return (
    <g data-part="emblem" transform={`translate(${x} ${y})`} {...ink}>
      <path
        d="M0 0C-9-9-16-15-24-19M0 0C9-10 15-17 23-23M0 0C-9 9-14 16-19 25M0 0C10 7 17 12 26 17"
        fill="none"
        strokeWidth={LINE.inner}
      />
      {[
        [-25, -20],
        [24, -24],
        [-20, 26],
        [27, 17],
      ].map(([cx, cy]) => (
        <circle key={cx} cx={cx} cy={cy} r={5.5} fill={C.cream} strokeWidth={LINE.inner} />
      ))}
      <path
        d="M0-18C2.4-9 5-6 14-5C7 0 5 3 7 12C1 7-3 7-8 12C-6 3-8 0-15-5C-6-6-3-9 0-18Z"
        fill={C.gold}
        strokeWidth={LINE.inner}
      />
    </g>
  )
}
