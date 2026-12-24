import type { SVGProps } from 'react'

/**
 * The parts of Nota that change with the viewing angle are lists of shapes instead of markup:
 * React draws them once, and afterwards the painter only exchanges their numbers. Both use the
 * same drawing functions, so the model sheet and the moving figure can never drift apart.
 */
export interface Shape {
  d: string
  fill?: string
  stroke?: string
  width?: number
  opacity?: number
  /** A transform of this shape alone. */
  at?: string
  cap?: 'butt'
}
/** A named group. A drawing function returns the same parts with as many shapes for any angle. */
export interface Part {
  name: string
  shapes: Shape[]
  show?: boolean
  at?: string
}

export function attributes(s: Shape): SVGProps<SVGPathElement> {
  return {
    d: s.d,
    fill: s.fill ?? 'none',
    stroke: s.stroke,
    strokeWidth: s.width,
    opacity: s.opacity,
    transform: s.at,
    strokeLinecap: s.cap ?? 'round',
    strokeLinejoin: 'round',
  }
}

export function Parts({ parts }: { parts: Part[] }) {
  return parts.map((p) => (
    <g
      key={p.name}
      data-part={p.name}
      transform={p.at}
      display={p.show === false ? 'none' : undefined}
    >
      {p.shapes.map((s, i) => (
        <path key={i} {...attributes(s)} />
      ))}
    </g>
  ))
}

export const disc = (x: number, y: number, r: number) =>
  `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`
