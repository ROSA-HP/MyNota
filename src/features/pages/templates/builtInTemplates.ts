import type { PageJsonContent, PageSettings } from '@/lib/database.types'

export type TemplateGroup = 'study' | 'science' | 'languages' | 'planning'
export type TemplateLang = 'en' | 'ar' | 'de'

export interface BuiltInTemplate {
  id: string
  group: TemplateGroup
  previewKind:
    | 'blank'
    | 'cornell'
    | 'lecture'
    | 'columns3'
    | 'formula'
    | 'vocab'
    | 'lab'
    | 'problem'
    | 'cause'
    | 'timeline'
    | 'summary'
    | 'plan'
    | 'book'
  names: Record<TemplateLang, string>
  descriptions: Record<TemplateLang, string>
  build: (lang: TemplateLang) => {
    title: string
    settings: PageSettings
    contentJson: PageJsonContent
  }
}

const p = (text = ''): PageJsonContent => ({
  type: 'paragraph',
  content: text ? [{ type: 'text', text }] : [],
})

const h = (level: 1 | 2 | 3, text: string): PageJsonContent => ({
  type: 'heading',
  attrs: { level },
  content: [{ type: 'text', text }],
})

const bullets = (items: string[]): PageJsonContent => ({
  type: 'bulletList',
  content: items.map((t) => ({ type: 'listItem', content: [p(t)] })),
})

const tasks = (items: string[]): PageJsonContent => ({
  type: 'taskList',
  content: items.map((t) => ({
    type: 'taskItem',
    attrs: { checked: false },
    content: [p(t)],
  })),
})

const table = (
  headers: string[],
  rows: string[][],
  cards: 'none' | 'vocab' = 'none',
): PageJsonContent => ({
  type: 'table',
  attrs: { cards, style: 'bands', stickyHeader: true },
  content: [
    {
      type: 'tableRow',
      content: headers.map((c) => ({ type: 'tableHeader', content: [p(c)] })),
    },
    ...rows.map((r) => ({
      type: 'tableRow',
      content: r.map((c) => ({ type: 'tableCell', content: [p(c)] })),
    })),
  ],
})

const L = {
  en: {
    blank: { name: 'Blank page', desc: 'Clean sheet with your default notebook look' },
    cornell: {
      name: 'Cornell notes',
      desc: 'Cues, notes, and bottom summary layout',
      cue: 'Q: What is the main concept?',
      note: 'Key points and supporting details go here.',
      summary: 'One-sentence summary in your own words.',
    },
    lecture: {
      name: 'Lecture notes',
      desc: 'Topic, key points, open questions, and summary',
      hOverview: 'Overview',
      hPoints: 'Key points',
      hQuestions: 'Questions & review',
      hSummary: 'Takeaway summary',
    },
    cheat: {
      name: 'Cheat sheet (3 columns)',
      desc: 'Compact 3-column sheet for fast exam review',
      col1: 'Core rules',
      col2: 'Key formulas',
      col3: 'Common traps',
    },
    formula: {
      name: 'Formula sheet',
      desc: 'Boxed KaTeX equations with variable legends',
      hCore: 'Core equations',
      eqLabel: 'Newton’s Second Law',
      vars: ['F: net force (N)', 'm: mass (kg)', 'a: acceleration (m/s²)'],
    },
    vocab: {
      name: 'Vocabulary list',
      desc: 'Vocab table + spaced repetition card lines',
      hTable: 'Word list',
      headers: ['Term', 'Meaning', 'Example'],
      rows: [
        ['die Hypothese', 'hypothesis', 'Eine neue Hypothese prüfen'],
        ['vergleichen', 'to compare', 'Zwei Methoden vergleichen'],
      ],
      hPractice: 'Quick recall cards',
      card1: 'die Hypothese >> hypothesis',
      card2: 'vergleichen >> to compare',
    },
    lab: {
      name: 'Lab report',
      desc: 'Hypothesis, materials, procedure, data table, conclusion',
      sHyp: 'Hypothesis',
      sMat: 'Materials',
      sProc: 'Procedure',
      steps: ['Prepare setup', 'Measure baseline', 'Record trials', 'Analyze error'],
      sData: 'Observations & data',
      sConc: 'Conclusion',
      headers: ['Trial', 'Measurement', 'Notes'],
    },
    problem: {
      name: 'Problem solving',
      desc: 'Given, find, plan, step-by-step math, and check',
      sGiven: 'Given',
      sFind: 'Find',
      sPlan: 'Plan & method',
      sSol: 'Solution steps',
      sCheck: 'Sanity check & units',
    },
    cause: {
      name: 'Cause & effect',
      desc: 'Flow chain plus cause, mechanism, and outcome table',
      steps: ['Trigger', 'Mechanism', 'Outcome'],
      headers: ['Cause', 'Mechanism', 'Effect'],
    },
    timeline: {
      name: 'Timeline',
      desc: 'Chronological vertical flow and milestone table',
      steps: ['Phase 1 — Beginning', 'Phase 2 — Turning point', 'Phase 3 — Outcome'],
      headers: ['Date / Era', 'Event', 'Significance'],
    },
    summary: {
      name: 'Chapter summary',
      desc: 'Big idea callout, core terms, and self-test cards',
      sBig: 'Big picture',
      sTerms: 'Core terms',
      sQuiz: 'Self-test questions',
      cardSample: 'What problem does this chapter solve? >> Explain in 2 sentences',
    },
    plan: {
      name: 'Study plan',
      desc: 'Prioritized tasks and weekly session schedule',
      sTasks: 'Priority checklist',
      todoItems: ['Review weak flashcards', 'Finish problem set', 'Summarize chapter'],
      sSched: 'Weekly schedule',
      headers: ['Day', 'Focus topic', 'Done'],
    },
    book: {
      name: 'Book notes',
      desc: 'Thesis, notable quotes, and personal reflections',
      sThesis: 'Main thesis',
      sQuotes: 'Notable quotes',
      sReflect: 'My reflections',
      quoteSample: 'Add a memorable passage from the book here.',
    },
  },
  ar: {
    blank: { name: 'صفحة فارغة', desc: 'ورقة نظيفة بمظهر الدفتر الافتراضي' },
    cornell: {
      name: 'ملاحظات كورنيل',
      desc: 'أسئلة التلميح والملاحظات والملخص السفلي',
      cue: 'س: ما الفكرة الأساسية؟',
      note: 'اكتب النقاط الرئيسية والتفاصيل هنا.',
      summary: 'ملخص موجز في جملة واحدة بأسلوبك.',
    },
    lecture: {
      name: 'ملاحظات محاضرة',
      desc: 'نظرة عامة، نقاط أساسية، أسئلة، وخلاصة',
      hOverview: 'نظرة عامة',
      hPoints: 'النقاط الأساسية',
      hQuestions: 'أسئلة ومراجعة',
      hSummary: 'الخلاصة',
    },
    cheat: {
      name: 'ملخص سريع (3 أعمدة)',
      desc: 'ورقة مراجعة مكثفة من ثلاثة أعمدة للامتحان',
      col1: 'قواعد أساسية',
      col2: 'قوانين مهمة',
      col3: 'أخطاء شائعة',
    },
    formula: {
      name: 'ورقة قوانين',
      desc: 'معادلات مؤطرة مع شرح المتغيرات',
      hCore: 'القوانين الأساسية',
      eqLabel: 'قانون نيوتن الثاني',
      vars: ['F: القوة المحصلة (N)', 'm: الكتلة (kg)', 'a: التسارع (m/s²)'],
    },
    vocab: {
      name: 'قائمة مفردات',
      desc: 'جدول مفردات مع بطاقات مراجعة تلقائية',
      hTable: 'جدول الكلمات',
      headers: ['المصطلح', 'المعنى', 'مثال'],
      rows: [
        ['الفرضية', 'تفسير أولي قابل للاختبار', 'اختبرنا الفرضية في المختبر'],
        ['الاستنتاج', 'خلاصة مبنية على الأدلة', 'وصلنا إلى استنتاج واضح'],
      ],
      hPractice: 'بطاقات استرجاع سريع',
      card1: 'الفرضية >> تفسير أولي قابل للاختبار',
      card2: 'الاستنتاج >> خلاصة مبنية على الأدلة',
    },
    lab: {
      name: 'تقرير مختبر',
      desc: 'الفرضية، الأدوات، الخطوات، البيانات، والنتيجة',
      sHyp: 'الفرضية',
      sMat: 'الأدوات والمواد',
      sProc: 'خطوات التجربة',
      steps: ['تجهيز التجربة', 'قياس القيمة المرجعية', 'تسجيل المحاولات', 'تحليل نسبة الخطأ'],
      sData: 'الملاحظات والبيانات',
      sConc: 'الاستنتاج',
      headers: ['المحاولة', 'القياس', 'ملاحظات'],
    },
    problem: {
      name: 'حل مسألة',
      desc: 'المعطيات، المطلوب، الخطة، الحل، والتحقق',
      sGiven: 'المعطيات',
      sFind: 'المطلوب',
      sPlan: 'خطة الحل',
      sSol: 'خطوات الحل',
      sCheck: 'التحقق من النتيجة والوحدات',
    },
    cause: {
      name: 'السبب والنتيجة',
      desc: 'سلسلة تدفق وجدول ربط الأسباب بالنتائج',
      steps: ['السبب', 'الآلية', 'النتيجة'],
      headers: ['السبب', 'التفسير', 'النتيجة'],
    },
    timeline: {
      name: 'خط زمني',
      desc: 'تسلسل زمني رأسي وجدول أحداث رئيسية',
      steps: ['المرحلة 1 — البداية', 'المرحلة 2 — نقطة التحول', 'المرحلة 3 — النتيجة'],
      headers: ['التاريخ / الحقبة', 'الحدث', 'الأهمية'],
    },
    summary: {
      name: 'ملخص فصل',
      desc: 'الفكرة الكبرى، المصطلحات الأساسية، وأسئلة مراجعة',
      sBig: 'الفكرة المحورية',
      sTerms: 'المصطلحات الأساسية',
      sQuiz: 'أسئلة اختبر نفسك',
      cardSample: 'ما المشكلة التي يعالجها هذا الفصل؟ >> اشرح بإيجاز',
    },
    plan: {
      name: 'خطة دراسة',
      desc: 'قائمة مهام حسب الأولوية وجدول أسبوعي',
      sTasks: 'قائمة المهام',
      todoItems: ['مراجعة البطاقات الصعبة', 'حل التمارين', 'تلخيص الفصل'],
      sSched: 'الجدول الأسبوعي',
      headers: ['اليوم', 'موضوع التركيز', 'تم'],
    },
    book: {
      name: 'ملاحظات كتاب',
      desc: 'الأطروحة الرئيسية، الاقتباسات، والأفكار الشخصية',
      sThesis: 'الأطروحة الرئيسية',
      sQuotes: 'اقتباسات مميزة',
      sReflect: 'تأملاتي الشخصية',
      quoteSample: 'أضف هنا اقتباساً ملهماً من الكتاب.',
    },
  },
  de: {
    blank: { name: 'Leere Seite', desc: 'Sauberes Blatt im Standard-Notizbuchstil' },
    cornell: {
      name: 'Cornell-Notizen',
      desc: 'Stichworte, Notizen und Zusammenfassung unten',
      cue: 'F: Was ist der Kernbegriff?',
      note: 'Wichtige Punkte und Erklärungen gehören hierher.',
      summary: 'Kurze Zusammenfassung in eigenen Worten.',
    },
    lecture: {
      name: 'Vorlesungsnotizen',
      desc: 'Überblick, Kernpunkte, offene Fragen, Fazit',
      hOverview: 'Überblick',
      hPoints: 'Kernpunkte',
      hQuestions: 'Fragen & Wiederholung',
      hSummary: 'Fazit',
    },
    cheat: {
      name: 'Spickzettel (3 Spalten)',
      desc: 'Kompakte 3-Spalten-Übersicht für Prüfungen',
      col1: 'Grundregeln',
      col2: 'Wichtige Formeln',
      col3: 'Häufige Fehler',
    },
    formula: {
      name: 'Formelsammlung',
      desc: 'Eingerahmte Formeln mit Variablen-Legende',
      hCore: 'Wichtige Gleichungen',
      eqLabel: 'Zweites Newtonsches Gesetz',
      vars: ['F: resultierende Kraft (N)', 'm: Masse (kg)', 'a: Beschleunigung (m/s²)'],
    },
    vocab: {
      name: 'Vokabelliste',
      desc: 'Vokabeltabelle plus Lernkarten-Zeilen',
      hTable: 'Wortliste',
      headers: ['Begriff', 'Bedeutung', 'Beispiel'],
      rows: [
        ['die Hypothese', 'Annahme / Vermutung', 'Eine neue Hypothese testen'],
        ['vergleichen', 'gegenüberstellen', 'Zwei Ansätze vergleichen'],
      ],
      hPractice: 'Schnelle Lernkarten',
      card1: 'die Hypothese >> Annahme / Vermutung',
      card2: 'vergleichen >> gegenüberstellen',
    },
    lab: {
      name: 'Laborbericht',
      desc: 'Hypothese, Material, Ablauf, Daten und Fazit',
      sHyp: 'Hypothese',
      sMat: 'Materialien',
      sProc: 'Durchführung',
      steps: ['Aufbau vorbereiten', 'Nullmessung', 'Messreihen erfassen', 'Fehleranalyse'],
      sData: 'Messdaten & Beobachtungen',
      sConc: 'Auswertung & Fazit',
      headers: ['Versuch', 'Messwert', 'Notizen'],
    },
    problem: {
      name: 'Aufgabenlösung',
      desc: 'Gegeben, Gesucht, Ansatz, Rechenweg und Probe',
      sGiven: 'Gegeben',
      sFind: 'Gesucht',
      sPlan: 'Lösungsansatz',
      sSol: 'Rechenweg',
      sCheck: 'Kontrolle & Einheiten',
    },
    cause: {
      name: 'Ursache & Wirkung',
      desc: 'Prozesskette plus Ursache-Wirkungs-Tabelle',
      steps: ['Auslöser', 'Mechanismus', 'Folge'],
      headers: ['Ursache', 'Mechanismus', 'Wirkung'],
    },
    timeline: {
      name: 'Zeitstrahl',
      desc: 'Vertikale Zeitreihe und Meilenstein-Tabelle',
      steps: ['Phase 1 — Auftakt', 'Phase 2 — Wendepunkt', 'Phase 3 — Ergebnis'],
      headers: ['Datum / Epoche', 'Ereignis', 'Bedeutung'],
    },
    summary: {
      name: 'Kapitelzusammenfassung',
      desc: 'Kernaussage, zentrale Begriffe und Selbsttest',
      sBig: 'Kernaussage',
      sTerms: 'Schlüsselbegriffe',
      sQuiz: 'Selbsttest-Fragen',
      cardSample: 'Welches Problem löst dieses Kapitel? >> Kurz erklären',
    },
    plan: {
      name: 'Lernplan',
      desc: 'Checkliste und Wochenübersicht',
      sTasks: 'Aufgabenliste',
      todoItems: ['Schwierige Karten wiederholen', 'Übungsblatt lösen', 'Kapitel zusammenfassen'],
      sSched: 'Wochenplan',
      headers: ['Tag', 'Schwerpunkt', 'Erledigt'],
    },
    book: {
      name: 'Buchnotizen',
      desc: 'Hauptthese, Zitate und eigene Gedanken',
      sThesis: 'Hauptthese',
      sQuotes: 'Wichtige Zitate',
      sReflect: 'Eigene Gedanken',
      quoteSample: 'Füge hier ein prägendes Zitat aus dem Buch ein.',
    },
  },
} as const

export const BUILT_IN_TEMPLATES: readonly BuiltInTemplate[] = [
  {
    id: 'blank',
    group: 'study',
    previewKind: 'blank',
    names: { en: L.en.blank.name, ar: L.ar.blank.name, de: L.de.blank.name },
    descriptions: { en: L.en.blank.desc, ar: L.ar.blank.desc, de: L.de.blank.desc },
    build: (lang) => ({
      title: '',
      settings: { lang },
      contentJson: { type: 'doc', content: [p()] },
    }),
  },
  {
    id: 'cornell',
    group: 'study',
    previewKind: 'cornell',
    names: { en: L.en.cornell.name, ar: L.ar.cornell.name, de: L.de.cornell.name },
    descriptions: { en: L.en.cornell.desc, ar: L.ar.cornell.desc, de: L.de.cornell.desc },
    build: (lang) => {
      const s = L[lang].cornell
      return {
        title: s.name,
        settings: { lang, paper: 'cornell', palette: 'mint-teal' },
        contentJson: {
          type: 'doc',
          content: [
            {
              type: 'cornell',
              content: [
                {
                  type: 'cornellHeader',
                  attrs: {
                    subject: '',
                    topic: s.name,
                    date: new Date().toISOString().slice(0, 10),
                    className: '',
                  },
                },
                { type: 'cornellCues', content: [p(s.cue)] },
                { type: 'cornellNotes', content: [p(s.note)] },
                { type: 'cornellSummary', content: [p(s.summary)] },
              ],
            },
          ],
        },
      }
    },
  },
  {
    id: 'lecture',
    group: 'study',
    previewKind: 'lecture',
    names: { en: L.en.lecture.name, ar: L.ar.lecture.name, de: L.de.lecture.name },
    descriptions: { en: L.en.lecture.desc, ar: L.ar.lecture.desc, de: L.de.lecture.desc },
    build: (lang) => {
      const s = L[lang].lecture
      return {
        title: s.name,
        settings: { lang, paper: 'ruled', palette: 'navy-ink' },
        contentJson: {
          type: 'doc',
          content: [
            h(2, s.hOverview),
            p(),
            h(2, s.hPoints),
            bullets(['', '']),
            h(2, s.hQuestions),
            {
              type: 'callout',
              attrs: { variant: 'question', color: 'lavender', shape: 'solid', title: '' },
              content: [p()],
            },
            h(2, s.hSummary),
            {
              type: 'callout',
              attrs: { variant: 'summary', color: 'mint', shape: 'solid', title: '' },
              content: [p()],
            },
          ],
        },
      }
    },
  },
  {
    id: 'cheat-sheet',
    group: 'study',
    previewKind: 'columns3',
    names: { en: L.en.cheat.name, ar: L.ar.cheat.name, de: L.de.cheat.name },
    descriptions: { en: L.en.cheat.desc, ar: L.ar.cheat.desc, de: L.de.cheat.desc },
    build: (lang) => {
      const s = L[lang].cheat
      return {
        title: s.name,
        settings: { lang, paper: 'grid', density: 'compact', width: 'wide', palette: 'cherry' },
        contentJson: {
          type: 'doc',
          content: [
            {
              type: 'columns',
              attrs: { count: 3, ratio: [33, 34, 33], divider: true },
              content: [
                { type: 'column', content: [h(3, s.col1), bullets([''])] },
                {
                  type: 'column',
                  content: [
                    h(3, s.col2),
                    { type: 'mathBlock', attrs: { latex: 'E = mc^2', box: 'box', label: false } },
                  ],
                },
                {
                  type: 'column',
                  content: [
                    h(3, s.col3),
                    {
                      type: 'callout',
                      attrs: { variant: 'warning', color: 'coral', shape: 'solid', title: '' },
                      content: [p()],
                    },
                  ],
                },
              ],
            },
          ],
        },
      }
    },
  },
  {
    id: 'formula-sheet',
    group: 'science',
    previewKind: 'formula',
    names: { en: L.en.formula.name, ar: L.ar.formula.name, de: L.de.formula.name },
    descriptions: { en: L.en.formula.desc, ar: L.ar.formula.desc, de: L.de.formula.desc },
    build: (lang) => {
      const s = L[lang].formula
      return {
        title: s.name,
        settings: { lang, paper: 'dot', palette: 'navy-ink' },
        contentJson: {
          type: 'doc',
          content: [
            h(2, s.hCore),
            {
              type: 'callout',
              attrs: { variant: 'formula', color: 'sky', shape: 'solid', title: s.eqLabel },
              content: [
                { type: 'mathBlock', attrs: { latex: 'F = m \\cdot a', box: 'none', label: true } },
                bullets([...s.vars]),
              ],
            },
            p(),
          ],
        },
      }
    },
  },
  {
    id: 'vocab-list',
    group: 'languages',
    previewKind: 'vocab',
    names: { en: L.en.vocab.name, ar: L.ar.vocab.name, de: L.de.vocab.name },
    descriptions: { en: L.en.vocab.desc, ar: L.ar.vocab.desc, de: L.de.vocab.desc },
    build: (lang) => {
      const s = L[lang].vocab
      return {
        title: s.name,
        settings: { lang, paper: 'ruled', palette: 'lavender' },
        contentJson: {
          type: 'doc',
          content: [
            h(2, s.hTable),
            table([...s.headers], s.rows.map((r) => [...r]), 'vocab'),
            h(2, s.hPractice),
            bullets([s.card1, s.card2]),
          ],
        },
      }
    },
  },
  {
    id: 'lab-report',
    group: 'science',
    previewKind: 'lab',
    names: { en: L.en.lab.name, ar: L.ar.lab.name, de: L.de.lab.name },
    descriptions: { en: L.en.lab.desc, ar: L.ar.lab.desc, de: L.de.lab.desc },
    build: (lang) => {
      const s = L[lang].lab
      return {
        title: s.name,
        settings: { lang, paper: 'grid', palette: 'mint-teal' },
        contentJson: {
          type: 'doc',
          content: [
            h(2, s.sHyp),
            {
              type: 'callout',
              attrs: { variant: 'key', color: 'yellow', shape: 'solid', title: '' },
              content: [p()],
            },
            h(2, s.sMat),
            bullets(['', '']),
            h(2, s.sProc),
            {
              type: 'flowChain',
              attrs: { direction: 'row', arrow: 'straight', cycle: false, numbered: true, color: 'palette' },
              content: s.steps.map((st) => ({ type: 'flowStep', content: [{ type: 'text', text: st }] })),
            },
            h(2, s.sData),
            table([...s.headers], [['1', '', ''], ['2', '', '']]),
            h(2, s.sConc),
            p(),
          ],
        },
      }
    },
  },
  {
    id: 'problem-solving',
    group: 'science',
    previewKind: 'problem',
    names: { en: L.en.problem.name, ar: L.ar.problem.name, de: L.de.problem.name },
    descriptions: { en: L.en.problem.desc, ar: L.ar.problem.desc, de: L.de.problem.desc },
    build: (lang) => {
      const s = L[lang].problem
      return {
        title: s.name,
        settings: { lang, paper: 'margin', palette: 'navy-ink' },
        contentJson: {
          type: 'doc',
          content: [
            h(2, s.sGiven),
            bullets(['']),
            h(2, s.sFind),
            p(),
            h(2, s.sPlan),
            p(),
            h(2, s.sSol),
            { type: 'mathBlock', attrs: { latex: 'x = ', box: 'box', label: false } },
            h(2, s.sCheck),
            p(),
          ],
        },
      }
    },
  },
  {
    id: 'cause-effect',
    group: 'study',
    previewKind: 'cause',
    names: { en: L.en.cause.name, ar: L.ar.cause.name, de: L.de.cause.name },
    descriptions: { en: L.en.cause.desc, ar: L.ar.cause.desc, de: L.de.cause.desc },
    build: (lang) => {
      const s = L[lang].cause
      return {
        title: s.name,
        settings: { lang, paper: 'blank', palette: 'cherry' },
        contentJson: {
          type: 'doc',
          content: [
            {
              type: 'flowChain',
              attrs: { direction: 'row', arrow: 'curved', cycle: false, numbered: false, color: 'palette' },
              content: s.steps.map((st) => ({ type: 'flowStep', content: [{ type: 'text', text: st }] })),
            },
            table([...s.headers], [['', '', ''], ['', '', '']]),
          ],
        },
      }
    },
  },
  {
    id: 'timeline',
    group: 'planning',
    previewKind: 'timeline',
    names: { en: L.en.timeline.name, ar: L.ar.timeline.name, de: L.de.timeline.name },
    descriptions: { en: L.en.timeline.desc, ar: L.ar.timeline.desc, de: L.de.timeline.desc },
    build: (lang) => {
      const s = L[lang].timeline
      return {
        title: s.name,
        settings: { lang, paper: 'ruled', palette: 'golden' },
        contentJson: {
          type: 'doc',
          content: [
            {
              type: 'flowChain',
              attrs: { direction: 'column', arrow: 'straight', cycle: false, numbered: true, color: 'palette' },
              content: s.steps.map((st) => ({ type: 'flowStep', content: [{ type: 'text', text: st }] })),
            },
            table([...s.headers], [['', '', ''], ['', '', '']]),
          ],
        },
      }
    },
  },
  {
    id: 'chapter-summary',
    group: 'study',
    previewKind: 'summary',
    names: { en: L.en.summary.name, ar: L.ar.summary.name, de: L.de.summary.name },
    descriptions: { en: L.en.summary.desc, ar: L.ar.summary.desc, de: L.de.summary.desc },
    build: (lang) => {
      const s = L[lang].summary
      return {
        title: s.name,
        settings: { lang, paper: 'ruled', palette: 'mint-teal' },
        contentJson: {
          type: 'doc',
          content: [
            h(2, s.sBig),
            {
              type: 'callout',
              attrs: { variant: 'summary', color: 'mint', shape: 'solid', title: '' },
              content: [p()],
            },
            h(2, s.sTerms),
            bullets(['', '']),
            h(2, s.sQuiz),
            bullets([s.cardSample]),
          ],
        },
      }
    },
  },
  {
    id: 'study-plan',
    group: 'planning',
    previewKind: 'plan',
    names: { en: L.en.plan.name, ar: L.ar.plan.name, de: L.de.plan.name },
    descriptions: { en: L.en.plan.desc, ar: L.ar.plan.desc, de: L.de.plan.desc },
    build: (lang) => {
      const s = L[lang].plan
      return {
        title: s.name,
        settings: { lang, paper: 'dot', palette: 'mint-teal' },
        contentJson: {
          type: 'doc',
          content: [
            h(2, s.sTasks),
            tasks([...s.todoItems]),
            h(2, s.sSched),
            table([...s.headers], [['Mon', '', '☐'], ['Wed', '', '☐'], ['Fri', '', '☐']]),
          ],
        },
      }
    },
  },
  {
    id: 'book-notes',
    group: 'languages',
    previewKind: 'book',
    names: { en: L.en.book.name, ar: L.ar.book.name, de: L.de.book.name },
    descriptions: { en: L.en.book.desc, ar: L.ar.book.desc, de: L.de.book.desc },
    build: (lang) => {
      const s = L[lang].book
      return {
        title: s.name,
        settings: { lang, paper: 'margin', palette: 'golden' },
        contentJson: {
          type: 'doc',
          content: [
            h(2, s.sThesis),
            {
              type: 'callout',
              attrs: { variant: 'key', color: 'yellow', shape: 'solid', title: '' },
              content: [p()],
            },
            h(2, s.sQuotes),
            { type: 'blockquote', content: [p(s.quoteSample)] },
            h(2, s.sReflect),
            p(),
          ],
        },
      }
    },
  },
]
