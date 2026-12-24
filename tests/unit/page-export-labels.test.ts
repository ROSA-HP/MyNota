import { describe, expect, it } from 'vitest'
import '@/lib/i18n'
import type { PageJsonContent } from '@/lib/database.types'
import { withLabelTexts } from '@/features/pages/export/pageExport'
import { toMarkdown } from '@/features/pages/markdown'

describe('labels of a picture in Markdown', () => {
  const doc: PageJsonContent = { type: 'doc', content: [{ type: 'image', attrs: { uid: 'i1', caption: 'A cell' } }] }
  const label = (id: string, text: string) => ({ id, x: 0.5, y: 0.5, tx: 0.8, ty: 0.2, style: 'pin', text })
  it('writes them under the picture', () => {
    const md = toMarkdown(withLabelTexts(doc, { i1: { labels: [label('a', 'Nucleus'), label('b', 'Membrane')], covers: [] } }))
    expect(md).toBe('![A cell](image)\n\n*A cell*\n\nDiagram with labels: 1 Nucleus, 2 Membrane')
  })
  it('changes nothing without labels', () => {
    expect(withLabelTexts(doc, null)).toBe(doc)
    expect(toMarkdown(withLabelTexts(doc, { i1: { labels: [], covers: [] } }))).toBe('![A cell](image)\n\n*A cell*')
  })
})
