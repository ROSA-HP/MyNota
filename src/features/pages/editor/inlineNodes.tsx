import { useState } from 'react'
import { InputRule, Node, mergeAttributes } from '@tiptap/core'
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react'
import { Calendar, FileText, Hash, Network, Sigma, XCircle } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useWorkspace } from '@/features/workspace/workspaceStore'
import type { PageJsonContent, PageRefKind } from '@/lib/database.types'
import { usePagesStore } from '../pagesStore'
import { normalizeTagName, tagColorForName } from './tokens'
import { pageRowDoc } from '../snapshot'

export interface RefCallbacks {
  onOpenRef?: (kind: PageRefKind, id: string, uid?: string) => void
  onOpenTag?: (tagName: string) => void
  onOpenDate?: (iso: string) => void
}

let refCallbacks: RefCallbacks = {}

export function setInlineNodeCallbacks(cbs: RefCallbacks): void {
  refCallbacks = cbs
}

function RefChipView({ node }: NodeViewProps) {
  const { t } = useTranslation()
  const kind = (node.attrs.kind as PageRefKind) || 'page'
  const id = String(node.attrs.id ?? '')
  const uid = String(node.attrs.uid ?? '')
  const cachedLabel = String(node.attrs.label ?? '')

  const pages = usePagesStore((s) => s.pages)
  const nodes = useWorkspace((s) => s.nodes)
  const pagesStatus = usePagesStore((s) => s.status)
  const wsStatus = useWorkspace((s) => s.status)

  const [hovered, setHovered] = useState(false)

  let displayLabel = cachedLabel || t('pages.untitled')
  let isMissing = false
  let previewText = ''

  if (kind === 'page') {
    const page = pages[id]
    if (page) {
      displayLabel = page.title.trim() || t('pages.untitled')
      previewText = page.body_text.split('\n').filter(Boolean).slice(0, 2).join(' · ').slice(0, 140)
    } else if (pagesStatus === 'ready') {
      isMissing = true
    }
  } else if (kind === 'heading') {
    const page = pages[id]
    if (page) {
      const heading = page.outline.find((h) => h.uid === uid)
      if (heading) {
        displayLabel = `${page.title.trim() || t('pages.untitled')} › ${heading.text}`
        previewText = page.body_text.split('\n').filter(Boolean).slice(0, 2).join(' · ').slice(0, 140)
      } else {
        isMissing = true
      }
    } else if (pagesStatus === 'ready') {
      isMissing = true
    }
  } else if (kind === 'equation') {
    const page = pages[id]
    if (page) {
      let foundLatex: string | null = null
      let foundNum: number | null = null
      let eqCounter = 0
      const walk = (n: PageJsonContent | undefined): void => {
        if (!n) return
        if (n.type === 'mathBlock') {
          if (n.attrs?.label) eqCounter += 1
          if (n.attrs?.uid === uid) {
            foundLatex = String(n.attrs?.latex ?? '').trim()
            foundNum = n.attrs?.label ? eqCounter : null
          }
        }
        if (Array.isArray(n.content)) {
          for (const child of n.content) walk(child)
        }
      }
      walk(pageRowDoc(page) ?? undefined)
      if (foundLatex !== null) {
        const prefix = foundNum !== null ? `(${foundNum}) ` : ''
        const pageTitle = page.title.trim() || t('pages.untitled')
        displayLabel = `${prefix}${foundLatex || t('pages.math.emptyPlaceholder')}`.slice(0, 64)
        previewText = `${pageTitle} · ${foundLatex}`.slice(0, 140)
      } else {
        isMissing = true
      }
    } else if (pagesStatus === 'ready') {
      isMissing = true
    }
  } else if (kind === 'node') {
    const mapNode = nodes[id]
    if (mapNode) {
      displayLabel = mapNode.title.trim() || t('pages.untitled')
      previewText = mapNode.summary.slice(0, 140)
    } else if (wsStatus === 'ready') {
      isMissing = true
    }
  }

  const Icon = isMissing
    ? XCircle
    : kind === 'node'
      ? Network
      : kind === 'heading'
        ? Hash
        : kind === 'equation'
          ? Sigma
          : FileText

  return (
    <NodeViewWrapper
      as="span"
      className="relative inline-flex align-baseline"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <button
        type="button"
        contentEditable={false}
        dir="auto"
        onClick={(e) => {
          e.preventDefault()
          e.stopPropagation()
          if (!isMissing && id) refCallbacks.onOpenRef?.(kind, id, uid || undefined)
        }}
        className={
          isMissing
            ? 'mynota-ref-chip mynota-ref-missing'
            : 'mynota-ref-chip'
        }
        title={isMissing ? t('pages.ref.missingHint') : displayLabel}
      >
        <Icon size={12} aria-hidden className="shrink-0 opacity-75" />
        <span className="truncate max-w-[220px]">
          {isMissing ? `${displayLabel} (${t('pages.ref.missing')})` : displayLabel}
        </span>
      </button>
      {hovered && !isMissing && (
        <span
          role="tooltip"
          contentEditable={false}
          className="pointer-events-none absolute bottom-full start-0 z-[var(--z-popover,40)] mb-1.5 hidden w-60 rounded-neo border-2 border-line bg-surface-overlay p-2.5 text-start text-xs text-ink neo-shadow sm:block"
        >
          <span dir="auto" className="block truncate font-bold">
            {displayLabel}
          </span>
          {previewText && (
            <span dir="auto" className="mt-1 line-clamp-2 block font-normal text-ink-muted">
              {previewText}
            </span>
          )}
        </span>
      )}
    </NodeViewWrapper>
  )
}

function TagChipView({ node }: NodeViewProps) {
  const name = normalizeTagName(String(node.attrs.name ?? ''))
  const color = tagColorForName(name)
  return (
    <NodeViewWrapper as="span" className="inline-flex align-baseline">
      <button
        type="button"
        contentEditable={false}
        dir="auto"
        data-tag-color={color}
        onClick={(e) => {
          e.preventDefault()
          e.stopPropagation()
          if (name) refCallbacks.onOpenTag?.(name)
        }}
        className="mynota-tag-chip"
      >
        <span aria-hidden className="opacity-70">
          ##
        </span>
        <span>{name}</span>
      </button>
    </NodeViewWrapper>
  )
}

function DateChipView({ node }: NodeViewProps) {
  const { t, i18n } = useTranslation()
  const iso = String(node.attrs.iso ?? '')
  let label = iso
  try {
    const parsed = new Date(`${iso}T12:00:00`)
    if (!Number.isNaN(parsed.getTime())) {
      label = new Intl.DateTimeFormat(i18n.language || undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      }).format(parsed)
    }
  } catch {
    /* keep iso */
  }
  return (
    <NodeViewWrapper as="span" className="inline-flex align-baseline">
      <button
        type="button"
        contentEditable={false}
        onClick={(e) => {
          e.preventDefault()
          e.stopPropagation()
          if (iso) refCallbacks.onOpenDate?.(iso)
        }}
        title={t('pages.daily.openDay')}
        className="mynota-date-chip cursor-pointer hover:underline"
      >
        <Calendar size={12} aria-hidden className="shrink-0 opacity-75" />
        <span>{label}</span>
      </button>
    </NodeViewWrapper>
  )
}

/**
 * Inline atom node `ref` linking to a page, heading (by uid), or map node.
 */
export const RefNode = Node.create({
  name: 'ref',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      kind: { default: 'page' },
      id: { default: '' },
      uid: { default: '' },
      label: { default: '' },
    }
  },

  parseHTML() {
    return [{ tag: 'span[data-ref-kind]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'span',
      mergeAttributes(HTMLAttributes, {
        'data-ref-kind': HTMLAttributes.kind,
        'data-ref-id': HTMLAttributes.id,
        'data-ref-uid': HTMLAttributes.uid || '',
        'data-ref-label': HTMLAttributes.label || '',
        class: 'mynota-ref-chip',
      }),
      String(HTMLAttributes.label || ''),
    ]
  },

  addNodeView() {
    return ReactNodeViewRenderer(RefChipView)
  },
})

/**
 * Inline atom node `tag` created via `##word` (Arabic-aware lowercase name).
 */
export const TagNode = Node.create({
  name: 'tag',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      name: {
        default: '',
        parseHTML: (el) => normalizeTagName(el.getAttribute('data-tag-name') ?? ''),
        renderHTML: (attrs) => ({ 'data-tag-name': normalizeTagName(String(attrs.name ?? '')) }),
      },
    }
  },

  parseHTML() {
    return [{ tag: 'span[data-tag-name]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'span',
      mergeAttributes(HTMLAttributes, { class: 'mynota-tag-chip' }),
      `##${String(HTMLAttributes.name ?? '')}`,
    ]
  },

  addInputRules() {
    return [
      new InputRule({
        find: /(?:^|\s)##([^\s#.,;:!?()[\]{}]+)\s$/,
        handler: ({ state, range, match }) => {
          // Never convert inside code blocks.
          if (state.selection.$from.parent.type.name === 'codeBlock') return
          const raw = match[1] ?? ''
          const name = normalizeTagName(raw)
          if (!name) return
          const full = match[0] ?? ''
          const leadingSpace = full.startsWith(' ') ? 1 : 0
          const start = range.from + leadingSpace
          const node = this.type.create({ name })
          state.tr.replaceWith(start, range.to, [node, state.schema.text(' ')])
        },
      }),
    ]
  },

  addNodeView() {
    return ReactNodeViewRenderer(TagChipView)
  },
})

/**
 * Inline atom node `date` inserted via `/date`.
 */
export const DateNode = Node.create({
  name: 'date',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      iso: {
        default: () => new Date().toISOString().slice(0, 10),
        parseHTML: (el) => el.getAttribute('data-date-iso') ?? '',
        renderHTML: (attrs) => ({ 'data-date-iso': String(attrs.iso ?? '') }),
      },
    }
  },

  parseHTML() {
    return [{ tag: 'span[data-date-iso]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'span',
      mergeAttributes(HTMLAttributes, { class: 'mynota-date-chip' }),
      String(HTMLAttributes.iso ?? ''),
    ]
  },

  addNodeView() {
    return ReactNodeViewRenderer(DateChipView)
  },
})
