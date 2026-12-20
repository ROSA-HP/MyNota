import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import type { Editor } from '@tiptap/core'
import { Layers, Moon, MoveUpRight, Palette, Printer, Sun } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import * as Y from 'yjs'
import { Badge, Button, Logo } from '@/components/ui'
import { AnnotationOverlay, getAnnotationBridge } from '@/features/pages/annotations/AnnotationOverlay'
import { AnnotationsPanel } from '@/features/pages/annotations/AnnotationsPanel'
import { upsertAnnotation } from '@/features/pages/annotations/annDoc'
import { useAnnotationUi } from '@/features/pages/annotations/annStore'
import { DEFAULT_ARROW_STYLE } from '@/features/pages/annotations/schema'
import { buildFlowChainNode } from '@/features/pages/editor/FlowChainNodes'
import { PageEditor } from '@/features/pages/editor/PageEditor'
import { StickerSvg } from '@/features/pages/editor/StickerNode'
import '@/features/pages/notebook/fonts.css'
import '@/features/pages/notebook/notebook.css'
import { NOTEBOOK_LOOKS, matchesLook } from '@/features/pages/notebook/looks'
import {
  NotebookRingsOverlay,
  PaperclipSvg,
  SketchFilterDef,
  WashiTapeStrip,
} from '@/features/pages/notebook/NotebookDecorations'
import {
  PAGE_PAPERS,
  normalizeNotebookSettings,
} from '@/features/pages/notebook/settings'
import { StylePanel } from '@/features/pages/notebook/StylePanel'
import { STICKER_CATALOG } from '@/features/pages/stickers/catalog'
import { usePreferences } from '@/features/settings/preferencesStore'
import { cn } from '@/lib/cn'
import type { PageJsonContent, PageSettings } from '@/lib/database.types'
import { LANGUAGES, resolveTheme } from '@/lib/preferences'

type SampleLang = 'en' | 'ar' | 'de'

const SPECIMEN_TITLES: Record<SampleLang, string> = {
  en: 'Optics & Wave Interference',
  de: 'Organische Chemie: Säuren & Ester (Übersicht)',
  ar: 'انقسام الخلية والوراثة الخلوية',
}

function buildSpecimenDoc(lang: SampleLang): PageJsonContent {
  if (lang === 'ar') {
    return {
      type: 'doc',
      content: [
        {
          type: 'heading',
          attrs: { level: 1, deco: 'number', uid: 'spec-h1' },
          content: [{ type: 'text', text: 'الطور التمهيدي والانقسام المتساوي' }],
        },
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'تتضاعف المادة الوراثية بدقة، ويُعدّ ' },
            {
              type: 'text',
              marks: [{ type: 'highlight', attrs: { color: 'palette', style: 'marker' } }],
              text: 'تكثّف الكروماتين إلى كروموسومات مرئية عبر عدة أطوار متتالية من الانقسام',
            },
            { type: 'text', text: ' الخطوة الأساسية لضمان توزيع متساوٍ بين الخليتين البنتين.' },
          ],
        },
        {
          type: 'callout',
          attrs: {
            uid: 'spec-formula',
            variant: 'definition',
            color: 'sky',
            shape: 'solid',
            title: 'تعريف الكروماتيد الشقيق',
            tape: { pos: 'top-center', pattern: 'stripes' },
          },
          content: [
            {
              type: 'paragraph',
              content: [
                {
                  type: 'text',
                  text: 'نسختان متطابقتان من الحمض النووي ترتبطان عند السنترومير قبل انفصالهما في الطور الانفصالي.',
                },
              ],
            },
          ],
        },
        {
          type: 'heading',
          attrs: { level: 2, deco: 'brush', uid: 'spec-h2' },
          content: [{ type: 'text', text: 'المراحل الرئيسية للمراجعة' }],
        },
        buildFlowChainNode(
          ['الطور البيني', 'التمهيدي', 'الاستوائي', 'الانفصالي'],
          { direction: 'row', arrow: 'curved', numbered: true, color: 'palette' },
        ),
        {
          type: 'bulletList',
          content: [
            {
              type: 'listItem',
              content: [
                {
                  type: 'paragraph',
                  content: [
                    { type: 'text', text: 'الطور الاستوائي: تصطف الكروموسومات في منتصف الخلية ' },
                    { type: 'sticker', attrs: { id: 'dna', size: 1.5, color: 'palette' } },
                  ],
                },
              ],
            },
            {
              type: 'listItem',
              content: [
                {
                  type: 'paragraph',
                  content: [
                    { type: 'text', text: 'الطور الانفصالي: تنفصل الكروماتيدات نحو القطبين ' },
                    {
                      type: 'text',
                      marks: [{ type: 'highlight', attrs: { color: 'mint', style: 'underline' } }],
                      text: 'بفعل خيوط المغزل الدقيقة',
                    },
                    { type: 'text', text: '.' },
                  ],
                },
              ],
            },
          ],
        },
        { type: 'horizontalRule', attrs: { style: 'stars' } },
        {
          type: 'callout',
          attrs: {
            variant: 'sticky',
            color: 'yellow',
            shape: 'solid',
            title: 'ملاحظة مهمة للامتحان',
            tape: { pos: 'top-right', pattern: 'dots' },
            clip: true,
          },
          content: [
            {
              type: 'paragraph',
              content: [
                { type: 'text', text: 'الانقسام المتساوي يحافظ على العدد الثنائي ' },
                { type: 'mathInline', attrs: { latex: '2n' } },
                { type: 'text', text: ' للكروموسومات ← خلية مطابقة.' },
              ],
            },
          ],
        },
        {
          type: 'mathBlock',
          attrs: {
            uid: 'spec-math',
            latex: 'P(A \\mid B) = \\frac{P(B \\mid A)\\,P(A)}{P(B)}',
            label: true,
            box: 'box',
            ink: 'ink-teal',
          },
        },
        {
          type: 'table',
          attrs: {
            uid: 'spec-table',
            style: 'bands',
            zebra: true,
            stickyHeader: false,
            stickyFirstCol: false,
            caption: 'مقارنة سريعة بين الانقسامين',
            cards: 'rowKey',
          },
          content: [
            {
              type: 'tableRow',
              content: [
                { type: 'tableHeader', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'المعيار' }] }] },
                { type: 'tableHeader', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'الانقسام المتساوي' }] }] },
                { type: 'tableHeader', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'الانقسام المنصف' }] }] },
              ],
            },
            {
              type: 'tableRow',
              content: [
                { type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'عدد الخلايا' }] }] },
                { type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: '2' }] }] },
                { type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: '4' }] }] },
              ],
            },
          ],
        },
        {
          type: 'cornell',
          content: [
            {
              type: 'cornellHeader',
              attrs: { subject: 'الأحياء', topic: 'الانقسام الخلوي', date: '2026-12-20', className: '12-أ' },
            },
            {
              type: 'cornellCues',
              content: [{ type: 'paragraph', content: [{ type: 'text', marks: [{ type: 'bold' }], text: 'Q: ' }, { type: 'text', text: 'ما أهمية الطور الاستوائي؟' }] }],
            },
            {
              type: 'cornellNotes',
              content: [{ type: 'paragraph', content: [{ type: 'text', text: 'تصطف الكروموسومات في خط الاستواء لضمان التوزيع المتساوي.' }] }],
            },
            {
              type: 'cornellSummary',
              content: [{ type: 'paragraph', content: [{ type: 'text', text: 'الانقسام المتساوي ينتج خليتين متماثلتين وراثيًا.' }] }],
            },
          ],
        },
      ],
    }
  }

  if (lang === 'de') {
    return {
      type: 'doc',
      content: [
        {
          type: 'heading',
          attrs: { level: 1, deco: 'number', uid: 'spec-h1' },
          content: [{ type: 'text', text: 'Carbonsäuren & Veresterungs-Gleichgewicht' }],
        },
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Bei säurekatalysierten Reaktionen entsteht durch ' },
            {
              type: 'text',
              marks: [{ type: 'highlight', attrs: { color: 'palette', style: 'marker' } }],
              text: 'nucleophilen Angriff eines Alkohols auf das protonierte Carbonyl-Kohlenstoffatom ein charakteristischer Ester',
            },
            { type: 'text', text: ' samt Abspaltung von Wasser (H₂O) im dynamischen Gleichgewicht.' },
          ],
        },
        {
          type: 'callout',
          attrs: {
            uid: 'spec-formula',
            variant: 'warning',
            color: 'coral',
            shape: 'dashed',
            title: 'Prüfungsfalle: Ausbeute',
            clip: true,
          },
          content: [
            {
              type: 'paragraph',
              content: [
                {
                  type: 'text',
                  text: 'Ohne Wasserentzug bleibt das Gleichgewicht bei ca. 67 % stehen — stöchiometrische Überschüsse erhöhen die Ausbeute.',
                },
              ],
            },
          ],
        },
        {
          type: 'heading',
          attrs: { level: 2, deco: 'bar' },
          content: [{ type: 'text', text: 'Eigenschaften im Überblick' }],
        },
        {
          type: 'bulletList',
          content: [
            {
              type: 'listItem',
              content: [
                {
                  type: 'paragraph',
                  content: [
                    { type: 'text', text: 'Wasserstoffbrücken erhöhen den Siedepunkt deutlich ' },
                    { type: 'sticker', attrs: { id: 'flask', size: 1.5, color: 'palette' } },
                  ],
                },
              ],
            },
            {
              type: 'listItem',
              content: [
                {
                  type: 'paragraph',
                  content: [
                    { type: 'text', text: 'Kurzkettige Ester riechen fruchtig und sind ' },
                    {
                      type: 'text',
                      marks: [{ type: 'highlight', attrs: { color: 'sky', style: 'box' } }],
                      text: 'schlecht wasserlöslich',
                    },
                    { type: 'text', text: '.' },
                  ],
                },
              ],
            },
          ],
        },
        { type: 'horizontalRule', attrs: { style: 'wavy' } },
        buildFlowChainNode(
          ['Säure + Alkohol', 'Protonierung', 'Ester + H₂O'],
          { direction: 'row', arrow: 'doodle', numbered: true, color: 'palette' },
        ),
        {
          type: 'mathBlock',
          attrs: {
            uid: 'spec-math',
            latex: '\\ce{CH3COOH + C2H5OH <=> CH3COOC2H5 + H2O}',
            label: true,
            box: 'box',
            ink: 'ink-blue',
          },
        },
        {
          type: 'columns',
          attrs: { count: 2, ratio: [50, 50], divider: true },
          content: [
            {
              type: 'column',
              content: [
                {
                  type: 'paragraph',
                  content: [
                    { type: 'text', marks: [{ type: 'bold' }], text: 'Hinreaktion: ' },
                    { type: 'text', text: 'Säure + Alkohol → Ester + Wasser.' },
                  ],
                },
              ],
            },
            {
              type: 'column',
              content: [
                {
                  type: 'paragraph',
                  content: [
                    { type: 'text', marks: [{ type: 'bold' }], text: 'Rückreaktion: ' },
                    { type: 'text', text: 'Verseifung bzw. Hydrolyse bei Wasserüberschuss.' },
                  ],
                },
              ],
            },
          ],
        },
      ],
    }
  }

  return {
    type: 'doc',
    content: [
      {
        type: 'heading',
        attrs: { level: 1, deco: 'number', uid: 'spec-h1' },
        content: [{ type: 'text', text: 'Refraction & Snell’s Law' }],
      },
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'When light crosses a boundary between media, ' },
          {
            type: 'text',
            marks: [{ type: 'highlight', attrs: { color: 'palette', style: 'marker' } }],
            text: 'the ratio of the sines of incidence and refraction remains strictly constant for any given pair of transparent materials',
          },
          { type: 'text', text: ', bending toward the normal in denser glass.' },
        ],
      },
      {
        type: 'callout',
        attrs: {
          uid: 'spec-formula',
          variant: 'formula',
          color: 'palette',
          shape: 'solid',
          title: 'Key Formula',
          tape: { pos: 'top-center', pattern: 'stripes' },
        },
        content: [
          {
            type: 'paragraph',
            content: [
              { type: 'text', marks: [{ type: 'bold' }], text: 'n₁ · sin(θ₁) = n₂ · sin(θ₂)' },
              { type: 'text', text: '   where n = c / v is the refractive index. ' },
              { type: 'sticker', attrs: { id: 'prism', size: 1.5, color: 'palette' } },
            ],
          },
        ],
      },
      {
        type: 'heading',
        attrs: { level: 2, deco: 'pill', uid: 'spec-h2' },
        content: [{ type: 'text', text: 'Highlight Styles & Doodles' }],
      },
      buildFlowChainNode(
        ['Incident Ray', 'Boundary', 'Refracted Ray', 'Phase Shift'],
        { direction: 'row', arrow: 'curved', numbered: true, color: 'palette' },
      ),
      {
        type: 'bulletList',
        content: [
          {
            type: 'listItem',
            content: [
              {
                type: 'paragraph',
                content: [
                  {
                    type: 'text',
                    marks: [{ type: 'highlight', attrs: { color: 'coral', style: 'wavy' } }],
                    text: 'Wavy emphasis marks',
                  },
                  { type: 'text', text: ' highlight exam traps without hiding lines below.' },
                ],
              },
            ],
          },
          {
            type: 'listItem',
            content: [
              {
                type: 'paragraph',
                content: [
                  {
                    type: 'text',
                    marks: [{ type: 'highlight', attrs: { color: 'mint', style: 'underline' } }],
                    text: 'Marker underline strokes',
                  },
                  { type: 'text', text: ' keep multi-line formulas legible ' },
                  { type: 'sticker', attrs: { id: 'lightbulb', size: 1.4, color: 'yellow' } },
                ],
              },
            ],
          },
          {
            type: 'listItem',
            content: [
              {
                type: 'paragraph',
                content: [
                  {
                    type: 'text',
                    marks: [{ type: 'highlight', attrs: { color: 'lavender', style: 'box' } }],
                    text: 'Boxed key terms',
                  },
                  { type: 'text', text: ' stand out quickly during exam cramming.' },
                ],
              },
            ],
          },
        ],
      },
      { type: 'horizontalRule', attrs: { style: 'wavy' } },
      {
        type: 'heading',
        attrs: { level: 3, deco: 'tab' },
        content: [{ type: 'text', text: 'Double-Slit Conditions' }],
      },
        {
          type: 'callout',
          attrs: {
            variant: 'sticky',
            color: 'yellow',
            shape: 'solid',
            title: 'Sticky Note',
            tape: { pos: 'top-center', pattern: 'stripes' },
            clip: true,
          },
          content: [
            {
              type: 'paragraph',
              content: [
                {
                  type: 'text',
                  text: 'Constructive fringes appear when path difference ',
                },
                { type: 'mathInline', attrs: { latex: '\\Delta = m\\lambda' } },
                { type: 'text', text: ' → bright band. ' },
                { type: 'sticker', attrs: { id: 'star', size: 1.3, color: 'orange' } },
              ],
            },
          ],
        },
        {
          type: 'mathBlock',
          attrs: {
            uid: 'spec-math',
            latex: 'n_1 \\sin\\theta_1 = n_2 \\sin\\theta_2',
            label: true,
            box: 'box',
            ink: 'ink-teal',
          },
        },
        {
          type: 'mathBlock',
          attrs: {
            latex: '\\ce{2H2 + O2 -> 2H2O}',
            label: true,
            box: 'underline',
            ink: 'ink-blue',
          },
        },
        {
          type: 'table',
          attrs: {
            uid: 'spec-table',
            style: 'sketch',
            zebra: true,
            stickyHeader: false,
            stickyFirstCol: false,
            caption: 'Refractive indices at 589 nm',
            cards: 'rowKey',
          },
          content: [
            {
              type: 'tableRow',
              content: [
                { type: 'tableHeader', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Medium' }] }] },
                { type: 'tableHeader', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Index n' }] }] },
                { type: 'tableHeader', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Speed v' }] }] },
              ],
            },
            {
              type: 'tableRow',
              content: [
                { type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Air' }] }] },
                { type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: '1.0003' }] }] },
                { type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'mathInline', attrs: { latex: 'c / 1.00' } }] }] },
              ],
            },
            {
              type: 'tableRow',
              content: [
                { type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Crown glass' }] }] },
                { type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: '1.52' }] }] },
                { type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'mathInline', attrs: { latex: 'c / 1.52' } }] }] },
              ],
            },
          ],
        },
        {
          type: 'columns',
          attrs: { count: 2, ratio: [50, 50], divider: true },
          content: [
            {
              type: 'column',
              content: [
                {
                  type: 'paragraph',
                  content: [
                    { type: 'text', marks: [{ type: 'bold' }], text: 'Constructive: ' },
                    { type: 'text', text: 'Waves arrive in phase → amplitudes reinforce.' },
                  ],
                },
              ],
            },
            {
              type: 'column',
              content: [
                {
                  type: 'paragraph',
                  content: [
                    { type: 'text', marks: [{ type: 'bold' }], text: 'Destructive: ' },
                    { type: 'text', text: 'Half-wavelength offset → waves cancel.' },
                  ],
                },
              ],
            },
          ],
        },
        {
          type: 'cornell',
          content: [
            {
              type: 'cornellHeader',
              attrs: { subject: 'Physics', topic: 'Wave Optics', date: '2026-12-20', className: 'PHYS-201' },
            },
            {
              type: 'cornellCues',
              content: [{ type: 'paragraph', content: [{ type: 'text', marks: [{ type: 'bold' }], text: 'Q: ' }, { type: 'text', text: 'When does total internal reflection happen?' }] }],
            },
            {
              type: 'cornellNotes',
              content: [{ type: 'paragraph', content: [{ type: 'text', text: 'When moving from denser to rarer medium with angle above the critical angle θc.' }] }],
            },
            {
              type: 'cornellSummary',
              content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Snell’s law governs refraction; interference depends on phase difference Δ.' }] }],
            },
          ],
        },
      ],
    }
  }

/** Development-only gallery to inspect every Notebook look, paper, heading deco, callout, highlight & sticker in light/dark & EN/AR/DE. */
export function NotebookGalleryPage() {
  const { t, i18n } = useTranslation()
  const theme = usePreferences((s) => s.theme)
  const language = usePreferences((s) => s.language)
  const toggleTheme = usePreferences((s) => s.toggleTheme)
  const setLanguage = usePreferences((s) => s.setLanguage)
  const resolved = resolveTheme(theme)

  const [settings, setSettings] = useState<PageSettings>(() => ({
    ...(NOTEBOOK_LOOKS[0]?.settings ?? {}),
  }))
  const [styleOpen, setStyleOpen] = useState(false)
  const [sampleLang, setSampleLang] = useState<SampleLang>('en')
  const [editorInst, setEditorInst] = useState<Editor | null>(null)
  const specimenSheetRef = useRef<HTMLDivElement>(null)
  const annTool = useAnnotationUi((s) => s.tool)
  const setAnnTool = useAnnotationUi((s) => s.setTool)
  const annPanelOpen = useAnnotationUi((s) => s.panelOpen)
  const setAnnPanelOpen = useAnnotationUi((s) => s.setPanelOpen)

  const annDoc = useMemo(() => {
    const d = new Y.Doc()
    const isAr = sampleLang === 'ar'
    const isDe = sampleLang === 'de'
    upsertAnnotation(d, {
      id: 'demo-arrow-1',
      type: 'arrow',
      color: 'palette',
      from: { kind: 'block', uid: 'spec-h1', side: 'right', dx: 0, dy: 0 },
      to: { kind: 'block', uid: 'spec-formula', side: 'right', dx: 0, dy: 0 },
      label: isAr ? 'تعريف' : isDe ? 'Wichtig' : 'Key rule',
      style: { ...DEFAULT_ARROW_STYLE, color: 'palette', curve: 'auto' },
      size: 44,
      rotation: 0,
      width: 180,
      z: 2,
      locked: false,
      createdAt: 1,
      updatedAt: 1,
    })
    if (!isDe) {
      upsertAnnotation(d, {
        id: 'demo-arrow-2',
        type: 'arrow',
        color: 'ink-orange',
        from: { kind: 'block', uid: 'spec-math', side: 'right', dx: 0, dy: 0 },
        to: { kind: 'cell', uid: 'spec-table', side: 'right', dx: 0, dy: 0 },
        label: '',
        style: { ...DEFAULT_ARROW_STYLE, color: 'ink-orange', dash: 'dashed', curve: 'auto' },
        size: 44,
        rotation: 0,
        width: 180,
        z: 3,
        locked: false,
        createdAt: 2,
        updatedAt: 2,
      })
    }
    upsertAnnotation(d, {
      id: 'demo-circle-1',
      type: 'circle',
      color: 'ink-red',
      anchor: { kind: 'block', uid: 'spec-math', side: 'auto', dx: 0, dy: 0 },
      style: { ...DEFAULT_ARROW_STYLE, color: 'ink-red', headEnd: 'none', width: 2 },
      size: 44,
      rotation: 0,
      width: 180,
      z: 1,
      locked: false,
      createdAt: 3,
      updatedAt: 3,
    })
    upsertAnnotation(d, {
      id: 'demo-brace-1',
      type: 'brace',
      color: 'palette',
      anchor: { kind: 'block', uid: 'spec-formula', side: 'left', dx: 0, dy: 0 },
      label: isAr ? 'مهم' : isDe ? 'Merke' : 'Exam',
      style: { ...DEFAULT_ARROW_STYLE, color: 'palette', headEnd: 'none' },
      size: 44,
      rotation: 0,
      width: 180,
      z: 1,
      locked: false,
      createdAt: 4,
      updatedAt: 4,
    })
    upsertAnnotation(d, {
      id: 'demo-note-1',
      type: 'note',
      text: isAr
        ? 'تذكّر: ارسم الأسهم بين الفقرات والخلايا!'
        : isDe
          ? 'Tipp: Pfeile folgen automatisch dem Text!'
          : 'Tip: drag a dot or hit A to connect arrows that follow edits!',
      color: 'yellow',
      anchor: { kind: 'block', uid: 'spec-formula', side: 'right', dx: 12, dy: -16 },
      size: 44,
      width: 175,
      height: 90,
      rotation: -2,
      z: 4,
      locked: false,
      createdAt: 5,
      updatedAt: 5,
    })
    upsertAnnotation(d, {
      id: 'demo-sticker-1',
      type: 'sticker',
      stickerId: 'star',
      anchor: { kind: 'block', uid: 'spec-h1', side: 'left', dx: -24, dy: -14 },
      size: 38,
      rotation: -10,
      width: 44,
      color: 'palette',
      z: 5,
      locked: false,
      createdAt: 6,
      updatedAt: 6,
    })
    return d
  }, [sampleLang])

  useEffect(() => () => annDoc.destroy(), [annDoc])

  const nb = normalizeNotebookSettings(settings)
  const specimenDoc = useMemo(() => buildSpecimenDoc(sampleLang), [sampleLang])
  const showMargin = nb.paper === 'margin' || nb.paper === 'cornell'
  const activeUiLang = (i18n.language?.slice(0, 2) || 'en') as 'en' | 'ar' | 'de'

  const handleLangSelect = (lang: SampleLang) => {
    setSampleLang(lang)
    setLanguage(lang)
  }

  return (
    <div className="min-h-dvh bg-paper text-ink">
      <header className="mynota-print-hide sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b-2 border-line bg-surface px-4 py-3 sm:px-8">
        <div className="flex items-center gap-3">
          <Logo />
          <Badge tone="brand">Notebook Gallery ({resolved})</Badge>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Language"
            className="flex overflow-hidden rounded-neo border-2 border-line bg-paper-sunken"
          >
            {LANGUAGES.map((lang) => (
              <button
                key={lang}
                type="button"
                aria-pressed={language === lang}
                onClick={() => handleLangSelect(lang as SampleLang)}
                className={
                  language === lang
                    ? 'cursor-pointer bg-selected px-3 py-1.5 text-xs font-bold text-selected-ink uppercase'
                    : 'cursor-pointer px-3 py-1.5 text-xs font-bold text-ink-muted uppercase hover:text-ink'
                }
              >
                {lang}
              </button>
            ))}
          </div>

          <Button
            variant="secondary"
            size="sm"
            icon={resolved === 'dark' ? <Sun size={15} aria-hidden /> : <Moon size={15} aria-hidden />}
            onClick={() => toggleTheme()}
          >
            {resolved === 'dark' ? 'Light' : 'Dark'}
          </Button>

          <Button
            variant="secondary"
            size="sm"
            icon={<Printer size={15} aria-hidden />}
            onClick={() => window.print()}
          >
            {t('pages.header.print')}
          </Button>

          <Button
            variant={annTool === 'arrow' ? 'primary' : 'secondary'}
            size="sm"
            icon={<MoveUpRight size={15} aria-hidden />}
            onClick={() => setAnnTool(annTool === 'arrow' ? 'select' : 'arrow')}
          >
            {t('pages.ann.arrowTool')}
          </Button>

          <Button
            variant={annPanelOpen ? 'primary' : 'secondary'}
            size="sm"
            icon={<Layers size={15} aria-hidden />}
            onClick={() => setAnnPanelOpen(!annPanelOpen)}
          >
            {t('pages.ann.panelTitle')}
          </Button>

          <Button
            variant="primary"
            size="sm"
            icon={<Palette size={15} aria-hidden />}
            onClick={() => setStyleOpen((o) => !o)}
          >
            {t('pages.header.style')}
          </Button>
        </div>
      </header>

      <main className="mynota-nb-desk space-y-10 px-4 py-8 sm:px-8">
        {/* All 7 Notebook Looks Grid */}
        <section className="mynota-print-hide mx-auto max-w-6xl space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h1 className="text-2xl font-bold tracking-tight">7 Notebook Looks Matrix</h1>
              <p className="text-sm text-ink-muted">
                Click any look to inspect it on the interactive sheet below. Toggle Light/Dark or EN/AR/DE above.
              </p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {NOTEBOOK_LOOKS.map((look) => {
              const active = matchesLook(settings, look)
              const lSettings = look.settings
              return (
                <button
                  key={look.id}
                  type="button"
                  onClick={() => setSettings({ ...lSettings })}
                  className={cn(
                    'flex cursor-pointer flex-col overflow-hidden rounded-neo-lg border-2 text-start transition-transform hover:-translate-y-0.5',
                    active ? 'border-brand ring-2 ring-brand neo-shadow' : 'border-line bg-surface neo-shadow-sm',
                  )}
                >
                  <div
                    className="mynota-page-sheet relative w-full overflow-hidden rounded-none border-0 shadow-none"
                    data-nb-palette={lSettings.palette}
                    data-nb-font={lSettings.fontPair}
                    data-nb-rings={lSettings.rings}
                    style={{ '--zoom': 0.9 } as CSSProperties}
                  >
                    <div
                      className="mynota-sheet-paper mynota-mini-look-paper"
                      data-nb-paper={lSettings.paper}
                    >
                      <NotebookRingsOverlay rings={lSettings.rings} />
                      {(lSettings.paper === 'margin' || lSettings.paper === 'cornell') && (
                        <div className="mynota-sheet-margin-line" aria-hidden="true" />
                      )}
                      <div
                        className="mynota-title-wrap mb-2"
                        data-nb-title-style={lSettings.titleStyle}
                      >
                        <div
                          className="truncate text-base font-bold"
                          style={{
                            fontFamily: 'var(--nb-font-heading)',
                            color: 'var(--nb-title)',
                          }}
                        >
                          {t(look.labelKey)}
                        </div>
                      </div>
                      <p
                        className="text-xs leading-relaxed"
                        style={{
                          fontFamily: 'var(--nb-font-body)',
                          color: 'var(--nb-ink)',
                        }}
                      >
                        <span className="mynota-hl" data-hl-color="palette" data-hl-style="marker">
                          n₁ sin θ₁ = n₂ sin θ₂
                        </span>{' '}
                        · Snell’s Law
                      </p>
                      <div className="mt-2 flex items-center gap-1.5">
                        <span
                          className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                          style={{
                            backgroundColor: 'var(--nb-a)',
                            color: 'var(--nb-on-a)',
                          }}
                        >
                          {t(`pages.style.papers.${lSettings.paper}`)}
                        </span>
                        <span
                          className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                          style={{
                            backgroundColor: 'var(--nb-b)',
                            color: 'var(--nb-ink)',
                          }}
                        >
                          {t(`pages.style.rings.${lSettings.rings}`)}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="border-t border-line-subtle bg-surface px-3 py-2">
                    <div className="text-xs font-bold text-ink">{t(look.labelKey)}</div>
                    <div className="truncate text-[11px] text-ink-muted">{t(look.descKey)}</div>
                  </div>
                </button>
              )
            })}
          </div>
        </section>

        {/* Interactive Specimen Sheet */}
        <section className="mx-auto max-w-5xl space-y-4">
          <div className="mynota-print-hide flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xl font-bold">Live Specimen Sheet</h2>
            <div className="flex flex-wrap gap-1.5">
              {PAGE_PAPERS.map((paper) => (
                <button
                  key={paper}
                  type="button"
                  onClick={() => setSettings((s) => ({ ...s, paper }))}
                  className={cn(
                    'h-7 cursor-pointer rounded-neo border px-2.5 text-xs font-bold',
                    nb.paper === paper
                      ? 'border-line bg-selected text-selected-ink'
                      : 'border-line-soft bg-surface text-ink-muted hover:text-ink',
                  )}
                >
                  {t(`pages.style.papers.${paper}`)}
                </button>
              ))}
            </div>
          </div>

          <div className="mynota-nb-container" data-nb-width={nb.width} style={{ '--zoom': 1 } as CSSProperties}>
            {nb.sketchy && <SketchFilterDef />}
            <article
              className="mynota-page-sheet"
              data-nb-palette={nb.palette}
              data-nb-font={nb.fontPair}
              data-nb-rings={nb.rings}
              data-nb-bullet={nb.bulletStyle}
              data-nb-title-style={nb.titleStyle}
            >
              <div ref={specimenSheetRef} className="mynota-sheet-paper" data-nb-paper={nb.paper}>
                <NotebookRingsOverlay rings={nb.rings} />
                {showMargin && <div className="mynota-sheet-margin-line" aria-hidden="true" />}
                <div
                  className="mynota-sheet-border-layer"
                  data-nb-border={nb.border}
                  data-nb-sketchy={String(nb.sketchy)}
                  aria-hidden="true"
                />
                <div className="mynota-sheet-inner">
                  <div className="mynota-title-wrap" data-nb-title-style={nb.titleStyle}>
                    {nb.titleStyle === 'tape' && <WashiTapeStrip position="top-center" pattern="stripes" />}
                    <div dir="auto" lang={sampleLang} className="mynota-title-input">
                      {SPECIMEN_TITLES[sampleLang]}
                    </div>
                  </div>
                  <PageEditor
                    key={`gallery:${sampleLang}`}
                    pageId={`gallery-${sampleLang}`}
                    lang={sampleLang}
                    yDoc={annDoc}
                    staticContent={specimenDoc}
                    canEdit={true}
                    onEditorReady={setEditorInst}
                  />
                </div>
                <AnnotationOverlay
                  doc={annDoc}
                  editor={editorInst}
                  canEdit={true}
                  sheetRef={specimenSheetRef}
                  zoom={100}
                />
              </div>
            </article>
          </div>
        </section>

        {/* Decorations & 44 SVG Stickers Showcase */}
        <section className="mynota-print-hide mx-auto max-w-6xl space-y-4 pb-12">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xl font-bold">
              44 Vector Sticker Doodles &amp; Desk Accents ({STICKER_CATALOG.length})
            </h2>
            <div
              data-nb-palette={nb.palette}
              className="flex items-center gap-4 rounded-neo border-2 border-line bg-surface px-4 py-2 neo-shadow-sm"
            >
              <div className="relative h-6 w-16 overflow-visible">
                <WashiTapeStrip pattern="stripes" className="inset-x-0 top-1/2 -translate-y-1/2 rotate-0" />
              </div>
              <div className="relative h-6 w-16 overflow-visible">
                <WashiTapeStrip pattern="dots" className="inset-x-0 top-1/2 -translate-y-1/2 rotate-0" />
              </div>
              <div className="relative h-6 w-16 overflow-visible">
                <WashiTapeStrip pattern="grid" className="inset-x-0 top-1/2 -translate-y-1/2 rotate-0" />
              </div>
              <div className="relative flex h-8 w-8 items-center justify-center">
                <PaperclipSvg />
              </div>
            </div>
          </div>

          <div
            data-nb-palette={nb.palette}
            className="grid grid-cols-4 gap-2 rounded-neo-lg border-2 border-line p-4 sm:grid-cols-6 md:grid-cols-8 lg:grid-cols-11"
            style={{ backgroundColor: 'var(--nb-paper)', color: 'var(--nb-ink)' }}
          >
            {STICKER_CATALOG.map((st) => (
              <div
                key={st.id}
                className="flex flex-col items-center justify-center gap-1 rounded-neo p-2"
                title={st.names[activeUiLang] ?? st.names.en}
              >
                <StickerSvg def={st} sizeEm={1.65} color="palette" />
                <span className="w-full truncate text-center text-[10px] font-semibold opacity-75">
                  {st.names[activeUiLang] ?? st.names.en}
                </span>
              </div>
            ))}
          </div>
        </section>
      </main>

      <StylePanel
        open={styleOpen}
        settings={settings}
        canEdit={true}
        onClose={() => setStyleOpen(false)}
        onUpdateSettings={(patch) => setSettings((cur) => ({ ...cur, ...patch }))}
      />

      <AnnotationsPanel
        canEdit={true}
        onDelete={(id) => getAnnotationBridge()?.deleteById(id)}
        onAddNote={() => getAnnotationBridge()?.addStickyNote()}
        onSelectTool={(tool) => setAnnTool(tool)}
      />
    </div>
  )
}
