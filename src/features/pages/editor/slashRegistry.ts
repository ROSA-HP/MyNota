import { EMPTY_CHART } from '../chart/chartData'
import { useAppSettings } from '@/lib/appSettings'
import { insertImages } from '../media/ImageNode'
import { pickImages } from '../media/imageUploads'
import { currentPageMedia } from '../media/pictureContext'
import type { Editor, Range } from '@tiptap/core'
import { matchesQuery, normalizeForSearch } from '@/lib/searchText'
import { mathEditorBridge } from './MathNodes'
import { buildFlowChainNode } from './FlowChainNodes'

let openStickerPickerHandler: (() => void) | null = null
let openSymbolPickerHandler: (() => void) | null = null
let openTablePickerHandler: ((range?: Range) => void) | null = null
let addStickyNoteHandler: (() => void) | null = null
let openTemplatePickerHandler: (() => void) | null = null

export function setSlashStickerOpener(fn: (() => void) | null): void {
  openStickerPickerHandler = fn
}

export function setSlashSymbolOpener(fn: (() => void) | null): void {
  openSymbolPickerHandler = fn
}

export function openSymbolPicker(): void {
  openSymbolPickerHandler?.()
}

export function setSlashTableOpener(fn: ((range?: Range) => void) | null): void {
  openTablePickerHandler = fn
}

export function setSlashNoteOpener(fn: (() => void) | null): void {
  addStickyNoteHandler = fn
}

export function setSlashTemplateOpener(fn: (() => void) | null): void {
  openTemplatePickerHandler = fn
}

export type SlashGroup = 'basic' | 'lists' | 'text' | 'insert'

export interface SlashKeywords {
  en: string[]
  ar: string[]
  de: string[]
}

export interface SlashItem {
  id: string
  group: SlashGroup
  icon: string
  labelKey: string
  hintKey: string
  keywords: SlashKeywords
  run: (editor: Editor, range: Range) => void
  when?: (editor: Editor) => boolean
}

export interface SlashRegistry {
  register: (item: SlashItem) => void
  unregister: (id: string) => void
  getAll: () => SlashItem[]
  filter: (query: string, editor: Editor | null, recentIds?: string[]) => SlashItem[]
}

const RECENT_KEY = 'mynota.pages.slashRecent'
const MAX_RECENT = 6

export function readRecentSlashIds(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

export function recordRecentSlashId(id: string): void {
  try {
    const cur = readRecentSlashIds().filter((x) => x !== id)
    cur.unshift(id)
    localStorage.setItem(RECENT_KEY, JSON.stringify(cur.slice(0, MAX_RECENT)))
  } catch {
    /* ignore storage errors */
  }
}

const GROUP_ORDER: Record<SlashGroup, number> = {
  basic: 0,
  lists: 1,
  text: 2,
  insert: 3,
}

export function createSlashRegistry(): SlashRegistry {
  const items = new Map<string, SlashItem>()

  const getAll = () => [...items.values()]

  return {
    register(item) {
      items.set(item.id, item)
    },
    unregister(id) {
      items.delete(id)
    },
    getAll,
    filter(query, editor, recentIds = []) {
      const q = normalizeForSearch(query)
      const recentRank = new Map<string, number>()
      recentIds.forEach((id, i) => recentRank.set(id, i))

      const eligible = getAll().filter((item) => (!editor || !item.when ? true : item.when(editor)))

      const matched = q
        ? eligible.filter((item) => {
            const haystack = [
              item.id,
              ...item.keywords.en,
              ...item.keywords.ar,
              ...item.keywords.de,
            ].join(' ')
            return matchesQuery(haystack, query)
          })
        : eligible

      return matched.sort((a, b) => {
        const ra = recentRank.get(a.id)
        const rb = recentRank.get(b.id)
        if (!q) {
          if (ra !== undefined && rb !== undefined) return ra - rb
          if (ra !== undefined) return -1
          if (rb !== undefined) return 1
          return GROUP_ORDER[a.group] - GROUP_ORDER[b.group]
        }
        if (ra !== undefined && rb === undefined) return -1
        if (rb !== undefined && ra === undefined) return 1
        if (ra !== undefined && rb !== undefined) return ra - rb
        const aExact = a.id.startsWith(q) || a.keywords.en.some((k) => normalizeForSearch(k).startsWith(q))
        const bExact = b.id.startsWith(q) || b.keywords.en.some((k) => normalizeForSearch(k).startsWith(q))
        if (aExact !== bExact) return aExact ? -1 : 1
        return GROUP_ORDER[a.group] - GROUP_ORDER[b.group]
      })
    },
  }
}

export const slashRegistry = createSlashRegistry()

export function openMathNodeFromEditor(
  editor: Editor,
  nodeTypeName: 'mathInline' | 'mathBlock',
  latex: string,
  range?: Range,
): void {
  const nodeType = editor.state.schema.nodes[nodeTypeName]
  if (!nodeType) return
  let chain = editor.chain().focus()
  if (range) chain = chain.deleteRange(range)

  if (nodeTypeName === 'mathInline') {
    const pos = range ? range.from : editor.state.selection.from
    chain.insertContent({ type: 'mathInline', attrs: { latex } }).run()
    window.setTimeout(() => {
      const dom = editor.view.nodeDOM(pos)
      mathEditorBridge.open({
        pos,
        kind: 'mathInline',
        latex,
        ink: 'default',
        box: 'none',
        label: false,
        rect: dom instanceof HTMLElement ? dom.getBoundingClientRect() : null,
      })
    }, 15)
    return
  }

  chain.insertContent({ type: 'mathBlock', attrs: { latex } }).run()
  window.setTimeout(() => {
    const { state, view } = editor
    let targetPos: number | null = null
    const anchor = state.selection.from
    let bestDist = Number.POSITIVE_INFINITY
    state.doc.descendants((node, pos) => {
      if (node.type.name === 'mathBlock' && String(node.attrs.latex ?? '') === latex) {
        const dist = Math.abs(pos - anchor)
        if (dist < bestDist) {
          bestDist = dist
          targetPos = pos
        }
      }
      return true
    })
    if (targetPos !== null) {
      const dom = view.nodeDOM(targetPos)
      const n = state.doc.nodeAt(targetPos)
      mathEditorBridge.open({
        pos: targetPos,
        kind: 'mathBlock',
        latex: String(n?.attrs.latex ?? latex),
        ink: 'default',
        box: 'none',
        label: Boolean(n?.attrs.label),
        rect: dom instanceof HTMLElement ? dom.getBoundingClientRect() : null,
      })
    }
  }, 15)
}

export const imagesAllowed = () => useAppSettings.getState().imagesEnabled && Boolean(currentPageMedia()?.doc)

function isInsideStructuredContainer(editor: Editor): boolean {
  const { $from } = editor.state.selection
  for (let d = $from.depth; d > 0; d -= 1) {
    const name = $from.node(d).type.name
    if (name === 'table' || name === 'columns' || name === 'cornell') return true
  }
  return false
}

function docHasCornell(editor: Editor): boolean {
  let found = false
  editor.state.doc.descendants((n) => {
    if (n.type.name === 'cornell') {
      found = true
      return false
    }
    return true
  })
  return found
}

let defaultsRegistered = false

export function ensureDefaultSlashItems(): void {
  if (defaultsRegistered) return
  defaultsRegistered = true

  slashRegistry.register({
    id: 'text',
    group: 'basic',
    icon: 'Pilcrow',
    labelKey: 'pages.slash.text',
    hintKey: 'pages.slash.textHint',
    keywords: {
      en: ['text', 'paragraph', 'plain', 'body'],
      ar: ['نص', 'فقرة', 'عادي', 'كتابة'],
      de: ['text', 'absatz', 'normal'],
    },
    run: (editor, range) => {
      editor.chain().focus().deleteRange(range).setParagraph().run()
    },
  })

  slashRegistry.register({
    id: 'h1',
    group: 'basic',
    icon: 'Heading1',
    labelKey: 'pages.slash.h1',
    hintKey: 'pages.slash.h1Hint',
    keywords: {
      en: ['heading 1', 'h1', 'title', 'big'],
      ar: ['عنوان 1', 'عنوان كبير', 'رئيسي'],
      de: ['überschrift 1', 'h1', 'titel', 'groß'],
    },
    run: (editor, range) => {
      editor.chain().focus().deleteRange(range).setHeading({ level: 1 }).run()
    },
  })

  slashRegistry.register({
    id: 'h2',
    group: 'basic',
    icon: 'Heading2',
    labelKey: 'pages.slash.h2',
    hintKey: 'pages.slash.h2Hint',
    keywords: {
      en: ['heading 2', 'h2', 'section', 'subtitle'],
      ar: ['عنوان 2', 'قسم', 'فرعي'],
      de: ['überschrift 2', 'h2', 'abschnitt'],
    },
    run: (editor, range) => {
      editor.chain().focus().deleteRange(range).setHeading({ level: 2 }).run()
    },
  })

  slashRegistry.register({
    id: 'h3',
    group: 'basic',
    icon: 'Heading3',
    labelKey: 'pages.slash.h3',
    hintKey: 'pages.slash.h3Hint',
    keywords: {
      en: ['heading 3', 'h3', 'subsection'],
      ar: ['عنوان 3', 'فرعي صغير'],
      de: ['überschrift 3', 'h3', 'unterabschnitt'],
    },
    run: (editor, range) => {
      editor.chain().focus().deleteRange(range).setHeading({ level: 3 }).run()
    },
  })

  slashRegistry.register({
    id: 'h4',
    group: 'basic',
    icon: 'Heading4',
    labelKey: 'pages.slash.h4',
    hintKey: 'pages.slash.h4Hint',
    keywords: {
      en: ['heading 4', 'h4', 'small heading'],
      ar: ['عنوان 4', 'عنوان صغير'],
      de: ['überschrift 4', 'h4', 'klein'],
    },
    run: (editor, range) => {
      editor.chain().focus().deleteRange(range).setHeading({ level: 4 }).run()
    },
  })

  slashRegistry.register({
    id: 'bulletList',
    group: 'lists',
    icon: 'List',
    labelKey: 'pages.slash.bullet',
    hintKey: 'pages.slash.bulletHint',
    keywords: {
      en: ['bullet', 'list', 'ul', 'unordered', 'dots'],
      ar: ['قائمة', 'نقاط', 'تعداد نقطي'],
      de: ['liste', 'aufzählung', 'punkte'],
    },
    run: (editor, range) => {
      editor.chain().focus().deleteRange(range).toggleBulletList().run()
    },
  })

  slashRegistry.register({
    id: 'orderedList',
    group: 'lists',
    icon: 'ListOrdered',
    labelKey: 'pages.slash.ordered',
    hintKey: 'pages.slash.orderedHint',
    keywords: {
      en: ['numbered', 'ordered', 'ol', 'list', '123'],
      ar: ['مرقمة', 'قائمة مرقمة', 'أرقام', 'ترقيم'],
      de: ['nummeriert', 'liste', 'zahlen', '123'],
    },
    run: (editor, range) => {
      editor.chain().focus().deleteRange(range).toggleOrderedList().run()
    },
  })

  slashRegistry.register({
    id: 'taskList',
    group: 'lists',
    icon: 'CheckSquare',
    labelKey: 'pages.slash.todo',
    hintKey: 'pages.slash.todoHint',
    keywords: {
      en: ['todo', 'task', 'checkbox', 'check', 'done'],
      ar: ['مهام', 'مهمة', 'اختيار', 'قائمة مهام'],
      de: ['aufgabe', 'todo', 'checkliste', 'haken'],
    },
    run: (editor, range) => {
      editor.chain().focus().deleteRange(range).toggleTaskList().run()
    },
  })

  slashRegistry.register({
    id: 'toggle',
    group: 'lists',
    icon: 'ChevronRight',
    labelKey: 'pages.slash.toggle',
    hintKey: 'pages.slash.toggleHint',
    keywords: {
      en: ['toggle', 'collapse', 'expand', 'details', 'fold'],
      ar: ['قابل للطي', 'طي', 'توسيع', 'تفاصيل'],
      de: ['aufklappen', 'zuklappen', 'toggle', 'details'],
    },
    run: (editor, range) => {
      editor.chain().focus().deleteRange(range).setDetails().run()
    },
  })

  slashRegistry.register({
    id: 'blockquote',
    group: 'text',
    icon: 'Quote',
    labelKey: 'pages.slash.quote',
    hintKey: 'pages.slash.quoteHint',
    keywords: {
      en: ['quote', 'blockquote', 'citation'],
      ar: ['اقتباس', 'قول', 'مقولة'],
      de: ['zitat', 'blockzitat'],
    },
    run: (editor, range) => {
      editor.chain().focus().deleteRange(range).toggleBlockquote().run()
    },
  })

  slashRegistry.register({
    id: 'codeBlock',
    group: 'text',
    icon: 'Code2',
    labelKey: 'pages.slash.code',
    hintKey: 'pages.slash.codeHint',
    keywords: {
      en: ['code', 'snippet', 'pre', 'programming'],
      ar: ['كود', 'شيفرة', 'برمجة'],
      de: ['code', 'quellcode', 'programm'],
    },
    run: (editor, range) => {
      editor.chain().focus().deleteRange(range).toggleCodeBlock().run()
    },
  })

  slashRegistry.register({
    id: 'divider',
    group: 'insert',
    icon: 'Minus',
    labelKey: 'pages.slash.divider',
    hintKey: 'pages.slash.dividerHint',
    keywords: {
      en: ['divider', 'line', 'rule', 'hr', 'separator'],
      ar: ['فاصل', 'خط', 'فصل'],
      de: ['trennlinie', 'linie', 'trenner'],
    },
    run: (editor, range) => {
      editor.chain().focus().deleteRange(range).setHorizontalRule().run()
    },
  })

  slashRegistry.register({
    id: 'date',
    group: 'insert',
    icon: 'Calendar',
    labelKey: 'pages.slash.date',
    hintKey: 'pages.slash.dateHint',
    keywords: {
      en: ['date', 'today', 'day', 'time', 'tomorrow', 'yesterday'],
      ar: ['تاريخ', 'اليوم', 'يوم', 'غدا'],
      de: ['datum', 'heute', 'tag', 'morgen'],
    },
    run: (editor, range) => {
      editor.chain().focus().deleteRange(range).insertContent('!!').run()
    },
  })

  slashRegistry.register({
    id: 'emoji',
    group: 'insert',
    icon: 'Smile',
    labelKey: 'pages.slash.emoji',
    hintKey: 'pages.slash.emojiHint',
    keywords: {
      en: ['emoji', 'smile', 'icon', 'symbol'],
      ar: ['رمز', 'إيموجي', 'تعبيري'],
      de: ['emoji', 'smiley', 'symbol'],
    },
    run: (editor, range) => {
      editor.chain().focus().deleteRange(range).insertContent(':').run()
    },
  })

  slashRegistry.register({
    id: 'sticker',
    group: 'insert',
    icon: 'Sticker',
    labelKey: 'pages.slash.sticker',
    hintKey: 'pages.slash.stickerHint',
    keywords: {
      en: ['sticker', 'doodle', 'drawing', 'svg', 'sketch'],
      ar: ['ملصق', 'رسمة', 'زخرفة', 'ستيكر'],
      de: ['sticker', 'aufkleber', 'skizze', 'zeichnung'],
    },
    run: (editor, range) => {
      editor.chain().focus().deleteRange(range).run()
      openStickerPickerHandler?.()
    },
  })

  slashRegistry.register({
    id: 'callout',
    group: 'text',
    icon: 'FileText',
    labelKey: 'pages.slash.callout',
    hintKey: 'pages.slash.calloutHint',
    keywords: {
      en: ['callout', 'note', 'box', 'card', 'highlight box'],
      ar: ['ملاحظة', 'بطاقة', 'صندوق', 'تنويه'],
      de: ['hinweis', 'notiz', 'callout', 'kasten'],
    },
    run: (editor, range) => {
      editor.chain().focus().deleteRange(range).insertCallout({ variant: 'note' }).run()
    },
  })

  slashRegistry.register({
    id: 'calloutKey',
    group: 'text',
    icon: 'KeyRound',
    labelKey: 'pages.slash.calloutKey',
    hintKey: 'pages.slash.calloutKeyHint',
    keywords: {
      en: ['key', 'important', 'takeaway', 'callout'],
      ar: ['مفتاح', 'فكرة رئيسية', 'مهم', 'أساسي'],
      de: ['schlüssel', 'kernpunkt', 'wichtig'],
    },
    run: (editor, range) => {
      editor.chain().focus().deleteRange(range).insertCallout({ variant: 'key' }).run()
    },
  })

  slashRegistry.register({
    id: 'calloutDefinition',
    group: 'text',
    icon: 'BookOpen',
    labelKey: 'pages.slash.calloutDefinition',
    hintKey: 'pages.slash.calloutDefinitionHint',
    keywords: {
      en: ['definition', 'meaning', 'term', 'glossary'],
      ar: ['تعريف', 'مصطلح', 'معنى'],
      de: ['definition', 'begriff', 'bedeutung'],
    },
    run: (editor, range) => {
      editor.chain().focus().deleteRange(range).insertCallout({ variant: 'definition' }).run()
    },
  })

  slashRegistry.register({
    id: 'calloutExample',
    group: 'text',
    icon: 'FlaskConical',
    labelKey: 'pages.slash.calloutExample',
    hintKey: 'pages.slash.calloutExampleHint',
    keywords: {
      en: ['example', 'sample', 'case', 'demo'],
      ar: ['مثال', 'نموذج', 'تطبيق'],
      de: ['beispiel', 'muster', 'fall'],
    },
    run: (editor, range) => {
      editor.chain().focus().deleteRange(range).insertCallout({ variant: 'example' }).run()
    },
  })

  slashRegistry.register({
    id: 'calloutWarning',
    group: 'text',
    icon: 'AlertTriangle',
    labelKey: 'pages.slash.calloutWarning',
    hintKey: 'pages.slash.calloutWarningHint',
    keywords: {
      en: ['warning', 'alert', 'caution', 'exam trap'],
      ar: ['تحذير', 'تنبيه', 'احذر', 'خطأ شائع'],
      de: ['warnung', 'achtung', 'vorsicht'],
    },
    run: (editor, range) => {
      editor.chain().focus().deleteRange(range).insertCallout({ variant: 'warning' }).run()
    },
  })

  slashRegistry.register({
    id: 'calloutTip',
    group: 'text',
    icon: 'Lightbulb',
    labelKey: 'pages.slash.calloutTip',
    hintKey: 'pages.slash.calloutTipHint',
    keywords: {
      en: ['tip', 'hint', 'trick', 'advice'],
      ar: ['نصيحة', 'تلميح', 'فكرة'],
      de: ['tipp', 'hinweis', 'rat'],
    },
    run: (editor, range) => {
      editor.chain().focus().deleteRange(range).insertCallout({ variant: 'tip' }).run()
    },
  })

  slashRegistry.register({
    id: 'calloutQuestion',
    group: 'text',
    icon: 'HelpCircle',
    labelKey: 'pages.slash.calloutQuestion',
    hintKey: 'pages.slash.calloutQuestionHint',
    keywords: {
      en: ['question', 'quiz', 'doubt', 'ask'],
      ar: ['سؤال', 'استفسار', 'اختبار'],
      de: ['frage', 'quiz', 'unklar'],
    },
    run: (editor, range) => {
      editor.chain().focus().deleteRange(range).insertCallout({ variant: 'question' }).run()
    },
  })

  slashRegistry.register({
    id: 'calloutSummary',
    group: 'text',
    icon: 'Sparkles',
    labelKey: 'pages.slash.calloutSummary',
    hintKey: 'pages.slash.calloutSummaryHint',
    keywords: {
      en: ['summary', 'recap', 'tl;dr', 'conclusion'],
      ar: ['ملخص', 'خلاصة', 'موجز'],
      de: ['zusammenfassung', 'fazit', 'überblick'],
    },
    run: (editor, range) => {
      editor.chain().focus().deleteRange(range).insertCallout({ variant: 'summary' }).run()
    },
  })

  slashRegistry.register({
    id: 'calloutFormula',
    group: 'text',
    icon: 'Sigma',
    labelKey: 'pages.slash.calloutFormula',
    hintKey: 'pages.slash.calloutFormulaHint',
    keywords: {
      en: ['formula', 'equation', 'math', 'theorem'],
      ar: ['معادلة', 'قانون', 'صيغة'],
      de: ['formel', 'gleichung', 'satz'],
    },
    run: (editor, range) => {
      editor.chain().focus().deleteRange(range).insertCallout({ variant: 'formula' }).run()
    },
  })

  slashRegistry.register({
    id: 'stickyNote',
    group: 'insert',
    icon: 'StickyNote',
    labelKey: 'pages.slash.sticky',
    hintKey: 'pages.slash.stickyHint',
    keywords: {
      en: ['sticky', 'post-it', 'note', 'tape'],
      ar: ['ملصق ملاحظات', 'ورقة لاصقة', 'تذكرة'],
      de: ['haftnotiz', 'klebezettel', 'notiz'],
    },
    run: (editor, range) => {
      editor
        .chain()
        .focus()
        .deleteRange(range)
        .insertCallout({
          variant: 'sticky',
          color: 'yellow',
          tape: { pos: 'top-center', pattern: 'stripes' },
        })
        .run()
    },
  })

  slashRegistry.register({
    id: 'dividerWavy',
    group: 'insert',
    icon: 'Minus',
    labelKey: 'pages.slash.dividerWavy',
    hintKey: 'pages.slash.dividerWavyHint',
    keywords: {
      en: ['wavy divider', 'wave line', 'separator'],
      ar: ['فاصل متموج', 'خط متموج'],
      de: ['wellenlinie', 'trennlinie welle'],
    },
    run: (editor, range) => {
      editor.chain().focus().deleteRange(range).insertStyledDivider('wavy').run()
    },
  })

  slashRegistry.register({
    id: 'dividerStars',
    group: 'insert',
    icon: 'Sparkles',
    labelKey: 'pages.slash.dividerStars',
    hintKey: 'pages.slash.dividerStarsHint',
    keywords: {
      en: ['stars divider', 'sparkle line', 'separator'],
      ar: ['فاصل نجوم', 'نجوم'],
      de: ['sterne trennlinie', 'sterne'],
    },
    run: (editor, range) => {
      editor.chain().focus().deleteRange(range).insertStyledDivider('stars').run()
    },
  })

  // Prompt 4: Equations, Chemistry, Symbols & Formula Box
  slashRegistry.register({
    id: 'math',
    group: 'insert',
    icon: 'Sigma',
    labelKey: 'pages.slash.math',
    hintKey: 'pages.slash.mathHint',
    keywords: {
      en: ['math', 'inline math', 'equation', 'latex', 'katex'],
      ar: ['رياضيات', 'معادلة سطرية', 'صيغة'],
      de: ['mathe', 'formel inline', 'gleichung'],
    },
    run: (editor, range) => {
      openMathNodeFromEditor(editor, 'mathInline', '', range)
    },
  })

  slashRegistry.register({
    id: 'mathBlock',
    group: 'insert',
    icon: 'Sigma',
    labelKey: 'pages.slash.mathBlock',
    hintKey: 'pages.slash.mathBlockHint',
    keywords: {
      en: ['equation', 'math block', 'display math', 'latex', 'block math'],
      ar: ['معادلة', 'كتلة معادلة', 'رياضيات'],
      de: ['gleichung', 'formelblock', 'matheblock'],
    },
    run: (editor, range) => {
      openMathNodeFromEditor(editor, 'mathBlock', '', range)
    },
  })

  slashRegistry.register({
    id: 'chem',
    group: 'insert',
    icon: 'FlaskConical',
    labelKey: 'pages.slash.chem',
    hintKey: 'pages.slash.chemHint',
    keywords: {
      en: ['chem', 'chemistry', 'mhchem', 'reaction', 'molecule'],
      ar: ['كيمياء', 'تفاعل', 'معادلة كيميائية'],
      de: ['chemie', 'reaktion', 'chemische formel'],
    },
    run: (editor, range) => {
      openMathNodeFromEditor(editor, 'mathBlock', '\\ce{H2O}', range)
    },
  })

  slashRegistry.register({
    id: 'formulaBox',
    group: 'insert',
    icon: 'Sigma',
    labelKey: 'pages.slash.formulaBox',
    hintKey: 'pages.slash.formulaBoxHint',
    keywords: {
      en: ['formula box', 'boxed equation', 'theorem box', 'callout formula'],
      ar: ['صندوق معادلة', 'صندوق قانون', 'قانون'],
      de: ['formelkasten', 'formelbox', 'satzkasten'],
    },
    run: (editor, range) => {
      editor
        .chain()
        .focus()
        .deleteRange(range)
        .insertContent({
          type: 'callout',
          attrs: { variant: 'formula', color: 'palette', shape: 'solid', title: '' },
          content: [{ type: 'mathBlock', attrs: { latex: '', box: 'none', label: false } }],
        })
        .run()
      window.setTimeout(() => {
        const anchor = editor.state.selection.from
        let foundPos: number | null = null
        let bestDist = Number.POSITIVE_INFINITY
        editor.state.doc.descendants((node, pos) => {
          if (node.type.name === 'mathBlock' && Math.abs(pos - anchor) < bestDist) {
            bestDist = Math.abs(pos - anchor)
            foundPos = pos
          }
          return true
        })
        if (foundPos !== null) {
          const dom = editor.view.nodeDOM(foundPos)
          mathEditorBridge.open({
            pos: foundPos,
            kind: 'mathBlock',
            latex: '',
            ink: 'default',
            box: 'none',
            label: false,
            rect: dom instanceof HTMLElement ? dom.getBoundingClientRect() : null,
          })
        }
      }, 20)
    },
  })

  slashRegistry.register({
    id: 'symbol',
    group: 'insert',
    icon: 'Sparkles',
    labelKey: 'pages.slash.symbol',
    hintKey: 'pages.slash.symbolHint',
    keywords: {
      en: ['symbol', 'greek', 'arrow', 'alpha', 'beta', 'palette'],
      ar: ['رمز', 'رموز', 'سهم', 'يوناني'],
      de: ['symbol', 'zeichen', 'pfeil', 'griechisch'],
    },
    run: (editor, range) => {
      editor.chain().focus().deleteRange(range).run()
      openSymbolPickerHandler?.()
    },
  })

  const mathTemplateItems: Array<{
    id: string
    labelKey: string
    hintKey: string
    latex: string
    keywords: SlashKeywords
  }> = [
    {
      id: 'fraction',
      labelKey: 'pages.slash.mathFraction',
      hintKey: 'pages.slash.mathFractionHint',
      latex: '\\frac{a}{b}',
      keywords: { en: ['fraction', 'frac', 'divide'], ar: ['كسر', 'قسمة'], de: ['bruch'] },
    },
    {
      id: 'sqrt',
      labelKey: 'pages.slash.mathSqrt',
      hintKey: 'pages.slash.mathSqrtHint',
      latex: '\\sqrt{x}',
      keywords: { en: ['sqrt', 'square root', 'root'], ar: ['جذر', 'جذر تربيعي'], de: ['wurzel'] },
    },
    {
      id: 'sum',
      labelKey: 'pages.slash.mathSum',
      hintKey: 'pages.slash.mathSumHint',
      latex: '\\sum_{i=1}^{n} x_i',
      keywords: { en: ['sum', 'sigma', 'series'], ar: ['مجموع', 'سيغما'], de: ['summe'] },
    },
    {
      id: 'integral',
      labelKey: 'pages.slash.mathIntegral',
      hintKey: 'pages.slash.mathIntegralHint',
      latex: '\\int_{a}^{b} f(x)\\,dx',
      keywords: { en: ['integral', 'calculus', 'int'], ar: ['تكامل'], de: ['integral'] },
    },
    {
      id: 'limit',
      labelKey: 'pages.slash.mathLimit',
      hintKey: 'pages.slash.mathLimitHint',
      latex: '\\lim_{x \\to \\infty} f(x)',
      keywords: { en: ['limit', 'lim'], ar: ['نهاية'], de: ['limes', 'grenzwert'] },
    },
    {
      id: 'matrix',
      labelKey: 'pages.slash.mathMatrix',
      hintKey: 'pages.slash.mathMatrixHint',
      latex: '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}',
      keywords: { en: ['matrix', 'pmatrix', 'determinant'], ar: ['مصفوفة'], de: ['matrix'] },
    },
    {
      id: 'piecewise',
      labelKey: 'pages.slash.mathPiecewise',
      hintKey: 'pages.slash.mathPiecewiseHint',
      latex: 'f(x) = \\begin{cases} a, & x > 0 \\\\ b, & x \\le 0 \\end{cases}',
      keywords: { en: ['piecewise', 'cases'], ar: ['متعددة التعريف', 'حالات'], de: ['fallunterscheidung'] },
    },
    {
      id: 'reaction',
      labelKey: 'pages.slash.chemReaction',
      hintKey: 'pages.slash.chemReactionHint',
      latex: '\\ce{2H2 + O2 -> 2H2O}',
      keywords: { en: ['reaction', 'chemical', 'yields'], ar: ['تفاعل كيميائي'], de: ['reaktion'] },
    },
    {
      id: 'equilibrium',
      labelKey: 'pages.slash.chemEquilibrium',
      hintKey: 'pages.slash.chemEquilibriumHint',
      latex: '\\ce{A + B <=> C + D}',
      keywords: { en: ['equilibrium', 'reversible'], ar: ['اتزان كيميائي'], de: ['gleichgewicht'] },
    },
    {
      id: 'isotope',
      labelKey: 'pages.slash.chemIsotope',
      hintKey: 'pages.slash.chemIsotopeHint',
      latex: '\\ce{^{14}_{6}C}',
      keywords: { en: ['isotope', 'nuclide', 'carbon 14'], ar: ['نظير', 'كربون'], de: ['isotop', 'nuklid'] },
    },
  ]

  for (const tpl of mathTemplateItems) {
    slashRegistry.register({
      id: tpl.id,
      group: 'insert',
      icon: tpl.id.startsWith('chem') || ['reaction', 'equilibrium', 'isotope'].includes(tpl.id)
        ? 'FlaskConical'
        : 'Sigma',
      labelKey: tpl.labelKey,
      hintKey: tpl.hintKey,
      keywords: tpl.keywords,
      run: (editor, range) => {
        openMathNodeFromEditor(editor, 'mathBlock', tpl.latex, range)
      },
    })
  }

  // Prompt 5: Tables, Columns & Cornell Layout
  slashRegistry.register({
    id: 'table',
    group: 'insert',
    icon: 'Table',
    labelKey: 'pages.slash.table',
    hintKey: 'pages.slash.tableHint',
    keywords: {
      en: ['table', 'grid', 'rows', 'columns', 'spreadsheet'],
      ar: ['جدول', 'صفوف', 'أعمدة'],
      de: ['tabelle', 'raster', 'spalten', 'zeilen'],
    },
    when: (editor) => !isInsideStructuredContainer(editor),
    run: (editor, range) => {
      editor.chain().focus().deleteRange(range).run()
      openTablePickerHandler?.(range)
    },
  })

  slashRegistry.register({
    id: 'columns2',
    group: 'insert',
    icon: 'Columns2',
    labelKey: 'pages.slash.columns2',
    hintKey: 'pages.slash.columns2Hint',
    keywords: {
      en: ['columns', '2 columns', 'two columns', 'split', 'layout'],
      ar: ['أعمدة', 'عمودان', 'تقسيم'],
      de: ['spalten', '2 spalten', 'zweispaltig'],
    },
    when: (editor) => !isInsideStructuredContainer(editor),
    run: (editor, range) => {
      editor
        .chain()
        .focus()
        .deleteRange(range)
        .insertContent({
          type: 'columns',
          attrs: { count: 2, ratio: [50, 50], divider: true },
          content: [
            { type: 'column', content: [{ type: 'paragraph' }] },
            { type: 'column', content: [{ type: 'paragraph' }] },
          ],
        })
        .run()
    },
  })

  slashRegistry.register({
    id: 'columns3',
    group: 'insert',
    icon: 'Columns3',
    labelKey: 'pages.slash.columns3',
    hintKey: 'pages.slash.columns3Hint',
    keywords: {
      en: ['3 columns', 'three columns', 'columns'],
      ar: ['3 أعمدة', 'ثلاثة أعمدة'],
      de: ['3 spalten', 'dreispaltig'],
    },
    when: (editor) => !isInsideStructuredContainer(editor),
    run: (editor, range) => {
      editor
        .chain()
        .focus()
        .deleteRange(range)
        .insertContent({
          type: 'columns',
          attrs: { count: 3, ratio: [33, 34, 33], divider: true },
          content: [
            { type: 'column', content: [{ type: 'paragraph' }] },
            { type: 'column', content: [{ type: 'paragraph' }] },
            { type: 'column', content: [{ type: 'paragraph' }] },
          ],
        })
        .run()
    },
  })

  slashRegistry.register({
    id: 'cornell',
    group: 'insert',
    icon: 'BookOpen',
    labelKey: 'pages.slash.cornell',
    hintKey: 'pages.slash.cornellHint',
    keywords: {
      en: ['cornell', 'cornell notes', 'cues', 'summary', 'study layout'],
      ar: ['كورنيل', 'ملاحظات كورنيل', 'ملخص', 'تخطيط دراسي'],
      de: ['cornell', 'cornell notizen', 'stichworte', 'zusammenfassung'],
    },
    when: (editor) => !isInsideStructuredContainer(editor) && !docHasCornell(editor),
    run: (editor, range) => {
      editor
        .chain()
        .focus()
        .deleteRange(range)
        .insertContent({
          type: 'cornell',
          content: [
            {
              type: 'cornellHeader',
              attrs: {
                subject: '',
                topic: '',
                date: new Date().toISOString().slice(0, 10),
                className: '',
              },
            },
            {
              type: 'cornellCues',
              content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Q: ' }] }],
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
        })
        .run()
    },
  })

  slashRegistry.register({
    id: 'questionCue',
    group: 'text',
    icon: 'HelpCircle',
    labelKey: 'pages.slash.questionCue',
    hintKey: 'pages.slash.questionCueHint',
    keywords: {
      en: ['question cue', 'q:', 'cue', 'quiz prompt'],
      ar: ['سؤال مفتاحي', 'س:', 'تلميح'],
      de: ['frage', 'stichwort', 'f:'],
    },
    run: (editor, range) => {
      editor
        .chain()
        .focus()
        .deleteRange(range)
        .insertContent({
          type: 'paragraph',
          content: [{ type: 'text', marks: [{ type: 'bold' }], text: 'Q: ' }],
        })
        .run()
    },
  })

  // Prompt 6: Flow Chains & Floating Sticky Notes
  slashRegistry.register({
    id: 'flow',
    group: 'insert',
    icon: 'ArrowRight',
    labelKey: 'pages.slash.flow',
    hintKey: 'pages.slash.flowHint',
    keywords: {
      en: ['flow', 'chain', 'steps', 'process', 'cycle', 'sequence', 'arrow'],
      ar: ['تدفق', 'سلسلة', 'خطوات', 'عملية', 'دورة'],
      de: ['fluss', 'kette', 'schritte', 'prozess', 'zyklus', 'ablauf'],
    },
    when: (editor) => !isInsideStructuredContainer(editor),
    run: (editor, range) => {
      editor
        .chain()
        .focus()
        .deleteRange(range)
        .insertContent(buildFlowChainNode(['Step 1', 'Step 2', 'Step 3']))
        .run()
    },
  })

  slashRegistry.register({
    id: 'note',
    group: 'insert',
    icon: 'StickyNote',
    labelKey: 'pages.slash.note',
    hintKey: 'pages.slash.noteHint',
    keywords: {
      en: ['note', 'floating note', 'sticky', 'annotation', 'post-it'],
      ar: ['ملاحظة عائمة', 'تذكرة', 'تعليق'],
      de: ['notiz', 'haftnotiz', 'anmerkung', 'klebezettel'],
    },
    run: (editor, range) => {
      editor.chain().focus().deleteRange(range).run()
      addStickyNoteHandler?.()
    },
  })

  slashRegistry.register({
    id: 'chart',
    group: 'insert',
    icon: 'ChartColumn',
    labelKey: 'pages.slash.chart',
    hintKey: 'pages.slash.chartHint',
    keywords: {
      en: ['chart', 'graph', 'bar', 'line', 'pie', 'scatter', 'histogram', 'plot'],
      ar: ['رسم بياني', 'مخطط', 'أعمدة', 'دائري', 'منحنى'],
      de: ['diagramm', 'graph', 'balken', 'linie', 'kreis', 'histogramm'],
    },
    run: (editor, range) => {
      editor
        .chain()
        .focus()
        .deleteRange(range)
        .insertContent({ type: 'chart', attrs: { uid: crypto.randomUUID(), data: EMPTY_CHART } })
        .run()
    },
  })

  // Prompt 15: Pictures
  slashRegistry.register({
    id: 'image',
    group: 'insert',
    icon: 'Image',
    labelKey: 'pages.slash.image',
    hintKey: 'pages.slash.imageHint',
    keywords: {
      en: ['image', 'picture', 'photo', 'screenshot', 'figure', 'upload'],
      ar: ['صورة', 'صور', 'لقطة شاشة', 'شكل', 'رفع'],
      de: ['bild', 'foto', 'grafik', 'screenshot', 'abbildung', 'hochladen'],
    },
    when: () => imagesAllowed(),
    run: (editor, range) => {
      editor.chain().focus().deleteRange(range).run()
      pickImages((files) => insertImages(editor, files))
    },
  })
  slashRegistry.register({
    id: 'camera',
    group: 'insert',
    icon: 'Camera',
    labelKey: 'pages.slash.camera',
    hintKey: 'pages.slash.cameraHint',
    keywords: {
      en: ['camera', 'photo', 'take photo', 'scan'],
      ar: ['كاميرا', 'التقاط صورة', 'تصوير'],
      de: ['kamera', 'foto aufnehmen', 'scannen'],
    },
    when: () => imagesAllowed() && matchMedia('(pointer: coarse)').matches,
    run: (editor, range) => {
      editor.chain().focus().deleteRange(range).run()
      pickImages((files) => insertImages(editor, files), { camera: true, multiple: false })
    },
  })

  // Prompt 7: Inline drawing block
  slashRegistry.register({
    id: 'draw',
    group: 'insert',
    icon: 'PenTool',
    labelKey: 'pages.slash.draw',
    hintKey: 'pages.slash.drawHint',
    keywords: {
      en: ['draw', 'drawing', 'ink', 'diagram', 'handwriting', 'freehand'],
      ar: ['رسم', 'رسمة', 'حبر', 'مخطط', 'يدوي'],
      de: ['zeichnen', 'zeichnung', 'tinte', 'diagramm', 'skizzieren'],
    },
    run: (editor, range) => {
      editor
        .chain()
        .focus()
        .deleteRange(range)
        .insertContent({
          type: 'drawing',
          attrs: { id: crypto.randomUUID(), height: 260, bg: 'transparent', alt: '' },
        })
        .run()
    },
  })

  // Prompt 9: Embed map node/subtree preview
  slashRegistry.register({
    id: 'embedMap',
    group: 'insert',
    icon: 'Network',
    labelKey: 'pages.slash.embedMap',
    hintKey: 'pages.slash.embedMapHint',
    keywords: {
      en: ['embed-map', 'embed map', 'map', 'node', 'graph', 'diagram'],
      ar: ['تضمين خريطة', 'خريطة', 'عقدة'],
      de: ['karte einbetten', 'karte', 'knoten'],
    },
    when: (editor) => !isInsideStructuredContainer(editor),
    run: (editor, range) => {
      editor
        .chain()
        .focus()
        .deleteRange(range)
        .insertContent({
          type: 'mapEmbed',
          attrs: { nodeId: '', height: 260 },
        })
        .run()
    },
  })

  // Prompt 9: Insert from template
  slashRegistry.register({
    id: 'template',
    group: 'insert',
    icon: 'LayoutTemplate',
    labelKey: 'pages.slash.template',
    hintKey: 'pages.slash.templateHint',
    keywords: {
      en: ['template', 'layout', 'cornell', 'starter'],
      ar: ['قالب', 'نموذج', 'تصميم'],
      de: ['vorlage', 'template', 'muster'],
    },
    when: (editor) => !isInsideStructuredContainer(editor),
    run: (editor, range) => {
      editor.chain().focus().deleteRange(range).run()
      openTemplatePickerHandler?.()
    },
  })
}

ensureDefaultSlashItems()
