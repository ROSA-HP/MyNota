import { describe, expect, it } from 'vitest'
import { Editor } from '@tiptap/core'
import {
  moveBlockDown,
  moveBlockUp,
  moveDoneTodosToBottom,
  toggleTodoChecked,
} from '@/features/pages/editor/blockCommands'
import { createBasePageExtensions } from '@/features/pages/editor/extensions'
import { findInTextNormalized } from '@/features/pages/editor/findMatch'
import { convertPlainMarkdownPaste, sanitizePastedHtml } from '@/features/pages/editor/paste'
import { createSlashRegistry } from '@/features/pages/editor/slashRegistry'
import { normalizeTagName, tagColorForName } from '@/features/pages/editor/tokens'
import { validateSafeUrl } from '@/features/pages/editor/url'
import {
  diffPageRefs,
  extractBacklinkSnippets,
  extractOutline,
  extractPageRefs,
  extractPageTagOccurrences,
} from '@/features/pages/snapshot'
import type { PageJsonContent } from '@/lib/database.types'

function makeEditor(content: PageJsonContent) {
  return new Editor({
    extensions: createBasePageExtensions({ withNodeViews: false }),
    content,
  })
}

describe('slashRegistry', () => {
  it('supports registering, removing, and filtering with Arabic & German keywords', () => {
    const reg = createSlashRegistry()
    reg.register({
      id: 'callout',
      group: 'insert',
      icon: 'MessageSquare',
      labelKey: 'pages.slash.callout',
      hintKey: 'pages.slash.calloutHint',
      keywords: {
        en: ['box', 'note'],
        ar: ['صندوق', 'ملاحظة'],
        de: ['kasten', 'hinweis'],
      },
      run: () => undefined,
    })
    reg.register({
      id: 'todo',
      group: 'lists',
      icon: 'CheckSquare',
      labelKey: 'pages.slash.todo',
      hintKey: 'pages.slash.todoHint',
      keywords: {
        en: ['task', 'checkbox'],
        ar: ['مهمة'],
        de: ['aufgabe'],
      },
      run: () => undefined,
    })

    // Arabic & German matching (including normalization: ة -> ه).
    expect(reg.filter('ملاحظه', null).map((i) => i.id)).toEqual(['callout'])
    expect(reg.filter('kasten', null).map((i) => i.id)).toEqual(['callout'])
    expect(reg.filter('aufgabe', null).map((i) => i.id)).toEqual(['todo'])

    // Recent items rise to the top.
    expect(reg.filter('', null, ['todo']).map((i) => i.id)).toEqual(['todo', 'callout'])

    // Remove works cleanly.
    reg.unregister('callout')
    expect(reg.getAll().map((i) => i.id)).toEqual(['todo'])
  })
})

describe('ref & tag extraction and backlinks diff', () => {
  const sampleDoc: PageJsonContent = {
    type: 'doc',
    content: [
      {
        type: 'heading',
        attrs: { level: 4, uid: 'h-4' },
        content: [{ type: 'text', text: 'Deep Section' }],
      },
      {
        type: 'paragraph',
        attrs: { uid: 'p-1' },
        content: [
          { type: 'text', text: 'See ' },
          { type: 'ref', attrs: { kind: 'page', id: 'page-a', uid: '', label: 'Optics' } },
          { type: 'text', text: ' and ' },
          { type: 'tag', attrs: { name: 'biology' } },
        ],
      },
      {
        type: 'bulletList',
        content: [
          {
            type: 'listItem',
            content: [
              {
                type: 'paragraph',
                attrs: { uid: 'p-nested' },
                content: [
                  {
                    type: 'ref',
                    attrs: { kind: 'heading', id: 'page-b', uid: 'h-2', label: 'Intro › Waves' },
                  },
                  { type: 'text', text: ' and ' },
                  { type: 'ref', attrs: { kind: 'node', id: 'node-1', uid: '', label: 'Snell Law' } },
                ],
              },
            ],
          },
        ],
      },
    ],
  }

  it('extracts level 4 headings in outline', () => {
    expect(extractOutline(sampleDoc)).toEqual([{ uid: 'h-4', level: 4, text: 'Deep Section' }])
  })

  it('extracts nested refs and computes minimal diff on save', () => {
    const refs = extractPageRefs(sampleDoc)
    expect(refs).toHaveLength(3)

    const updated = [
      { target_kind: 'page' as const, target_id: 'page-a', target_uid: '' },
      { target_kind: 'node' as const, target_id: 'node-2', target_uid: '' },
    ]
    const diff = diffPageRefs(refs, updated)
    expect(diff.toAdd).toEqual([{ target_kind: 'node', target_id: 'node-2', target_uid: '' }])
    expect(diff.toRemove).toHaveLength(2)
  })

  it('extracts backlink snippets and tag occurrences', () => {
    const snippets = extractBacklinkSnippets(sampleDoc, 'page', 'page-a')
    expect(snippets).toEqual([{ blockUid: 'p-1', snippet: 'See Optics and ##biology' }])

    const tags = extractPageTagOccurrences(sampleDoc, 'Biology')
    expect(tags).toEqual([
      { name: 'biology', blockUid: 'p-1', snippet: 'See Optics and ##biology' },
    ])
  })

  it('normalizes Arabic tags and hashes deterministically to chapter colors', () => {
    expect(normalizeTagName('##الأَحْيَاء!')).toBe('الأحياء')
    expect(tagColorForName('biology')).toBe(tagColorForName('BIOLOGY'))
  })
})

describe('findInTextNormalized', () => {
  it('matches Arabic variants and German ß with exact UTF-16 offsets', () => {
    const text = 'شرح التّنفُّس الخلوي في الخلية'
    const hits = findInTextNormalized(text, 'التنفس')
    expect(hits).toHaveLength(1)
    expect(text.slice(hits[0]?.from, hits[0]?.to)).toBe('التّنفُّس')

    const de = 'Die Größe ist wichtig'
    const deHits = findInTextNormalized(de, 'grosse')
    expect(deHits).toHaveLength(1)
    expect(de.slice(deHits[0]?.from, deHits[0]?.to)).toBe('Größe')
  })
})

describe('validateSafeUrl', () => {
  it('allows http, https, mailto and rejects unsafe schemes', () => {
    expect(validateSafeUrl('https://example.com')).toBe('https://example.com/')
    expect(validateSafeUrl('http://example.com/a')).toBe('http://example.com/a')
    expect(validateSafeUrl('mailto:student@example.com')).toBe('mailto:student@example.com')
    expect(validateSafeUrl('javascript:alert(1)')).toBeNull()
    expect(validateSafeUrl('data:text/html,<script>alert(1)</script>')).toBeNull()
    expect(validateSafeUrl('   ')).toBeNull()
  })
})

describe('editor commands & token marks', () => {
  it('moves blocks up/down, toggles to-do, sorts done items, and stores highlight/textColor as tokens', () => {
    const editor = makeEditor({
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'First' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'Second' }] },
        {
          type: 'taskList',
          content: [
            { type: 'taskItem', attrs: { checked: true }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Done task' }] }] },
            { type: 'taskItem', attrs: { checked: false }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Open task' }] }] },
          ],
        },
      ],
    })

    const docJson = () => editor.getJSON() as PageJsonContent

    // Move "First" down.
    editor.commands.setTextSelection(2)
    expect(moveBlockDown(editor)).toBe(true)
    expect(docJson().content?.[0]?.content?.[0]?.text).toBe('Second')
    expect(docJson().content?.[1]?.content?.[0]?.text).toBe('First')
    expect(moveBlockUp(editor)).toBe(true)
    expect(docJson().content?.[0]?.content?.[0]?.text).toBe('First')

    // Apply token-based highlight and textColor marks.
    editor.commands.setTextSelection({ from: 1, to: 6 })
    editor.commands.setHighlight({ color: 'mint', style: 'marker' })
    editor.commands.setTextColor('ink-blue')
    const marks = docJson().content?.[0]?.content?.[0]?.marks ?? []
    expect(marks).toContainEqual({ type: 'highlight', attrs: { color: 'mint', style: 'marker' } })
    expect(marks).toContainEqual({ type: 'textColor', attrs: { ink: 'ink-blue' } })

    // Move done tasks to bottom.
    expect(moveDoneTodosToBottom(editor)).toBe(true)
    const tasks = docJson().content?.[2]?.content ?? []
    expect(tasks[0]?.attrs?.checked).toBe(false)
    expect(tasks[1]?.attrs?.checked).toBe(true)

    // Toggle first task item checked.
    let openPos = -1
    editor.state.doc.descendants((node, pos) => {
      if (node.isText && node.text === 'Open task') {
        openPos = pos + 1
        return false
      }
      return true
    })
    expect(openPos).toBeGreaterThan(0)
    editor.commands.setTextSelection(openPos)
    expect(toggleTodoChecked(editor)).toBe(true)
    expect(docJson().content?.[2]?.content?.[0]?.attrs?.checked).toBe(true)

    editor.destroy()
  })
})

describe('paste conversion', () => {
  it('strips foreign styles/fonts/scripts and unsafe links while preserving structure', () => {
    const html =
      '<div style="font-family: Comic Sans; color: red;"><script>evil()</script><h2>Title</h2><p><span style="font-weight:700">Bold</span> and <a href="javascript:alert(1)">bad</a> and <a href="https://example.com">ok</a></p></div>'
    const cleaned = sanitizePastedHtml(html)
    expect(cleaned).not.toContain('style=')
    expect(cleaned).not.toContain('<script')
    expect(cleaned).not.toContain('javascript:')
    expect(cleaned).toContain('<h2>Title</h2>')
    expect(cleaned).toContain('<strong>Bold</strong>')
    expect(cleaned).toContain('rel="noopener noreferrer"')
  })

  it('converts plain Markdown lines to lists, headings, and code blocks', () => {
    const md = `# Overview\n- First item\n- Second **bold** item\n\n1. Step one\n2. Step two`
    const json = convertPlainMarkdownPaste(md)
    expect(json?.type).toBe('doc')
    expect(json?.content?.map((n) => n.type)).toEqual(['heading', 'bulletList', 'orderedList'])
  })
})
