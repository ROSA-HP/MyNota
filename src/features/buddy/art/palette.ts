/**
 * Nota's seven colours. Shadows and cheeks are these colours made see-through, nothing else is
 * mixed in. The covers are MyNota's green.
 */
export const C = {
  ink: '#17211f',
  cream: '#fff4da',
  mist: '#d5dcc4',
  cover: '#1fae8b',
  deep: '#0c6b5e',
  coral: '#ff6b52',
  gold: '#f8bd3c',
} as const

/** Outside lines are clearly heavier than the lines inside. */
export const LINE = { outer: 4.2, inner: 2.6, fine: 1.8 } as const
