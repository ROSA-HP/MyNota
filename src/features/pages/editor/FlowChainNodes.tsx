import { mergeAttributes, Node } from '@tiptap/core'
import {
  NodeViewContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from '@tiptap/react'
import { ArrowDown, ArrowRight, Hash, Plus, RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/cn'
import type { PageJsonContent } from '@/lib/database.types'

export type FlowDirection = 'row' | 'column'
export type FlowArrowStyle = 'straight' | 'curved' | 'doodle'

export interface FlowChainAttrs {
  direction: FlowDirection
  arrow: FlowArrowStyle
  cycle: boolean
  numbered: boolean
  color: string
}

export function buildFlowChainNode(
  steps: string[],
  opts?: Partial<FlowChainAttrs>,
): PageJsonContent {
  const list = steps.length ? steps : ['Step 1', 'Step 2']
  return {
    type: 'flowChain',
    attrs: {
      direction: opts?.direction ?? 'row',
      arrow: opts?.arrow ?? 'straight',
      cycle: opts?.cycle ?? false,
      numbered: opts?.numbered ?? false,
      color: opts?.color ?? 'palette',
    },
    content: list.map((label) => ({
      type: 'flowStep',
      content: label ? [{ type: 'text', text: label }] : [],
    })),
  }
}

function FlowStepView({ node }: NodeViewProps) {
  const uid = typeof node.attrs?.uid === 'string' ? node.attrs.uid : undefined
  return (
    <NodeViewWrapper as="span" className="mynota-flow-step" data-uid={uid}>
      <NodeViewContent as="div" className="mynota-flow-step-content inline" />
    </NodeViewWrapper>
  )
}

function FlowChainView({ node, updateAttributes, editor, getPos }: NodeViewProps) {
  const { t } = useTranslation()
  const direction = (node.attrs.direction === 'column' ? 'column' : 'row') as FlowDirection
  const arrow = (
    node.attrs.arrow === 'curved' || node.attrs.arrow === 'doodle'
      ? node.attrs.arrow
      : 'straight'
  ) as FlowArrowStyle
  const cycle = Boolean(node.attrs.cycle)
  const numbered = Boolean(node.attrs.numbered)
  const color = typeof node.attrs.color === 'string' ? node.attrs.color : 'palette'
  const uid = typeof node.attrs.uid === 'string' ? node.attrs.uid : undefined

  const accentStyle =
    color && color !== 'palette'
      ? ({ '--flow-accent': `var(--${color})` } as React.CSSProperties)
      : undefined

  const addStep = () => {
    const pos = typeof getPos === 'function' ? getPos() : undefined
    if (typeof pos !== 'number' || !editor.isEditable) return
    const insertAt = pos + node.nodeSize - 1
    const stepType = editor.state.schema.nodes.flowStep
    if (!stepType) return
    const stepNode = stepType.create(null, editor.state.schema.text('Step'))
    editor.view.dispatch(editor.state.tr.insert(insertAt, stepNode))
  }

  return (
    <NodeViewWrapper
      className="mynota-flow-chain group"
      data-flow-dir={direction}
      data-flow-arrow={arrow}
      data-flow-numbered={numbered ? 'true' : 'false'}
      data-uid={uid}
      style={accentStyle}
    >
      {editor.isEditable && (
        <div
          contentEditable={false}
          className="mynota-flow-bar mynota-print-hide mb-2 flex flex-wrap items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 max-sm:opacity-100"
        >
          <button
            type="button"
            title={t(direction === 'row' ? 'pages.flow.column' : 'pages.flow.row')}
            onClick={() => updateAttributes({ direction: direction === 'row' ? 'column' : 'row' })}
            className="inline-flex h-6 cursor-pointer items-center gap-1 rounded border border-line-soft bg-surface px-1.5 text-[11px] font-bold text-ink hover:bg-paper-sunken"
          >
            {direction === 'row' ? (
              <ArrowDown size={11} aria-hidden />
            ) : (
              <ArrowRight size={11} className="rtl:-scale-x-100" aria-hidden />
            )}
            <span>{t(direction === 'row' ? 'pages.flow.column' : 'pages.flow.row')}</span>
          </button>
          <button
            type="button"
            title={t('pages.flow.arrowStyle')}
            onClick={() => {
              const next: FlowArrowStyle =
                arrow === 'straight' ? 'curved' : arrow === 'curved' ? 'doodle' : 'straight'
              updateAttributes({ arrow: next })
            }}
            className="inline-flex h-6 cursor-pointer items-center rounded border border-line-soft bg-surface px-1.5 text-[11px] font-bold text-ink hover:bg-paper-sunken"
          >
            {t(`pages.flow.arrows.${arrow}`)}
          </button>
          <button
            type="button"
            aria-pressed={numbered}
            title={t('pages.flow.numbered')}
            onClick={() => updateAttributes({ numbered: !numbered })}
            className={cn(
              'inline-flex h-6 cursor-pointer items-center gap-0.5 rounded border px-1.5 text-[11px] font-bold',
              numbered
                ? 'border-line bg-selected text-selected-ink'
                : 'border-line-soft bg-surface text-ink hover:bg-paper-sunken',
            )}
          >
            <Hash size={11} aria-hidden />
          </button>
          <button
            type="button"
            aria-pressed={cycle}
            title={t('pages.flow.cycle')}
            onClick={() => updateAttributes({ cycle: !cycle })}
            className={cn(
              'inline-flex h-6 cursor-pointer items-center gap-0.5 rounded border px-1.5 text-[11px] font-bold',
              cycle
                ? 'border-line bg-selected text-selected-ink'
                : 'border-line-soft bg-surface text-ink hover:bg-paper-sunken',
            )}
          >
            <RefreshCw size={11} aria-hidden />
          </button>
          <button
            type="button"
            title={t('pages.flow.addStep')}
            onClick={addStep}
            className="inline-flex h-6 cursor-pointer items-center gap-0.5 rounded border border-line-soft bg-surface px-1.5 text-[11px] font-bold text-ink hover:bg-paper-sunken"
          >
            <Plus size={11} aria-hidden />
            <span>{t('pages.flow.addStep')}</span>
          </button>
        </div>
      )}

      <NodeViewContent className="mynota-flow-steps" />

      {cycle && (
        <div contentEditable={false} className="mynota-flow-cycle-return" aria-hidden="true">
          <svg viewBox="0 0 240 22" className="h-5 w-full overflow-visible">
            <path
              d="M 225 2 C 225 18, 15 18, 15 4"
              fill="none"
              stroke="var(--flow-accent, var(--nb-a, #0f766e))"
              strokeWidth="2"
              strokeDasharray={arrow === 'doodle' ? '6 4' : undefined}
              strokeLinecap="round"
            />
            <path
              d="M 10 9 L 15 3 L 20 9"
              fill="none"
              stroke="var(--flow-accent, var(--nb-a, #0f766e))"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      )}
    </NodeViewWrapper>
  )
}

export const FlowStepNode = Node.create({
  name: 'flowStep',
  content: 'inline*',
  isolating: true,
  defining: true,
  selectable: false,

  addAttributes() {
    return {
      uid: {
        default: null,
        parseHTML: (el) => el.getAttribute('data-uid'),
        renderHTML: (attrs) => (attrs.uid ? { 'data-uid': String(attrs.uid) } : {}),
      },
    }
  },

  parseHTML() {
    return [{ tag: 'span[data-type="flow-step"]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes, { 'data-type': 'flow-step', class: 'mynota-flow-step' }), 0]
  },

  addNodeView() {
    return ReactNodeViewRenderer(FlowStepView)
  },
})

export const FlowChainNode = Node.create({
  name: 'flowChain',
  group: 'block',
  content: 'flowStep+',
  isolating: true,
  defining: true,

  addAttributes() {
    return {
      direction: {
        default: 'row',
        parseHTML: (el) => el.getAttribute('data-flow-dir') ?? 'row',
        renderHTML: (attrs) => ({ 'data-flow-dir': String(attrs.direction ?? 'row') }),
      },
      arrow: {
        default: 'straight',
        parseHTML: (el) => el.getAttribute('data-flow-arrow') ?? 'straight',
        renderHTML: (attrs) => ({ 'data-flow-arrow': String(attrs.arrow ?? 'straight') }),
      },
      cycle: {
        default: false,
        parseHTML: (el) => el.getAttribute('data-flow-cycle') === 'true',
        renderHTML: (attrs) => (attrs.cycle ? { 'data-flow-cycle': 'true' } : {}),
      },
      numbered: {
        default: false,
        parseHTML: (el) => el.getAttribute('data-flow-numbered') === 'true',
        renderHTML: (attrs) => (attrs.numbered ? { 'data-flow-numbered': 'true' } : {}),
      },
      color: {
        default: 'palette',
        parseHTML: (el) => el.getAttribute('data-flow-color') ?? 'palette',
        renderHTML: (attrs) => ({ 'data-flow-color': String(attrs.color ?? 'palette') }),
      },
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-type="flow-chain"]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'flow-chain', class: 'mynota-flow-chain' }), 0]
  },

  addNodeView() {
    return ReactNodeViewRenderer(FlowChainView)
  },
})
