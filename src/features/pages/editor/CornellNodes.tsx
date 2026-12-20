import { Node, mergeAttributes } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import {
  NodeViewContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from '@tiptap/react'
import { HelpCircle, Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { PageJsonContent } from '@/lib/database.types'

/** Builds a ready-to-insert Cornell note block template. */
export function buildCornellTemplateNode(dateIso?: string): PageJsonContent {
  return {
    type: 'cornell',
    content: [
      {
        type: 'cornellHeader',
        attrs: {
          subject: '',
          topic: '',
          date: dateIso ?? new Date().toISOString().slice(0, 10),
          className: '',
        },
      },
      {
        type: 'cornellCues',
        content: [
          {
            type: 'paragraph',
            content: [{ type: 'text', marks: [{ type: 'bold' }], text: 'Q: ' }],
          },
        ],
      },
      {
        type: 'cornellNotes',
        content: [{ type: 'paragraph' }],
      },
      {
        type: 'cornellSummary',
        content: [{ type: 'paragraph' }],
      },
    ],
  }
}

function CornellHeaderView({ node, editor, updateAttributes }: NodeViewProps) {
  const { t } = useTranslation()
  const fields: Array<{ key: 'subject' | 'topic' | 'date' | 'className'; label: string }> = [
    { key: 'subject', label: t('pages.cornell.subject') },
    { key: 'topic', label: t('pages.cornell.topic') },
    { key: 'date', label: t('pages.cornell.date') },
    { key: 'className', label: t('pages.cornell.className') },
  ]

  return (
    <NodeViewWrapper
      contentEditable={false}
      data-cornell-header=""
      className="mynota-cornell-header"
    >
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {fields.map((f) => (
          <label key={f.key} className="flex items-center gap-2 text-xs">
            <span className="shrink-0 font-bold text-[var(--nb-a,#0f766e)]">{f.label}:</span>
            <input
              type={f.key === 'date' ? 'date' : 'text'}
              dir="auto"
              readOnly={!editor.isEditable}
              value={String(node.attrs[f.key] ?? '')}
              placeholder="—"
              onChange={(e) => updateAttributes({ [f.key]: e.target.value.slice(0, 100) })}
              className="min-w-0 flex-1 border-b border-[var(--nb-line,#121c1b28)] bg-transparent py-0.5 text-sm text-[var(--nb-ink,#121c1b)] focus:border-[var(--nb-a,#0f766e)] focus:outline-none"
            />
          </label>
        ))}
      </div>
    </NodeViewWrapper>
  )
}

function CornellCuesView({ editor, getPos }: NodeViewProps) {
  const { t } = useTranslation()

  const addQuestionCue = () => {
    const pos = typeof getPos === 'function' ? getPos() : undefined
    if (typeof pos !== 'number') return
    const cueNode = editor.state.doc.nodeAt(pos)
    if (!cueNode) return
    const insertPos = pos + cueNode.nodeSize - 1
    const para = editor.state.schema.nodes.paragraph
    const bold = editor.state.schema.marks.bold
    if (!para) return
    const text = bold
      ? editor.state.schema.text('Q: ', [bold.create()])
      : editor.state.schema.text('Q: ')
    const qPara = para.create(null, text)
    editor.view.dispatch(editor.state.tr.insert(insertPos, qPara))
    editor.commands.focus(insertPos + 4)
  }

  return (
    <NodeViewWrapper data-cornell-cues="" className="mynota-cornell-cues">
      <div
        contentEditable={false}
        className="mb-2 flex items-center justify-between gap-1 text-[11px] font-bold tracking-wide text-[var(--nb-a,#0f766e)] uppercase"
      >
        <span className="inline-flex items-center gap-1">
          <HelpCircle size={12} aria-hidden />
          <span>{t('pages.cornell.cues')}</span>
        </span>
        {editor.isEditable && (
          <button
            type="button"
            onClick={addQuestionCue}
            className="mynota-print-hide inline-flex h-6 cursor-pointer items-center gap-0.5 rounded px-1.5 text-[11px] font-bold hover:bg-black/5"
          >
            <Plus size={11} aria-hidden />
            <span>Q:</span>
          </button>
        )}
      </div>
      <NodeViewContent className="mynota-cornell-cues-body" />
    </NodeViewWrapper>
  )
}

function CornellNotesView() {
  const { t } = useTranslation()
  return (
    <NodeViewWrapper data-cornell-notes="" className="mynota-cornell-notes">
      <div
        contentEditable={false}
        className="mb-2 text-[11px] font-bold tracking-wide text-[var(--nb-a,#0f766e)] uppercase"
      >
        {t('pages.cornell.notes')}
      </div>
      <NodeViewContent className="mynota-cornell-notes-body" />
    </NodeViewWrapper>
  )
}

function CornellSummaryView() {
  const { t } = useTranslation()
  return (
    <NodeViewWrapper data-cornell-summary="" className="mynota-cornell-summary">
      <div
        contentEditable={false}
        className="mb-1.5 text-[11px] font-bold tracking-wide text-[var(--nb-a,#0f766e)] uppercase"
      >
        {t('pages.cornell.summary')}
      </div>
      <NodeViewContent className="mynota-cornell-summary-body" />
    </NodeViewWrapper>
  )
}

export const CornellHeaderNode = Node.create({
  name: 'cornellHeader',
  atom: true,
  selectable: false,
  defining: true,

  addAttributes() {
    return {
      subject: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-subject') ?? '',
        renderHTML: (attrs) => ({ 'data-subject': String(attrs.subject ?? '') }),
      },
      topic: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-topic') ?? '',
        renderHTML: (attrs) => ({ 'data-topic': String(attrs.topic ?? '') }),
      },
      date: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-date') ?? '',
        renderHTML: (attrs) => ({ 'data-date': String(attrs.date ?? '') }),
      },
      className: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-class-name') ?? '',
        renderHTML: (attrs) => ({ 'data-class-name': String(attrs.className ?? '') }),
      },
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-cornell-header]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-cornell-header': '' })]
  },

  addNodeView() {
    return ReactNodeViewRenderer(CornellHeaderView)
  },
})

export const CornellCuesNode = Node.create({
  name: 'cornellCues',
  content: '(paragraph | heading | bulletList | taskList | mathBlock)+',
  isolating: true,
  defining: true,

  parseHTML() {
    return [{ tag: 'div[data-cornell-cues]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-cornell-cues': '' }), 0]
  },

  addNodeView() {
    return ReactNodeViewRenderer(CornellCuesView)
  },
})

export const CornellNotesNode = Node.create({
  name: 'cornellNotes',
  content:
    '(paragraph | heading | bulletList | orderedList | taskList | details | blockquote | codeBlock | horizontalRule | callout | mathBlock | table | columns)+',
  isolating: true,
  defining: true,

  parseHTML() {
    return [{ tag: 'div[data-cornell-notes]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-cornell-notes': '' }), 0]
  },

  addNodeView() {
    return ReactNodeViewRenderer(CornellNotesView)
  },
})

export const CornellSummaryNode = Node.create({
  name: 'cornellSummary',
  content: '(paragraph | bulletList | mathBlock)+',
  isolating: true,
  defining: true,

  parseHTML() {
    return [{ tag: 'div[data-cornell-summary]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-cornell-summary': '' }), 0]
  },

  addNodeView() {
    return ReactNodeViewRenderer(CornellSummaryView)
  },
})

const CORNELL_GUARD_KEY = new PluginKey('mynotaCornellGuard')

export const CornellNode = Node.create({
  name: 'cornell',
  group: 'block',
  content: 'cornellHeader cornellCues cornellNotes cornellSummary',
  isolating: true,
  defining: true,

  parseHTML() {
    return [{ tag: 'div[data-nb-cornell]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, { 'data-nb-cornell': '', class: 'mynota-cornell' }),
      0,
    ]
  },

  addProseMirrorPlugins() {
    return [
      // Enforce max 1 Cornell block per page.
      new Plugin({
        key: CORNELL_GUARD_KEY,
        appendTransaction(transactions, _oldState, newState) {
          if (!transactions.some((tr) => tr.docChanged)) return null
          const positions: Array<{ pos: number; size: number }> = []
          newState.doc.forEach((node, offset) => {
            if (node.type.name === 'cornell') {
              positions.push({ pos: offset, size: node.nodeSize })
            }
          })
          if (positions.length <= 1) return null
          const tr = newState.tr
          for (let i = positions.length - 1; i >= 1; i -= 1) {
            const p = positions[i]
            if (p) tr.delete(p.pos, p.pos + p.size)
          }
          return tr
        },
      }),
    ]
  },
})
