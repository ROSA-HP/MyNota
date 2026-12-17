import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const css = readFileSync(resolve(process.cwd(), 'src/styles/index.css'), 'utf8')

function extractVars(selectorPattern: RegExp): Record<string, string> {
  const blockMatch = css.match(selectorPattern)
  expect(blockMatch, `Missing CSS block for ${selectorPattern}`).toBeTruthy()
  const block = blockMatch?.[1] ?? ''
  const vars: Record<string, string> = {}
  const re = /(--[a-z0-9-]+)\s*:\s*([^;]+);/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(block)) !== null) {
    const key = m[1]
    const value = m[2]
    if (key && value) vars[key] = value.trim()
  }
  return vars
}

function token(vars: Record<string, string>, name: string): string {
  const value = vars[name]
  expect(value, `Missing CSS variable ${name}`).toBeDefined()
  return value ?? '#000000'
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').slice(0, 6)
  expect(clean).toMatch(/^[0-9a-f]{6}$/i)
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ]
}

function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = hexToRgb(hex).map((c) => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a: string, b: string): number {
  const l1 = luminance(a)
  const l2 = luminance(b)
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
}

describe('design system theme tokens & contrast', () => {
  const light = extractVars(/:root\s*\{([\s\S]*?)\n\}/)
  const dark = extractVars(/\[data-theme='dark'\]\s*\{([\s\S]*?)\n\}/)

  it('preserves exact light-theme reference values in :root', () => {
    expect(light['--paper']).toBe('#fbf7ee')
    expect(light['--paper-sunken']).toBe('#f2ecdf')
    expect(light['--surface']).toBe('#ffffff')
    expect(light['--surface-muted']).toBe('#f7f3ea')
    expect(light['--ink']).toBe('#121c1b')
    expect(light['--ink-muted']).toBe('#46524f')
    expect(light['--ink-faint']).toBe('#5c6865')
    expect(light['--brand']).toBe('#0f766e')
    expect(light['--brand-hover']).toBe('#115e59')
    expect(light['--danger']).toBe('#c2261d')
    expect(light['--ch-yellow']).toBe('#fde68a')
    expect(light['--ch-coral']).toBe('#ffa38f')
    expect(light['--ch-sky']).toBe('#a5d8ff')
    expect(light['--ch-mint']).toBe('#a7f0cf')
    expect(light['--ch-lavender']).toBe('#c9b8ff')
    expect(light['--ch-pink']).toBe('#fbb0d8')
    expect(light['--ch-orange']).toBe('#fdbe7f')
    expect(light['--ch-lime']).toBe('#d4f59a')
  })

  it('keeps dark-mode ink hierarchy >= 4.5:1 across all surface tiers', () => {
    const surfaces = [
      '--paper-sunken',
      '--paper',
      '--surface',
      '--surface-overlay',
      '--surface-muted',
      '--input-bg',
    ] as const
    const inks = ['--ink', '--ink-muted', '--ink-faint'] as const

    for (const bg of surfaces) {
      for (const fg of inks) {
        const fgHex = token(dark, fg)
        const bgHex = token(dark, bg)
        const ratio = contrast(fgHex, bgHex)
        expect(ratio, `${fg} (${fgHex}) on ${bg} (${bgHex})`).toBeGreaterThanOrEqual(4.5)
      }
    }
  })

  it('keeps dark-mode chrome borders >= 3.0:1 and luminous brand text >= 4.5:1', () => {
    for (const bg of ['--paper', '--surface', '--surface-overlay', '--surface-muted'] as const) {
      expect(contrast(token(dark, '--line'), token(dark, bg)), `--line on ${bg}`).toBeGreaterThanOrEqual(3.0)
    }
    expect(contrast(token(dark, '--brand-ink'), token(dark, '--brand'))).toBeGreaterThanOrEqual(4.5)
    expect(
      contrast(token(dark, '--brand-ink'), token(dark, '--brand-hover')),
    ).toBeGreaterThanOrEqual(4.5)
    expect(contrast(token(dark, '--danger-ink'), token(dark, '--danger'))).toBeGreaterThanOrEqual(
      4.5,
    )
    expect(contrast(token(dark, '--brand'), token(dark, '--paper'))).toBeGreaterThanOrEqual(4.5)
    expect(contrast(token(dark, '--brand'), token(dark, '--surface'))).toBeGreaterThanOrEqual(4.5)
  })

  it('keeps dark-mode --on-color >= 4.5:1 on every chapter highlighter fill', () => {
    const chapters = [
      '--ch-yellow',
      '--ch-coral',
      '--ch-sky',
      '--ch-mint',
      '--ch-lavender',
      '--ch-pink',
      '--ch-orange',
      '--ch-lime',
    ] as const

    const onColor = token(dark, '--on-color')
    for (const ch of chapters) {
      const chHex = token(dark, ch)
      const ratio = contrast(onColor, chHex)
      expect(ratio, `--on-color on ${ch} (${chHex})`).toBeGreaterThanOrEqual(4.5)
    }
  })
})
