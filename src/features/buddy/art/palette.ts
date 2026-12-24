/**
 * Nota's seven colours. Shadows and cheeks are these colours made see-through, nothing else is
 * mixed in. The two cover colours are CSS variables, so one Nota can wear another cover.
 */
export const C = {
  ink: '#17211f',
  cream: '#fff4da',
  mist: '#d5dcc4',
  cover: 'var(--nota-cover, #1fae8b)',
  deep: 'var(--nota-deep, #0c6b5e)',
  coral: '#ff6b52',
  gold: '#f8bd3c',
} as const

/** Covers to choose from: MyNota's green, and the warm orange of the first picture. */
export const COVERS = {
  green: { '--nota-cover': '#1fae8b', '--nota-deep': '#0c6b5e' },
  orange: { '--nota-cover': '#ff9f1c', '--nota-deep': '#b85a10' },
} as const

/** Outside lines are clearly heavier than the lines inside. */
export const LINE = { outer: 4.2, inner: 2.6, fine: 1.8 } as const
