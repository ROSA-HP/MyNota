import { cn } from '@/lib/cn'
import type { PageRings } from '@/lib/database.types'
import { A4_HEIGHT_PX } from './settings'
import { binderHoleOffsets } from './sheetGeometry'

export type TapePattern = 'solid' | 'stripes' | 'dots' | 'grid'
export type TapePosition = 'top-left' | 'top-right' | 'top-center' | 'bottom-right'

/**
 * Hidden SVG filter definition for hand-drawn border displacement.
 * Applied ONLY to `.mynota-sheet-border-layer` (never to text nodes).
 */
export function SketchFilterDef() {
  return (
    <svg width="0" height="0" aria-hidden className="pointer-events-none absolute">
      <defs>
        <filter id="mynota-sketch-border" x="-2%" y="-2%" width="104%" height="104%">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.03"
            numOctaves="2"
            seed="7"
            result="noise"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="noise"
            scale="2.2"
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
      </defs>
    </svg>
  )
}

/** One punched hole with its ring, drawn in a 34 × 84 tile. */
function BinderRing() {
  return (
    <>
      <circle
        cx="19"
        cy="42"
        r="7"
        fill="var(--paper-sunken, #e7e1d4)"
        stroke="var(--nb-line)"
        strokeWidth="1.5"
      />
      <path
        d="M 2 38 C 2 33, 21 33, 21 40 C 21 46, 2 46, 2 41"
        fill="none"
        stroke="var(--nb-a)"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <path
        d="M 4 38.5 C 4 35, 19 35, 19 40"
        fill="none"
        stroke="var(--nb-on-a)"
        strokeWidth="1"
        strokeLinecap="round"
        opacity="0.55"
      />
    </>
  )
}

/**
 * Decorative binder holes or spiral wire coils along the sheet's inline-start edge (RTL-mirrored).
 */
export function NotebookRingsOverlay({
  rings,
  perSheet = false,
  zoom = 100,
}: {
  rings: PageRings
  /** Sheets mode: the binder holes repeat with every A4 sheet instead of along one long edge. */
  perSheet?: boolean
  zoom?: number
}) {
  if (rings === 'none') return null

  const patternId = rings === 'binder' ? 'nb-rings-binder' : 'nb-rings-spiral'

  if (perSheet && rings === 'binder') {
    const scale = zoom / 100
    return (
      <svg
        aria-hidden="true"
        className="mynota-nb-rings mynota-nb-rings-sheets"
        width="34"
        height="100%"
      >
        <defs>
          <pattern
            id="nb-rings-binder-sheet"
            width="34"
            height={A4_HEIGHT_PX * scale}
            patternUnits="userSpaceOnUse"
          >
            {binderHoleOffsets().map((y) => (
              <g key={y} transform={`translate(0 ${y * scale - 42})`}>
                <BinderRing />
              </g>
            ))}
          </pattern>
        </defs>
        <rect x="0" y="0" width="34" height="100%" fill="url(#nb-rings-binder-sheet)" />
      </svg>
    )
  }

  return (
    <svg
      aria-hidden="true"
      className="mynota-nb-rings"
      width="34"
      height="100%"
      preserveAspectRatio="none"
    >
      <defs>
        {rings === 'binder' ? (
          <pattern id={patternId} width="34" height="84" patternUnits="userSpaceOnUse">
            <BinderRing />
          </pattern>
        ) : (
          <pattern id={patternId} width="34" height="28" patternUnits="userSpaceOnUse">
            <circle cx="22" cy="14" r="3.4" fill="var(--paper-sunken, #e7e1d4)" stroke="var(--nb-line)" strokeWidth="1.2" />
            <path
              d="M 3 10 C 3 6, 23 6, 23 13"
              fill="none"
              stroke="var(--nb-a)"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <path
              d="M 3 17 C 3 21, 23 21, 23 14"
              fill="none"
              stroke="color-mix(in srgb, var(--nb-ink) 55%, var(--nb-a))"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          </pattern>
        )}
      </defs>
      <rect x="0" y="0" width="34" height="100%" fill={`url(#${patternId})`} />
    </svg>
  )
}

const TAPE_POS_CLASS: Record<TapePosition, string> = {
  'top-left': 'top-[-10px] start-5 w-16 -rotate-2 rtl:rotate-2',
  'top-right': 'top-[-10px] end-5 w-16 rotate-2 rtl:-rotate-2',
  'top-center': 'top-[-10px] start-1/2 -translate-x-1/2 rtl:translate-x-1/2 w-20 rotate-1',
  'bottom-right': 'bottom-[-9px] end-5 w-16 -rotate-2 rtl:rotate-2',
}

export function WashiTapeStrip({
  position = 'top-center',
  pattern = 'stripes',
  color,
  className,
}: {
  position?: TapePosition
  pattern?: TapePattern
  color?: string
  className?: string
}) {
  return (
    <span
      aria-hidden="true"
      data-tape-pattern={pattern}
      style={
        color
          ? {
              backgroundColor: `color-mix(in srgb, ${color} 45%, var(--nb-paper, #fff))`,
            }
          : undefined
      }
      className={cn(
        'mynota-washi-tape absolute z-[var(--z-sticky,10)]',
        TAPE_POS_CLASS[position],
        className,
      )}
    />
  )
}

export function PaperclipSvg({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 28 52"
      width="20"
      height="36"
      fill="none"
      className={cn('pointer-events-none absolute -top-4 end-5 z-[var(--z-sticky,10)] rotate-2 rtl:-rotate-2', className)}
    >
      <path
        d="M 10 14 L 10 38 C 10 43.5, 18 43.5, 18 38 L 18 11 C 18 4.5, 7 4.5, 7 11 L 7 35 C 7 39, 13.5 39, 13.5 35 L 13.5 16"
        stroke="var(--nb-a, #0f766e)"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
