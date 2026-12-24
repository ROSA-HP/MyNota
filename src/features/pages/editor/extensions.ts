import { Extension } from '@tiptap/core'
import { Plugin } from '@tiptap/pm/state'
import { ReactNodeViewRenderer, getSchema, type Extensions } from '@tiptap/react'
import CharacterCount from '@tiptap/extension-character-count'
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight'
import Collaboration, { isChangeOrigin } from '@tiptap/extension-collaboration'
import { Details, DetailsContent, DetailsSummary } from '@tiptap/extension-details'
import Placeholder from '@tiptap/extension-placeholder'
import Subscript from '@tiptap/extension-subscript'
import Superscript from '@tiptap/extension-superscript'
import TableOfContents, { type TableOfContentData } from '@tiptap/extension-table-of-contents'
import TaskItem from '@tiptap/extension-task-item'
import TaskList from '@tiptap/extension-task-list'
import UniqueID from '@tiptap/extension-unique-id'
import StarterKit from '@tiptap/starter-kit'
import { createLowlight } from 'lowlight'
import bash from 'highlight.js/lib/languages/bash'
import c from 'highlight.js/lib/languages/c'
import cpp from 'highlight.js/lib/languages/cpp'
import javascript from 'highlight.js/lib/languages/javascript'
import json from 'highlight.js/lib/languages/json'
import python from 'highlight.js/lib/languages/python'
import sql from 'highlight.js/lib/languages/sql'
import typescript from 'highlight.js/lib/languages/typescript'
import type * as Y from 'yjs'
import { CalloutNode } from './CalloutNode'
import { CodeBlockView } from './CodeBlockView'
import { ColumnNode, ColumnsNode } from './ColumnsNodes'
import {
  CornellCuesNode,
  CornellHeaderNode,
  CornellNode,
  CornellNotesNode,
  CornellSummaryNode,
} from './CornellNodes'
import { EditorShortcutsExtension, getShortcutHandlers } from './editorShortcuts'
import { FindInPageExtension, type FindState } from './findExtension'
import { FlowChainNode, FlowStepNode } from './FlowChainNodes'
import { AlignExtension, FontFamilyMark, FontSizeMark } from './formattingExtensions'
import { NotebookDivider, NotebookHeading } from './HeadingAndDividerNodes'
import { DateNode, RefNode, TagNode } from './inlineNodes'
import { HighlightMark, TextColorMark } from './marks'
import { MathBlockNode, MathInlineNode } from './MathNodes'
import { PasteExtension } from './pasteExtension'
import { SmartSymbolsExtension } from './smartSymbols'
import { StickerNode } from './StickerNode'
import {
  RemNoteTypingExtension,
  remnoteTypingEnabledGetter,
} from '../shortcuts/remnoteTyping'
import {
  ShortcutRegistryExtension,
  shortcutOverridesGetter,
} from '../shortcuts/ShortcutExtension'
import type { ShortcutOverrides } from '../shortcuts/registry'
import { DrawingNode } from '../ink/DrawingNode'
import { ImageNode } from '../media/ImageNode'
import { ChartNode } from '../chart/ChartNode'
import { SourceAttributesExtension } from '../build/sourceAttributes'
import { CardSyntaxExtension, setCardSyntaxEnabledGetter } from '../cards/cardSyntax'
import { MapEmbedNode } from '../bridge/MapEmbedNode'
import { MapLinkDecorationsExtension } from '../bridge/mapLinkDecorations'
import { PageCursorsExtension } from '../live/pageCursors'
import {
  DateSuggestionExtension,
  EmojiSuggestionExtension,
  RefSuggestionExtension,
  SlashSuggestionExtension,
} from './suggestionExtensions'
import {
  NotebookTable,
  NotebookTableCell,
  NotebookTableHeader,
  NotebookTableRow,
} from './TableNodes'
import { validateSafeUrl } from './url'

const lowlight = createLowlight()
lowlight.register('javascript', javascript)
lowlight.register('js', javascript)
lowlight.register('typescript', typescript)
lowlight.register('ts', typescript)
lowlight.register('python', python)
lowlight.register('py', python)
lowlight.register('c', c)
lowlight.register('cpp', cpp)
lowlight.register('sql', sql)
lowlight.register('json', json)
lowlight.register('bash', bash)
lowlight.register('sh', bash)

const BLOCK_TYPES = [
  'paragraph',
  'heading',
  'bulletList',
  'orderedList',
  'listItem',
  'taskList',
  'taskItem',
  'blockquote',
  'codeBlock',
  'details',
  'callout',
  'mathBlock',
  'table',
  'columns',
  'cornell',
  'flowChain',
  'drawing',
  'image',
  'chart',
  'mapEmbed',
]

const CustomCodeBlock = CodeBlockLowlight.extend({
  addNodeView() {
    return ReactNodeViewRenderer(CodeBlockView)
  },
})

export function createBasePageExtensions(opts?: {
  withNodeViews?: boolean
  /** A view of someone's text that must never write to the shared document by itself. */
  passive?: boolean
}): Extensions {
  const withViews = opts?.withNodeViews ?? true
  const passive = opts?.passive ?? false
  return [
    StarterKit.configure({
      undoRedo: false,
      ...(passive ? { trailingNode: false as const } : {}),
      heading: false,
      paragraph: {
        HTMLAttributes: { dir: 'auto' },
      },
      bulletList: {
        keepMarks: true,
        keepAttributes: false,
        HTMLAttributes: { dir: 'auto' },
      },
      orderedList: {
        keepMarks: true,
        keepAttributes: false,
        HTMLAttributes: { dir: 'auto' },
      },
      listItem: {
        HTMLAttributes: { dir: 'auto' },
      },
      blockquote: {
        HTMLAttributes: { dir: 'auto' },
      },
      codeBlock: false,
      horizontalRule: false,
      code: {},
      link: {
        openOnClick: false,
        autolink: true,
        isAllowedUri: (url) => Boolean(validateSafeUrl(url)),
        HTMLAttributes: {
          rel: 'noopener noreferrer',
          target: '_blank',
        },
      },
    }),
    withViews
      ? CustomCodeBlock.configure({
          lowlight,
          defaultLanguage: null,
        })
      : CodeBlockLowlight.configure({
          lowlight,
          defaultLanguage: null,
        }),
    TaskList.configure({
      HTMLAttributes: { dir: 'auto' },
    }),
    TaskItem.configure({
      nested: true,
      HTMLAttributes: { dir: 'auto' },
    }),
    Details.configure({
      persist: true,
      openWithoutDelay: true,
      HTMLAttributes: { class: 'mynota-toggle', dir: 'auto' },
    }),
    DetailsSummary.configure({
      HTMLAttributes: { dir: 'auto' },
    }),
    DetailsContent.configure({
      HTMLAttributes: { dir: 'auto' },
    }),
    NotebookHeading.configure({
      levels: [1, 2, 3, 4],
      HTMLAttributes: { dir: 'auto' },
    }),
    NotebookDivider,
    HighlightMark,
    TextColorMark,
    FontSizeMark,
    FontFamilyMark,
    AlignExtension,
    SourceAttributesExtension,
    Subscript,
    Superscript,
    RefNode,
    TagNode,
    DateNode,
    StickerNode,
    CalloutNode,
    MathInlineNode,
    MathBlockNode,
    NotebookTable,
    NotebookTableRow,
    NotebookTableCell,
    NotebookTableHeader,
    ColumnsNode,
    ColumnNode,
    CornellNode,
    CornellHeaderNode,
    CornellCuesNode,
    CornellNotesNode,
    CornellSummaryNode,
    FlowChainNode,
    FlowStepNode,
    DrawingNode,
    ImageNode,
    ChartNode,
    MapEmbedNode,
    CharacterCount,
    UniqueID.configure({
      attributeName: 'uid',
      types: BLOCK_TYPES,
      generateID: () => crypto.randomUUID(),
      filterTransaction: (tr) => !isChangeOrigin(tr),
      updateDocument: !passive,
    }),
  ]
}

export function getPageSchema() {
  return getSchema(createBasePageExtensions({ withNodeViews: false }))
}

/** A live, read-only view of one card: follows the shared text, writes nothing. */
export function createCardViewExtensions(fragment: Y.XmlFragment): Extensions {
  return [
    ...createBasePageExtensions({ passive: true }),
    CardSyntaxExtension,
    Collaboration.configure({ fragment }),
  ]
}

/** Refuses edits that would push a text card past its limit; deleting always works. */
function charLimitExtension(limit: number, onLimit?: () => void): Extension {
  return Extension.create({
    name: 'cardCharLimit',
    addProseMirrorPlugins() {
      return [
        new Plugin({
          filterTransaction: (tr) => {
            if (!tr.docChanged || isChangeOrigin(tr)) return true
            const next = tr.doc.textContent.length
            if (next <= limit || next <= tr.before.textContent.length) return true
            onLimit?.()
            return false
          },
        }),
      ]
    },
  })
}

let tocCallbacks: {
  scrollParent?: () => HTMLElement | Window
  onTocUpdate?: (data: TableOfContentData) => void
} = {}

export function setTocCallbacks(next: {
  scrollParent?: () => HTMLElement | Window
  onTocUpdate?: (data: TableOfContentData) => void
}): void {
  tocCallbacks = next
}

let smartSymbolSettingsGetter: () => { smartSymbols: boolean; arrowFlip: 'auto' | 'off' } = () => ({
  smartSymbols: true,
  arrowFlip: 'auto',
})

export function setSmartSymbolSettingsGetter(
  fn: () => { smartSymbols: boolean; arrowFlip: 'auto' | 'off' },
): void {
  smartSymbolSettingsGetter = fn
}

export { setCardSyntaxEnabledGetter }

export function createPageEditorExtensions(options: {
  pageId?: string
  fragment?: Y.XmlFragment | null
  yDoc?: Y.Doc | null
  placeholder?: string
  scrollParent?: () => HTMLElement | Window
  onTocUpdate?: (data: TableOfContentData) => void
  onFindStateChange?: (state: FindState) => void
  getSmartSymbolSettings?: () => { smartSymbols: boolean; arrowFlip: 'auto' | 'off' }
  getShortcutOverrides?: () => ShortcutOverrides
  isRemnoteTypingEnabled?: () => boolean
  onOpenEmojiPicker?: () => void
  onOpenRefPicker?: () => void
  charLimit?: number
  onCharLimit?: () => void
}): Extensions {
  const extensions = createBasePageExtensions({ withNodeViews: true })

  extensions.push(
    ShortcutRegistryExtension.configure({
      getOverrides: () => options.getShortcutOverrides?.() ?? shortcutOverridesGetter(),
      getContext: () => getShortcutHandlers(),
    }),
    EditorShortcutsExtension,
    RemNoteTypingExtension.configure({
      isEnabled: () => options.isRemnoteTypingEnabled?.() ?? remnoteTypingEnabledGetter(),
      onOpenEmoji: options.onOpenEmojiPicker,
      onOpenRef: options.onOpenRefPicker,
    }),
    PasteExtension,
    MapLinkDecorationsExtension,
    SmartSymbolsExtension.configure({
      getSettings: () => options.getSmartSymbolSettings?.() ?? smartSymbolSettingsGetter(),
    }),
    CardSyntaxExtension,
    SlashSuggestionExtension,
    EmojiSuggestionExtension,
    RefSuggestionExtension,
    DateSuggestionExtension,
    FindInPageExtension.configure({
      onStateChange: options.onFindStateChange,
    }),
    TableOfContents.configure({
      anchorTypes: ['heading'],
      getId: (text) => text.toLowerCase().replace(/\s+/g, '-').slice(0, 64),
      scrollParent: () => options.scrollParent?.() ?? tocCallbacks.scrollParent?.() ?? window,
      onUpdate: (data) => {
        queueMicrotask(() => {
          if (options.onTocUpdate) options.onTocUpdate(data)
          else tocCallbacks.onTocUpdate?.(data)
        })
      },
    }),
  )

  if (options.charLimit) extensions.push(charLimitExtension(options.charLimit, options.onCharLimit))
  if (options.fragment) {
    extensions.push(
      Collaboration.configure({
        fragment: options.fragment,
      }),
    )
    if (options.pageId && options.yDoc) {
      extensions.push(
        PageCursorsExtension.configure({
          pageId: options.pageId,
          yDoc: options.yDoc,
          fragment: options.fragment,
        }),
      )
    }
  }
  if (options.placeholder) {
    extensions.push(
      Placeholder.configure({
        placeholder: options.placeholder,
      }),
    )
  }
  return extensions
}
