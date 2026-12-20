import type { PageJsonContent } from '@/lib/database.types'

export type TablePresetId = 'comparison' | 'vocabulary' | 'formula' | 'causeEffect' | 'timeline'

export type TableStyleVariant = 'grid' | 'bands' | 'sketch' | 'minimal'
export type TableCardsMode = 'off' | 'rowKey'

export interface TablePresetMeta {
  id: TablePresetId
  labelKey: string
  style: TableStyleVariant
}

export const TABLE_PRESETS: ReadonlyArray<TablePresetMeta> = [
  { id: 'comparison', labelKey: 'pages.table.presets.comparison', style: 'bands' },
  { id: 'vocabulary', labelKey: 'pages.table.presets.vocabulary', style: 'grid' },
  { id: 'formula', labelKey: 'pages.table.presets.formula', style: 'sketch' },
  { id: 'causeEffect', labelKey: 'pages.table.presets.causeEffect', style: 'bands' },
  { id: 'timeline', labelKey: 'pages.table.presets.timeline', style: 'minimal' },
]

function makeCell(
  type: 'tableHeader' | 'tableCell',
  content: PageJsonContent[] | string,
): PageJsonContent {
  if (typeof content === 'string') {
    return {
      type,
      content: [
        {
          type: 'paragraph',
          content: content ? [{ type: 'text', text: content }] : [],
        },
      ],
    }
  }
  return {
    type,
    content,
  }
}

function makeRow(cells: PageJsonContent[]): PageJsonContent {
  return { type: 'tableRow', content: cells }
}

/** Creates an empty `rows × cols` table with a header row. */
export function buildBlankTableNode(
  rows: number,
  cols: number,
  style: TableStyleVariant = 'grid',
): PageJsonContent {
  const safeRows = Math.min(20, Math.max(1, Math.round(rows)))
  const safeCols = Math.min(12, Math.max(1, Math.round(cols)))
  const tableRows: PageJsonContent[] = []
  for (let r = 0; r < safeRows; r += 1) {
    const cellType = r === 0 ? 'tableHeader' : 'tableCell'
    tableRows.push(
      makeRow(Array.from({ length: safeCols }, () => makeCell(cellType, ''))),
    )
  }
  return {
    type: 'table',
    attrs: {
      style,
      zebra: true,
      stickyHeader: false,
      stickyFirstCol: false,
      caption: '',
      cards: 'off',
    },
    content: tableRows,
  }
}

/** Builds a localized EN/AR/DE preset study table. */
export function buildTablePresetNode(
  preset: TablePresetId,
  lang: string,
): PageJsonContent {
  const l = lang.startsWith('ar') ? 'ar' : lang.startsWith('de') ? 'de' : 'en'

  if (preset === 'comparison') {
    const headers =
      l === 'ar'
        ? ['المعيار', 'الخيار أ', 'الخيار ب']
        : l === 'de'
          ? ['Kriterium', 'Option A', 'Option B']
          : ['Criterion', 'Option A', 'Option B']
    const rows =
      l === 'ar'
        ? [
            ['الفكرة', '', ''],
            ['المميزات', '', ''],
            ['العيوب', '', ''],
          ]
        : l === 'de'
          ? [
              ['Kernidee', '', ''],
              ['Vorteile', '', ''],
              ['Nachteile', '', ''],
            ]
          : [
              ['Core idea', '', ''],
              ['Strengths', '', ''],
              ['Trade-offs', '', ''],
            ]
    return {
      type: 'table',
      attrs: { style: 'bands', zebra: true, stickyHeader: false, stickyFirstCol: false, caption: '', cards: 'off' },
      content: [
        makeRow(headers.map((h) => makeCell('tableHeader', h))),
        ...rows.map((r) => makeRow(r.map((c) => makeCell('tableCell', c)))),
      ],
    }
  }

  if (preset === 'vocabulary') {
    const headers =
      l === 'ar'
        ? ['المصطلح', 'التعريف', 'مثال']
        : l === 'de'
          ? ['Begriff', 'Definition', 'Beispiel']
          : ['Term', 'Definition', 'Example']
    return {
      type: 'table',
      attrs: { style: 'grid', zebra: true, stickyHeader: false, stickyFirstCol: false, caption: '', cards: 'off' },
      content: [
        makeRow(headers.map((h) => makeCell('tableHeader', h))),
        makeRow([makeCell('tableCell', ''), makeCell('tableCell', ''), makeCell('tableCell', '')]),
        makeRow([makeCell('tableCell', ''), makeCell('tableCell', ''), makeCell('tableCell', '')]),
        makeRow([makeCell('tableCell', ''), makeCell('tableCell', ''), makeCell('tableCell', '')]),
      ],
    }
  }

  if (preset === 'formula') {
    const headers =
      l === 'ar'
        ? ['القانون', 'الصيغة', 'الوحدة / الاستخدام']
        : l === 'de'
          ? ['Name', 'Formel', 'Einheit / Nutzen']
          : ['Name', 'Formula', 'Units / Use']
    return {
      type: 'table',
      attrs: { style: 'sketch', zebra: false, stickyHeader: false, stickyFirstCol: false, caption: '', cards: 'off' },
      content: [
        makeRow(headers.map((h) => makeCell('tableHeader', h))),
        makeRow([
          makeCell('tableCell', l === 'ar' ? 'السرعة' : l === 'de' ? 'Geschwindigkeit' : 'Velocity'),
          makeCell('tableCell', [{ type: 'paragraph', content: [{ type: 'mathInline', attrs: { latex: 'v = \\frac{d}{t}' } }] }]),
          makeCell('tableCell', 'm/s'),
        ]),
        makeRow([
          makeCell('tableCell', l === 'ar' ? 'الطاقة الحركية' : l === 'de' ? 'Kinetische Energie' : 'Kinetic energy'),
          makeCell('tableCell', [{ type: 'paragraph', content: [{ type: 'mathInline', attrs: { latex: 'E_k = \\frac{1}{2}mv^2' } }] }]),
          makeCell('tableCell', 'J'),
        ]),
      ],
    }
  }

  if (preset === 'causeEffect') {
    const headers =
      l === 'ar'
        ? ['السبب', 'النتيجة']
        : l === 'de'
          ? ['Ursache', 'Wirkung']
          : ['Cause', 'Effect']
    return {
      type: 'table',
      attrs: { style: 'bands', zebra: true, stickyHeader: false, stickyFirstCol: false, caption: '', cards: 'off' },
      content: [
        makeRow(headers.map((h) => makeCell('tableHeader', h))),
        makeRow([makeCell('tableCell', ''), makeCell('tableCell', '')]),
        makeRow([makeCell('tableCell', ''), makeCell('tableCell', '')]),
        makeRow([makeCell('tableCell', ''), makeCell('tableCell', '')]),
      ],
    }
  }

  // timeline
  const headers =
    l === 'ar'
      ? ['التاريخ / المرحلة', 'الحدث', 'الأهمية']
      : l === 'de'
        ? ['Datum / Phase', 'Ereignis', 'Bedeutung']
        : ['Date / Phase', 'Event', 'Significance']
  return {
    type: 'table',
    attrs: { style: 'minimal', zebra: true, stickyHeader: false, stickyFirstCol: false, caption: '', cards: 'off' },
    content: [
      makeRow(headers.map((h) => makeCell('tableHeader', h))),
      makeRow([makeCell('tableCell', ''), makeCell('tableCell', ''), makeCell('tableCell', '')]),
      makeRow([makeCell('tableCell', ''), makeCell('tableCell', ''), makeCell('tableCell', '')]),
      makeRow([makeCell('tableCell', ''), makeCell('tableCell', ''), makeCell('tableCell', '')]),
    ],
  }
}

/** Parses `/table 3x4` or `3×4` shorthand queries. */
export function parseTableDimensionQuery(query: string): { rows: number; cols: number } | null {
  const m = query.trim().match(/^(\d{1,2})\s*[xX×]\s*(\d{1,2})$/)
  if (!m || !m[1] || !m[2]) return null
  const rows = Number(m[1])
  const cols = Number(m[2])
  if (rows < 1 || rows > 20 || cols < 1 || cols > 12) return null
  return { rows, cols }
}
