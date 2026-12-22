import { useState } from 'react'
import { Node, mergeAttributes } from '@tiptap/core'
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/cn'
import { getStickerDef, STICKER_CATALOG, type StickerDef } from '../stickers/catalog'

export type StickerColor =
  | 'palette'
  | 'ink'
  | 'yellow'
  | 'coral'
  | 'sky'
  | 'mint'
  | 'lavender'
  | 'pink'
  | 'orange'
  | 'lime'

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    mynotaSticker: {
      insertSticker: (
        id: string,
        opts?: { size?: number; color?: StickerColor },
      ) => ReturnType
    }
  }
}

export const STICKER_COLORS: ReadonlyArray<{ id: StickerColor; css: string }> = [
  { id: 'palette', css: 'var(--nb-a, #0f766e)' },
  { id: 'ink', css: 'var(--nb-ink, #121c1b)' },
  { id: 'yellow', css: 'var(--ch-yellow-strong)' },
  { id: 'coral', css: 'var(--ch-coral-strong)' },
  { id: 'sky', css: 'var(--ch-sky-strong)' },
  { id: 'mint', css: 'var(--ch-mint-strong)' },
  { id: 'lavender', css: 'var(--ch-lavender-strong)' },
  { id: 'pink', css: 'var(--ch-pink-strong)' },
  { id: 'orange', css: 'var(--ch-orange-strong)' },
  { id: 'lime', css: 'var(--ch-lime-strong)' },
]

function stickerColorCss(color: string): string {
  return STICKER_COLORS.find((c) => c.id === color)?.css ?? 'var(--nb-a, #0f766e)'
}

export function StickerSvg({
  def,
  sizeEm = 1.5,
  color = 'palette',
  className,
}: {
  def: StickerDef
  sizeEm?: number
  color?: string
  className?: string
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke={stickerColorCss(color)}
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      style={{ width: `${sizeEm}em`, height: `${sizeEm}em` }}
      className={cn('inline-block shrink-0', className)}
    >
      {def.d.map((pathD, i) => (
        <path key={i} d={pathD} />
      ))}
      {def.circles?.map((c, i) => (
        <circle key={`c-${i}`} cx={c.cx} cy={c.cy} r={c.r} />
      ))}
    </svg>
  )
}

function StickerNodeView({ node, selected, editor, updateAttributes }: NodeViewProps) {
  const { i18n } = useTranslation()
  const [menuOpen, setMenuOpen] = useState(false)
  const id = String(node.attrs.id ?? STICKER_CATALOG[0]?.id ?? 'star')
  const rawSize = Number(node.attrs.size ?? 1.5)
  const size = Number.isFinite(rawSize) ? Math.min(3, Math.max(1, rawSize)) : 1.5
  const color = String(node.attrs.color ?? 'palette')
  const def = getStickerDef(id)
  const lang = (i18n.language?.slice(0, 2) || 'en') as 'en' | 'ar' | 'de'
  const label = def.names[lang] ?? def.names.en

  return (
    <NodeViewWrapper
      as="span"
      className="mynota-sticker relative inline-flex align-middle"
      data-sticker-id={def.id}
    >
      <span
        contentEditable={false}
        role="img"
        aria-label={label}
        title={label}
        onClick={() => {
          if (editor.isEditable) setMenuOpen((o) => !o)
        }}
        className={cn(
          'inline-flex items-center justify-center rounded-md p-0.5 transition-transform',
          editor.isEditable && 'cursor-pointer hover:scale-110',
          selected && 'ring-2 ring-brand ring-offset-1',
        )}
      >
        <StickerSvg def={def} sizeEm={size} color={color} />
      </span>

      {menuOpen && editor.isEditable && (
        <span
          contentEditable={false}
          className="absolute bottom-full start-1/2 z-[var(--z-popover,40)] mb-1.5 flex -translate-x-1/2 items-center gap-1 rounded-neo border-2 border-line bg-surface-overlay p-1.5 text-xs text-ink neo-shadow rtl:translate-x-1/2"
        >
          {[1, 1.5, 2, 2.5].map((s) => (
            <button
              key={s}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => updateAttributes({ size: s })}
              className={cn(
                'h-6 cursor-pointer rounded px-1.5 font-mono text-[11px] font-bold',
                Math.abs(size - s) < 0.15
                  ? 'bg-selected text-selected-ink'
                  : 'hover:bg-paper-sunken',
              )}
            >
              {s}×
            </button>
          ))}
          <span aria-hidden className="mx-0.5 h-4 w-px bg-line-subtle" />
          {STICKER_COLORS.slice(0, 6).map((c) => (
            <button
              key={c.id}
              type="button"
              aria-label={c.id}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => updateAttributes({ color: c.id })}
              style={{ backgroundColor: c.css }}
              className={cn(
                'size-4 cursor-pointer rounded-full border',
                color === c.id ? 'border-line ring-2 ring-brand' : 'border-line-soft',
              )}
            />
          ))}
        </span>
      )}
    </NodeViewWrapper>
  )
}

export const StickerNode = Node.create({
  name: 'sticker',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      id: {
        default: 'star',
        parseHTML: (el) => el.getAttribute('data-sticker-id') ?? 'star',
        renderHTML: (attrs) => ({ 'data-sticker-id': String(attrs.id ?? 'star') }),
      },
      size: {
        default: 1.5,
        parseHTML: (el) => {
          const n = Number(el.getAttribute('data-sticker-size') ?? '1.5')
          return Number.isFinite(n) ? Math.min(3, Math.max(1, n)) : 1.5
        },
        renderHTML: (attrs) => ({ 'data-sticker-size': String(attrs.size ?? 1.5) }),
      },
      color: {
        default: 'palette',
        parseHTML: (el) => el.getAttribute('data-sticker-color') ?? 'palette',
        renderHTML: (attrs) => ({ 'data-sticker-color': String(attrs.color ?? 'palette') }),
      },
    }
  },

  parseHTML() {
    return [{ tag: 'span[data-sticker-id]' }]
  },

  renderHTML({ HTMLAttributes }) {
    const id = String(HTMLAttributes['data-sticker-id'] ?? HTMLAttributes.id ?? 'star')
    return ['span', mergeAttributes(HTMLAttributes, { class: 'mynota-sticker', 'data-sticker-id': id })]
  },

  addCommands() {
    return {
      insertSticker:
        (id, opts) =>
        ({ commands }) =>
          commands.insertContent([
            {
              type: this.name,
              attrs: {
                id,
                size: opts?.size ?? 1.5,
                color: opts?.color ?? 'palette',
              },
            },
            { type: 'text', text: ' ' },
          ]),
    }
  },

  addNodeView() {
    return ReactNodeViewRenderer(StickerNodeView)
  },
})
