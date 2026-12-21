import type { PageJsonContent, PageRow, PageSettings } from '@/lib/database.types'
import { usePagesStore } from '../pagesStore'

const ONE_WEEK_MS = 7 * 24 * 60 * 60 * 1000
const WELCOME_STORAGE_PREFIX = 'mynota.pages.welcomed:'

export function isWithinFirstWeek(
  profileCreatedAt: string | null | undefined,
  nowMs: number = Date.now(),
): boolean {
  if (!profileCreatedAt) return false
  const createdMs = new Date(profileCreatedAt).getTime()
  if (!Number.isFinite(createdMs)) return false
  return nowMs - createdMs <= ONE_WEEK_MS
}

export function shouldSeedWelcomePage(input: {
  mapId: string
  canEdit: boolean
  pagesEnabled: boolean
  profileCreatedAt: string | null | undefined
  pages: Record<string, PageRow>
  nowMs?: number
}): boolean {
  if (!input.mapId || !input.canEdit || !input.pagesEnabled) return false
  if (Object.keys(input.pages).length > 0) return false
  if (!isWithinFirstWeek(input.profileCreatedAt, input.nowMs)) return false
  try {
    return localStorage.getItem(`${WELCOME_STORAGE_PREFIX}${input.mapId}`) !== '1'
  } catch {
    return false
  }
}

export function markWelcomeSeeded(mapId: string): void {
  try {
    localStorage.setItem(`${WELCOME_STORAGE_PREFIX}${mapId}`, '1')
  } catch {
    /* ignore storage limits */
  }
}

export function buildWelcomePagePayload(lang: 'en' | 'ar' | 'de'): {
  title: string
  settings: PageSettings
  contentJson: PageJsonContent
} {
  const copy = {
    en: {
      title: 'Welcome to Pages',
      introBefore: 'Start writing anywhere, type ',
      introHighlight: '/',
      introAfter: ' for blocks, or switch back to the concept map anytime.',
      calloutTitle: 'Study faster',
      calloutBody: 'Write question >> answer lines or highlight key ideas to practice with spaced repetition.',
      todo1: 'Try highlighting a word or picking a notebook look',
      todo2: 'Link concepts across pages and your map with [[',
      eqHeading: 'Equations & doodles',
    },
    ar: {
      title: 'أهلاً بك في الصفحات',
      introBefore: 'ابدأ الكتابة بحرية، اكتب ',
      introHighlight: '/',
      introAfter: ' لإدراج الكتل، أو ارجع إلى خريطة المفاهيم في أي وقت.',
      calloutTitle: 'ادرس بذكاء',
      calloutBody: 'اكتب سطوراً بصيغة السؤال >> الإجابة لإنشاء بطاقات مراجعة متباعدة تلقائياً.',
      todo1: 'جرّب تظليل كلمة أو اختيار مظهر دفتر مناسب',
      todo2: 'اربط المفاهيم بين الصفحات والخريطة عبر [[',
      eqHeading: 'المعادلات والملصقات',
    },
    de: {
      title: 'Willkommen bei Seiten',
      introBefore: 'Schreibe einfach los, tippe ',
      introHighlight: '/',
      introAfter: ' für Blöcke oder wechsle jederzeit zurück zur Konzeptkarte.',
      calloutTitle: 'Schneller lernen',
      calloutBody: 'Schreibe Frage >> Antwort-Zeilen, um automatisch Lernkarten zu erstellen.',
      todo1: 'Markiere ein Wort oder wähle einen Notizbuch-Look',
      todo2: 'Verknüpfe Ideen zwischen Seiten und Karte mit [[',
      eqHeading: 'Formeln & Sticker',
    },
  }[lang]

  return {
    title: copy.title,
    settings: { lang, paper: 'ruled', palette: 'mint-teal' },
    contentJson: {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: copy.introBefore },
            {
              type: 'text',
              marks: [{ type: 'highlight', attrs: { color: 'yellow', style: 'marker' } }],
              text: copy.introHighlight,
            },
            { type: 'text', text: copy.introAfter },
          ],
        },
        {
          type: 'callout',
          attrs: { variant: 'tip', color: 'mint', shape: 'solid', title: copy.calloutTitle },
          content: [{ type: 'paragraph', content: [{ type: 'text', text: copy.calloutBody }] }],
        },
        {
          type: 'taskList',
          content: [
            {
              type: 'taskItem',
              attrs: { checked: false },
              content: [{ type: 'paragraph', content: [{ type: 'text', text: copy.todo1 }] }],
            },
            {
              type: 'taskItem',
              attrs: { checked: false },
              content: [{ type: 'paragraph', content: [{ type: 'text', text: copy.todo2 }] }],
            },
          ],
        },
        {
          type: 'heading',
          attrs: { level: 2 },
          content: [{ type: 'text', text: copy.eqHeading }],
        },
        {
          type: 'mathBlock',
          attrs: { latex: 'E = mc^2', box: 'box', label: false },
        },
        {
          type: 'paragraph',
          content: [{ type: 'sticker', attrs: { id: 'star', size: 42, flip: false } }],
        },
      ],
    },
  }
}

export async function maybeSeedWelcomePage(input: {
  mapId: string
  canEdit: boolean
  pagesEnabled: boolean
  profileCreatedAt: string | null | undefined
  lang: 'en' | 'ar' | 'de'
}): Promise<PageRow | null> {
  const store = usePagesStore.getState()
  if (
    !shouldSeedWelcomePage({
      mapId: input.mapId,
      canEdit: input.canEdit,
      pagesEnabled: input.pagesEnabled,
      profileCreatedAt: input.profileCreatedAt,
      pages: store.pages,
    })
  ) {
    return null
  }
  markWelcomeSeeded(input.mapId)
  const payload = buildWelcomePagePayload(input.lang)
  return store.createEntry({
    kind: 'page',
    parentId: null,
    title: payload.title,
    icon: 'lucide:sparkles',
    settings: payload.settings,
    contentJson: payload.contentJson,
  })
}
