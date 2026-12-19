import { describe, expect, it } from 'vitest'
import {
  buildPageSnapshot,
  countWords,
  extractBodyText,
  extractOutline,
  hasMeaningfulContent,
  snapshotFingerprint,
} from '@/features/pages/snapshot'
import { MAX_PAGE_BODY_CHARS } from '@/features/pages/types'
import type { PageJsonContent } from '@/lib/database.types'

describe('pages snapshot helpers', () => {
  it('extracts outline headings H1-H3 with uids, body text, and multilingual word count', () => {
    const doc: PageJsonContent = {
      type: 'doc',
      content: [
        {
          type: 'heading',
          attrs: { level: 1, uid: 'h1-id' },
          content: [{ type: 'text', text: 'Thermodynamics' }],
        },
        {
          type: 'paragraph',
          attrs: { uid: 'p1-id' },
          content: [{ type: 'text', text: 'Energy cannot be created.' }],
        },
        {
          type: 'heading',
          attrs: { level: 2, uid: 'h2-id' },
          content: [{ type: 'text', text: 'القانون الأول' }],
        },
      ],
    }

    expect(extractOutline(doc)).toEqual([
      { uid: 'h1-id', level: 1, text: 'Thermodynamics' },
      { uid: 'h2-id', level: 2, text: 'القانون الأول' },
    ])
    const body = extractBodyText(doc)
    expect(body).toBe('Thermodynamics\nEnergy cannot be created.\nالقانون الأول')
    expect(countWords(body)).toBe(7)
    expect(hasMeaningfulContent(doc)).toBe(true)
  })

  it('caps body_text at 300,000 characters and detects unchanged snapshots', () => {
    const longText = 'word '.repeat(75_000)
    const doc: PageJsonContent = {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: longText }] }],
    }
    const snap = buildPageSnapshot({ id: 'p1', title: 'Large', contentJson: doc })
    expect(snap.body_text.length).toBeLessThanOrEqual(MAX_PAGE_BODY_CHARS)
    expect(snapshotFingerprint(snap)).toBe(snapshotFingerprint({ ...snap }))
    expect(hasMeaningfulContent({ type: 'doc', content: [{ type: 'paragraph' }] })).toBe(false)
  })
})
