import { C, LINE } from './palette'

const UPPER =
  'M-12-6C-15 1-19 9-18 19C-8 22 18 22 33 19C35 11 29 5 20 3C14 1.5 10-2 9-7C4-10-7-10-12-6Z'
const SOLE =
  'M-19 16C-6 19 20 19 35 15.5C38.5 17 38.5 26 34.5 27.5C18 29.5-6 29.5-18 28C-22.5 26-22.5 18-19 16Z'
const CAP = 'M20 3C30 4.5 35.5 11 34 17.5C28 18.8 21 19 15.5 19C13.5 12 15 6 20 3Z'

/** A chunky sneaker, toe to the right; the ankle is the origin and the ground is at y = 28. */
export function Shoe() {
  return (
    <g data-part="sneaker" strokeLinejoin="round" strokeLinecap="round">
      <g data-part="outline" fill={C.ink} stroke={C.ink} strokeWidth={LINE.outer * 1.6}>
        <path d={UPPER} />
        <path d={SOLE} />
        <path d="M1-6C2-15 10-18 13-13C14-9 12-5 10-1Z" />
      </g>
      <path
        data-part="tongue"
        d="M1-6C2-15 10-18 13-13C14-9 12-5 10-1Z"
        fill={C.cream}
        stroke={C.ink}
        strokeWidth={LINE.fine}
      />
      <path data-part="upper" d={UPPER} fill={C.coral} />
      <path
        data-part="shade"
        d="M-18 19C-19 9-15 1-12-6C-10-8-7-8.8-5-9C-9 1-9 9-4 14C2 18 12 17.5 16 20C6 21.4-8 21.4-18 19Z"
        fill={C.ink}
        opacity={0.2}
      />
      <path
        data-part="heel"
        d="M-14.5-1C-18 6-19 12-18.3 18.5C-14.5 19.4-11.5 19.6-9.5 19.6C-9 12-10 5-14.5-1Z"
        fill={C.gold}
        stroke={C.ink}
        strokeWidth={LINE.fine}
      />
      <path data-part="toe-cap" d={CAP} fill={C.cream} stroke={C.ink} strokeWidth={LINE.inner} />
      <path
        data-part="toe-light"
        d="M23 7C26.5 8 28.5 9.8 29.5 12"
        fill="none"
        stroke={C.mist}
        strokeWidth={2.4}
      />
      <g data-part="laces" fill="none">
        <path d="M3-2.5L12-5.5M4.5 3.5L15 0.5M7 9.5L17 6" stroke={C.ink} strokeWidth={5.6} />
        <path d="M3-2.5L12-5.5M4.5 3.5L15 0.5M7 9.5L17 6" stroke={C.cream} strokeWidth={2.9} />
      </g>
      <path data-part="sole" d={SOLE} fill={C.cream} />
      <path
        data-part="sole-shade"
        d="M-20.5 24.5C-6 26.5 20 26.5 37 23.5C36.8 25.5 36 27 34.5 27.5C18 29.5-6 29.5-18 28C-19.5 27.4-20.3 26-20.5 24.5Z"
        fill={C.mist}
      />
      <path
        data-part="sole-line"
        d="M-19 16C-6 19 20 19 35 15.5"
        fill="none"
        stroke={C.ink}
        strokeWidth={LINE.inner}
      />
      <path
        d="M23 21L23 24.5M28 20.7L28 24.2M-8 21.3L-8 24.8M-13 20.8L-13 24.3"
        fill="none"
        stroke={C.ink}
        strokeWidth={LINE.fine}
      />
    </g>
  )
}
