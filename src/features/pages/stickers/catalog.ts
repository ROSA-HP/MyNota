export type StickerGroup = 'study' | 'science' | 'math' | 'marks' | 'nature'

export interface StickerDef {
  id: string
  group: StickerGroup
  /** SVG primitive instructions rendered on a 24x24 grid with currentColor & round caps. */
  d: string[]
  circles?: Array<{ cx: number; cy: number; r: number }>
  names: { en: string; ar: string; de: string }
  keywords: { en: string[]; ar: string[]; de: string[] }
}

/**
 * 44 original stroke-only SVG study doodles (currentColor, round caps, 24×24 viewBox).
 */
export const STICKER_CATALOG: readonly StickerDef[] = [
  // Study (10)
  {
    id: 'star',
    group: 'marks',
    d: ['M12 2.8 L14.7 8.4 L20.9 9.2 L16.3 13.5 L17.5 19.6 L12 16.6 L6.5 19.6 L7.7 13.5 L3.1 9.2 L9.3 8.4 Z'],
    names: { en: 'Star', ar: 'نجمة', de: 'Stern' },
    keywords: { en: ['star', 'favorite', 'important'], ar: ['نجمة', 'مهم', 'مفضل'], de: ['stern', 'wichtig', 'favorit'] },
  },
  {
    id: 'sparkle',
    group: 'marks',
    d: ['M12 3 Q12.6 11.4 21 12 Q12.6 12.6 12 21 Q11.4 12.6 3 12 Q11.4 11.4 12 3 Z', 'M18.5 4.5 L18.5 7.5', 'M17 6 L20 6'],
    names: { en: 'Sparkle', ar: 'بريق', de: 'Funkeln' },
    keywords: { en: ['sparkle', 'shine', 'new'], ar: ['بريق', 'لمعة', 'جديد'], de: ['funkeln', 'glanz', 'neu'] },
  },
  {
    id: 'lightbulb',
    group: 'study',
    d: ['M9 17.5 H15', 'M9.8 20 H14.2', 'M8.5 14.2 C7 12.8 6.5 10.6 7.3 8.4 C8.1 6.1 10 4.8 12 4.8 C14 4.8 15.9 6.1 16.7 8.4 C17.5 10.6 17 12.8 15.5 14.2 L14.8 15.5 H9.2 Z'],
    names: { en: 'Idea bulb', ar: 'فكرة', de: 'Glühbirne' },
    keywords: { en: ['idea', 'bulb', 'tip', 'aha'], ar: ['فكرة', 'مصباح', 'نصيحة'], de: ['idee', 'lampe', 'tipp'] },
  },
  {
    id: 'bookmark',
    group: 'study',
    d: ['M7 4 H17 V20.5 L12 16.5 L7 20.5 Z'],
    names: { en: 'Bookmark', ar: 'علامة مرجعية', de: 'Lesezeichen' },
    keywords: { en: ['bookmark', 'save', 'read'], ar: ['علامة', 'حفظ', 'قراءة'], de: ['lesezeichen', 'merken'] },
  },
  {
    id: 'pencil',
    group: 'study',
    d: ['M16.5 3.8 L20.2 7.5 L8.2 19.5 L4 20 L4.5 15.8 Z', 'M14 6.3 L17.7 10'],
    names: { en: 'Pencil', ar: 'قلم رصاص', de: 'Bleistift' },
    keywords: { en: ['pencil', 'write', 'sketch'], ar: ['قلم', 'كتابة', 'رسم'], de: ['bleistift', 'schreiben'] },
  },
  {
    id: 'open-book',
    group: 'study',
    d: ['M12 6.5 C9.5 4.8 6 4.8 3.5 6 V18.5 C6 17.5 9.5 17.5 12 19', 'M12 6.5 C14.5 4.8 18 4.8 20.5 6 V18.5 C18 17.5 14.5 17.5 12 19', 'M12 6.5 V19'],
    names: { en: 'Open book', ar: 'كتاب مفتوح', de: 'Offenes Buch' },
    keywords: { en: ['book', 'study', 'read'], ar: ['كتاب', 'دراسة', 'قراءة'], de: ['buch', 'lernen', 'lesen'] },
  },
  {
    id: 'grad-cap',
    group: 'study',
    d: ['M2.5 9.5 L12 5 L21.5 9.5 L12 14 Z', 'M6.5 11.8 V16.5 C8.8 18.2 15.2 18.2 17.5 16.5 V11.8', 'M20 10.5 V16'],
    names: { en: 'Graduation cap', ar: 'قبعة تخرج', de: 'Doktorhut' },
    keywords: { en: ['exam', 'graduation', 'school'], ar: ['تخرج', 'امتحان', 'جامعة'], de: ['abschluss', 'prüfung', 'uni'] },
  },
  {
    id: 'alarm-clock',
    group: 'study',
    d: ['M12 9 V13.2 L14.8 14.8', 'M5 4.5 L3 6.5', 'M19 4.5 L21 6.5', 'M7 19.5 L5.5 21', 'M17 19.5 L18.5 21'],
    circles: [{ cx: 12, cy: 13, r: 7 }],
    names: { en: 'Timer', ar: 'مؤقت', de: 'Wecker' },
    keywords: { en: ['timer', 'clock', 'pomodoro', 'time'], ar: ['مؤقت', 'ساعة', 'وقت'], de: ['wecker', 'timer', 'zeit'] },
  },
  {
    id: 'trophy',
    group: 'study',
    d: ['M7 4.5 H17 V9.5 C17 12.6 14.8 14.8 12 14.8 C9.2 14.8 7 12.6 7 9.5 Z', 'M7 6 H4.2 C4.2 9.2 5.4 10.6 7 10.8', 'M17 6 H19.8 C19.8 9.2 18.6 10.6 17 10.8', 'M12 14.8 V18.8', 'M8.2 19.5 H15.8'],
    names: { en: 'Trophy', ar: 'كأس', de: 'Pokal' },
    keywords: { en: ['trophy', 'goal', 'win'], ar: ['كأس', 'هدف', 'إنجاز'], de: ['pokal', 'ziel', 'erfolg'] },
  },
  {
    id: 'brain',
    group: 'study',
    d: ['M12 5 V19', 'M12 6.5 C9.8 4.8 6.5 5.6 6.2 8.2 C4.5 9.2 4.5 12.2 6.2 13.4 C5.8 16.4 8.5 18.8 11.8 17.8', 'M12 6.5 C14.2 4.8 17.5 5.6 17.8 8.2 C19.5 9.2 19.5 12.2 17.8 13.4 C18.2 16.4 15.5 18.8 12.2 17.8'],
    names: { en: 'Brain', ar: 'دماغ', de: 'Gehirn' },
    keywords: { en: ['brain', 'memory', 'think'], ar: ['دماغ', 'ذاكرة', 'تفكير'], de: ['gehirn', 'gedächtnis', 'denken'] },
  },
  {
    id: 'coffee-mug',
    group: 'study',
    d: ['M5 9 H16 V16.2 C16 18.5 14.2 20 12 20 H9 C6.8 20 5 18.5 5 16.2 Z', 'M16 10.5 H18.2 C19.6 10.5 20.2 11.6 20.2 12.8 C20.2 14.2 19.5 15.2 18.2 15.2 H16', 'M8.5 4.5 C8.5 5.8 9.8 6.2 9.5 7.4', 'M12.5 4.5 C12.5 5.8 13.8 6.2 13.5 7.4'],
    names: { en: 'Coffee mug', ar: 'كوب قهوة', de: 'Kaffeetasse' },
    keywords: { en: ['coffee', 'tea', 'break', 'mug'], ar: ['قهوة', 'شاي', 'استراحة'], de: ['kaffee', 'tee', 'pause'] },
  },
  {
    id: 'paper-plane',
    group: 'study',
    d: ['M21 3.5 L3.2 10.8 L10.2 13.8 L19.5 5.2 L12.2 14.8 L16.2 20.5 Z'],
    names: { en: 'Paper plane', ar: 'طائرة ورقية', de: 'Papierflieger' },
    keywords: { en: ['send', 'plane', 'goal'], ar: ['طائرة', 'إرسال'], de: ['papierflieger', 'senden'] },
  },

  // Science (10)
  {
    id: 'atom',
    group: 'science',
    d: ['M4.5 7.5 C7.5 4.5 16.5 19.5 19.5 16.5 C22.5 13.5 13.5 1.5 10.5 4.5 C7.5 7.5 16.5 22.5 19.5 19.5', 'M4.5 16.5 C7.5 19.5 16.5 4.5 19.5 7.5 C22.5 10.5 13.5 22.5 10.5 19.5'],
    circles: [{ cx: 12, cy: 12, r: 1.8 }],
    names: { en: 'Atom', ar: 'ذرة', de: 'Atom' },
    keywords: { en: ['atom', 'physics', 'chemistry', 'science'], ar: ['ذرة', 'فيزياء', 'كيمياء'], de: ['atom', 'physik', 'chemie'] },
  },
  {
    id: 'flask',
    group: 'science',
    d: ['M9.5 4 H14.5', 'M10.5 4 V9.5 L5.5 18.2 C4.9 19.3 5.7 20.5 7 20.5 H17 C18.3 20.5 19.1 19.3 18.5 18.2 L13.5 9.5 V4', 'M7.5 15.5 H16.5'],
    names: { en: 'Lab flask', ar: 'دورق مختبر', de: 'Erlenmeyerkolben' },
    keywords: { en: ['flask', 'chemistry', 'lab', 'experiment'], ar: ['دورق', 'مختبر', 'تجربة'], de: ['kolben', 'chemie', 'labor'] },
  },
  {
    id: 'dna',
    group: 'science',
    d: ['M7 3.5 C7 8 17 8 17 12 C17 16 7 16 7 20.5', 'M17 3.5 C17 8 7 8 7 12 C7 16 17 16 17 20.5', 'M8.5 6.5 H15.5', 'M9 12 H15', 'M8.5 17.5 H15.5'],
    names: { en: 'DNA helix', ar: 'حمض نووي', de: 'DNA-Doppelhelix' },
    keywords: { en: ['dna', 'biology', 'gene', 'helix'], ar: ['حمض', 'أحياء', 'جينات'], de: ['dna', 'biologie', 'genetik'] },
  },
  {
    id: 'magnet',
    group: 'science',
    d: ['M6.5 4.5 V12.5 C6.5 16 9 18.8 12 18.8 C15 18.8 17.5 16 17.5 12.5 V4.5', 'M6.5 8.5 H10 V4.5 H6.5', 'M14 8.5 H17.5 V4.5 H14'],
    names: { en: 'Magnet', ar: 'مغناطيس', de: 'Magnet' },
    keywords: { en: ['magnet', 'physics', 'field'], ar: ['مغناطيس', 'فيزياء', 'مجال'], de: ['magnet', 'physik', 'feld'] },
  },
  {
    id: 'microscope',
    group: 'science',
    d: ['M11 4.5 L14.5 6 L11.5 13 L8 11.5 Z', 'M13.5 9.5 C17 10.5 18.5 14 17 17.5', 'M6.5 16.5 H13', 'M5.5 20 H18.5'],
    names: { en: 'Microscope', ar: 'مجهر', de: 'Mikroskop' },
    keywords: { en: ['microscope', 'cell', 'biology'], ar: ['مجهر', 'خلية', 'أحياء'], de: ['mikroskop', 'zelle', 'biologie'] },
  },
  {
    id: 'planet',
    group: 'science',
    d: ['M3.5 15.2 C2.8 12.8 6.8 9.2 12.5 7.4 C18.2 5.6 21.5 6.8 20.8 9.2 C20.1 11.6 15.8 15 10.2 16.8 C6.5 18 4.2 17 3.5 15.2 Z'],
    circles: [{ cx: 12, cy: 12, r: 5.5 }],
    names: { en: 'Planet', ar: 'كوكب', de: 'Planet' },
    keywords: { en: ['planet', 'space', 'astronomy'], ar: ['كوكب', 'فلك', 'فضاء'], de: ['planet', 'astronomie', 'weltall'] },
  },
  {
    id: 'lightning',
    group: 'science',
    d: ['M13.5 2.8 L5.5 13.2 H11.8 L10.5 21.2 L18.5 10.8 H12.2 Z'],
    names: { en: 'Lightning', ar: 'برق', de: 'Blitz' },
    keywords: { en: ['energy', 'lightning', 'electric', 'fast'], ar: ['طاقة', 'برق', 'كهرباء'], de: ['energie', 'blitz', 'strom'] },
  },
  {
    id: 'wave',
    group: 'science',
    d: ['M2.5 12 C4.8 6.5 7.2 6.5 9.5 12 C11.8 17.5 14.2 17.5 16.5 12 C18.2 8 19.8 8 21.5 12', 'M2.5 12 H21.5'],
    names: { en: 'Sine wave', ar: 'موجة', de: 'Sinuswelle' },
    keywords: { en: ['wave', 'sine', 'frequency', 'sound'], ar: ['موجة', 'تردد', 'صوت'], de: ['welle', 'sinus', 'frequenz'] },
  },
  {
    id: 'heart-anatomy',
    group: 'science',
    d: ['M12 19.5 C12 19.5 4.2 14.5 4.2 8.8 C4.2 6.2 6.3 4.4 8.7 4.4 C10.4 4.4 11.4 5.4 12 6.5 C12.6 5.4 13.6 4.4 15.3 4.4 C17.7 4.4 19.8 6.2 19.8 8.8 C19.8 14.5 12 19.5 12 19.5 Z'],
    names: { en: 'Heart', ar: 'قلب', de: 'Herz' },
    keywords: { en: ['heart', 'love', 'biology'], ar: ['قلب', 'حب', 'أحياء'], de: ['herz', 'liebe', 'biologie'] },
  },
  {
    id: 'rocket',
    group: 'science',
    d: ['M12 3 C15.2 6 16.5 10.5 15.5 15.5 H8.5 C7.5 10.5 8.8 6 12 3 Z', 'M8.5 13 L5.2 15.5 L8.5 16.5', 'M15.5 13 L18.8 15.5 L15.5 16.5', 'M10.2 18.5 L12 21 L13.8 18.5'],
    circles: [{ cx: 12, cy: 9.5, r: 1.5 }],
    names: { en: 'Rocket', ar: 'صاروخ', de: 'Rakete' },
    keywords: { en: ['rocket', 'launch', 'boost'], ar: ['صاروخ', 'انطلاق'], de: ['rakete', 'start'] },
  },

  // Math (8)
  {
    id: 'pi',
    group: 'math',
    d: ['M5 7.5 C7.5 6.5 16.5 6.5 19.5 6.8', 'M9.5 7.2 L8.2 18', 'M15 7 L14.5 15.5 C14.4 17.5 15.8 18.2 17.5 17.2'],
    names: { en: 'Pi symbol', ar: 'باي', de: 'Pi-Symbol' },
    keywords: { en: ['pi', 'math', 'circle', 'geometry'], ar: ['باي', 'رياضيات', 'هندسة'], de: ['pi', 'mathe', 'kreis'] },
  },
  {
    id: 'sigma',
    group: 'math',
    d: ['M18 5 H6.5 L13.5 12 L6.5 19 H18'],
    names: { en: 'Sigma sum', ar: 'مجموع سيجما', de: 'Summe Sigma' },
    keywords: { en: ['sigma', 'sum', 'math', 'formula'], ar: ['سيجما', 'مجموع', 'معادلة'], de: ['sigma', 'summe', 'formel'] },
  },
  {
    id: 'infinity',
    group: 'math',
    d: ['M8.2 15.5 C6 15.5 4.2 13.9 4.2 12 C4.2 10.1 6 8.5 8.2 8.5 C10.8 8.5 13.2 15.5 15.8 15.5 C18 15.5 19.8 13.9 19.8 12 C19.8 10.1 18 8.5 15.8 8.5 C13.2 8.5 10.8 15.5 8.2 15.5 Z'],
    names: { en: 'Infinity', ar: 'لانهاية', de: 'Unendlich' },
    keywords: { en: ['infinity', 'forever', 'limit'], ar: ['لانهاية', 'أبدي'], de: ['unendlich', 'grenzwert'] },
  },
  {
    id: 'integral',
    group: 'math',
    d: ['M15.5 4.2 C13.8 3.6 12.6 4.8 12.3 7.4 L11.2 16.8 C10.9 19.2 9.8 20.4 8 19.8'],
    names: { en: 'Integral', ar: 'تكامل', de: 'Integral' },
    keywords: { en: ['integral', 'calculus', 'math'], ar: ['تكامل', 'تفاضل', 'رياضيات'], de: ['integral', 'analysis', 'mathe'] },
  },
  {
    id: 'triangle',
    group: 'math',
    d: ['M12 4.5 L4.2 19 H19.8 Z', 'M9.5 19 V16.5 H12'],
    names: { en: 'Geometry triangle', ar: 'مثلث هندسي', de: 'Dreieck' },
    keywords: { en: ['triangle', 'geometry', 'angle'], ar: ['مثلث', 'هندسة', 'زاوية'], de: ['dreieck', 'geometrie', 'winkel'] },
  },
  {
    id: 'compass',
    group: 'math',
    d: ['M12 3.5 V6', 'M12 6 L7 19.5', 'M12 6 L17 19.5', 'M8.5 13.5 C10.8 14.5 13.2 14.5 15.5 13.5'],
    circles: [{ cx: 12, cy: 6.5, r: 1.4 }],
    names: { en: 'Drafting compass', ar: 'فرجار', de: 'Zirkel' },
    keywords: { en: ['compass', 'geometry', 'circle'], ar: ['فرجار', 'هندسة', 'دائرة'], de: ['zirkel', 'geometrie'] },
  },
  {
    id: 'graph-up',
    group: 'math',
    d: ['M4.5 4.5 V19.5 H19.5', 'M7 16 L11 11.8 L14 14 L18.5 8', 'M15.5 8 H18.5 V11'],
    names: { en: 'Growth graph', ar: 'رسم بياني', de: 'Wachstumsdiagramm' },
    keywords: { en: ['graph', 'chart', 'data', 'trend'], ar: ['رسم', 'بيانات', 'نمو'], de: ['diagramm', 'daten', 'graph'] },
  },
  {
    id: 'percent',
    group: 'math',
    d: ['M18.5 5.5 L5.5 18.5'],
    circles: [
      { cx: 7.5, cy: 7.5, r: 2.2 },
      { cx: 16.5, cy: 16.5, r: 2.2 },
    ],
    names: { en: 'Percent', ar: 'نسبة مئوية', de: 'Prozent' },
    keywords: { en: ['percent', 'grade', 'score', 'ratio'], ar: ['نسبة', 'مئوية', 'درجة'], de: ['prozent', 'note', 'quote'] },
  },

  // Marks & Arrows (8)
  {
    id: 'arrow-curve',
    group: 'marks',
    d: ['M4.5 16.5 C6 8.5 12 6.5 19 8.5', 'M15.8 5.2 L19.5 8.6 L15.4 11.4'],
    names: { en: 'Curved arrow', ar: 'سهم منحني', de: 'Geschwungener Pfeil' },
    keywords: { en: ['arrow', 'point', 'next'], ar: ['سهم', 'إشارة', 'التالي'], de: ['pfeil', 'hinweis'] },
  },
  {
    id: 'loop-arrow',
    group: 'marks',
    d: ['M5.5 15.5 C7.5 19 13.5 18 13 13 C12.5 8.5 7.5 9.5 8.5 12.8 C9.5 15.8 16.5 14 19 7.5', 'M15.8 7.5 L19.2 7 L19.5 10.5'],
    names: { en: 'Loop arrow', ar: 'سهم ملتف', de: 'Schleifenpfeil' },
    keywords: { en: ['loop', 'cycle', 'repeat', 'arrow'], ar: ['دورة', 'تكرار', 'سهم'], de: ['schleife', 'zyklus', 'pfeil'] },
  },
  {
    id: 'checkmark',
    group: 'marks',
    d: ['M4.5 12.5 L9.5 17.5 L19.5 6.5'],
    names: { en: 'Checkmark', ar: 'علامة صح', de: 'Häkchen' },
    keywords: { en: ['check', 'done', 'correct', 'ok'], ar: ['صح', 'تم', 'صحيح'], de: ['haken', 'fertig', 'richtig'] },
  },
  {
    id: 'exclamation',
    group: 'marks',
    d: ['M12 4.5 V14'],
    circles: [
      { cx: 12, cy: 18.2, r: 1.2 },
      { cx: 12, cy: 12, r: 9 },
    ],
    names: { en: 'Important mark', ar: 'مهم جدًا', de: 'Wichtig-Zeichen' },
    keywords: { en: ['important', 'alert', 'warning', 'exam'], ar: ['مهم', 'تنبيه', 'امتحان'], de: ['wichtig', 'achtung', 'klausur'] },
  },
  {
    id: 'question-mark',
    group: 'marks',
    d: ['M9.5 8.8 C9.5 7.1 10.7 6 12.2 6 C13.8 6 14.9 7 14.9 8.4 C14.9 10.1 12.2 10.5 12.2 12.5 V14'],
    circles: [
      { cx: 12.2, cy: 17.5, r: 1.1 },
      { cx: 12, cy: 12, r: 9 },
    ],
    names: { en: 'Question mark', ar: 'علامة استفهام', de: 'Fragezeichen' },
    keywords: { en: ['question', 'ask', 'doubt', 'quiz'], ar: ['سؤال', 'استفهام', 'اختبار'], de: ['frage', 'unklar', 'quiz'] },
  },
  {
    id: 'flag',
    group: 'marks',
    d: ['M6 20.5 V4.5', 'M6 5 H18.5 L16 9 L18.5 13 H6'],
    names: { en: 'Flag', ar: 'علم', de: 'Flagge' },
    keywords: { en: ['flag', 'milestone', 'review'], ar: ['علم', 'مراجعة', 'هدف'], de: ['flagge', 'meilenstein'] },
  },
  {
    id: 'ribbon-award',
    group: 'marks',
    d: ['M8.5 13.5 L7.2 20.5 L12 18.2 L16.8 20.5 L15.5 13.5'],
    circles: [{ cx: 12, cy: 9.2, r: 5 }],
    names: { en: 'Ribbon badge', ar: 'وسام', de: 'Auszeichnung' },
    keywords: { en: ['award', 'badge', 'best'], ar: ['وسام', 'جائزة', 'ممتاز'], de: ['abzeichen', 'preis'] },
  },
  {
    id: 'crown',
    group: 'marks',
    d: ['M4.2 17.5 L3.5 7.5 L8.5 12 L12 5.8 L15.5 12 L20.5 7.5 L19.8 17.5 Z', 'M5 19.8 H19'],
    names: { en: 'Crown', ar: 'تاج', de: 'Krone' },
    keywords: { en: ['crown', 'top', 'key', 'master'], ar: ['تاج', 'أهم', 'قمة'], de: ['krone', 'top', 'haupt'] },
  },

  // Nature & Cute (6)
  {
    id: 'leaf',
    group: 'nature',
    d: ['M5.5 18.5 C5.5 9.5 11 4.5 19.5 4.5 C19.5 13 14.5 18.5 5.5 18.5 Z', 'M5.5 18.5 L15.5 8.5'],
    names: { en: 'Leaf', ar: 'ورقة شجر', de: 'Blatt' },
    keywords: { en: ['leaf', 'plant', 'biology', 'eco'], ar: ['ورقة', 'نبات', 'بيئة'], de: ['blatt', 'pflanze', 'bio'] },
  },
  {
    id: 'flower',
    group: 'nature',
    d: ['M12 7.5 C12 4.5 15.5 4.5 14.8 7.8 C18 7 18.5 10.5 15.2 10.8 C18 13.2 15.2 16 13 13.5 C13.5 17 9.5 17 10.2 13.5 C7.5 15.5 5.5 12.2 8.8 10.8 C5.5 10.5 6 7 9.2 7.8 C8.5 4.5 12 4.5 12 7.5 Z', 'M12 16.5 V21'],
    circles: [{ cx: 12, cy: 10.2, r: 1.5 }],
    names: { en: 'Flower', ar: 'زهرة', de: 'Blume' },
    keywords: { en: ['flower', 'cute', 'spring', 'botany'], ar: ['زهرة', 'وردة', 'نبات'], de: ['blume', 'süß', 'botanik'] },
  },
  {
    id: 'sun',
    group: 'nature',
    d: ['M12 3 V5.2', 'M12 18.8 V21', 'M3 12 H5.2', 'M18.8 12 H21', 'M5.6 5.6 L7.2 7.2', 'M16.8 16.8 L18.4 18.4', 'M18.4 5.6 L16.8 7.2', 'M7.2 16.8 L5.6 18.4'],
    circles: [{ cx: 12, cy: 12, r: 4.2 }],
    names: { en: 'Sun', ar: 'شمس', de: 'Sonne' },
    keywords: { en: ['sun', 'day', 'warm', 'energy'], ar: ['شمس', 'صباح', 'طاقة'], de: ['sonne', 'tag', 'energie'] },
  },
  {
    id: 'crescent-moon',
    group: 'nature',
    d: ['M15.8 18.5 C11.2 19.2 6.8 15.8 6.5 11.2 C6.2 7.1 9 4.2 12.8 3.6 C10.4 6.2 10.5 10.5 13 13 C15.2 15.2 18.2 15.6 20 14.5 C19.2 16.8 17.7 18.1 15.8 18.5 Z'],
    names: { en: 'Moon', ar: 'هلال', de: 'Halbmond' },
    keywords: { en: ['moon', 'night', 'study'], ar: ['قمر', 'هلال', 'ليل'], de: ['mond', 'nacht'] },
  },
  {
    id: 'cloud',
    group: 'nature',
    d: ['M7.2 17.5 H17.2 C19.4 17.5 21 15.9 21 13.8 C21 11.9 19.6 10.4 17.8 10.1 C17.3 7.1 14.6 5 11.5 5 C8.2 5 5.6 7.5 5.5 10.8 C3.8 11.3 2.8 12.8 2.8 14.5 C2.8 16.2 4.5 17.5 7.2 17.5 Z'],
    names: { en: 'Cloud', ar: 'سحابة', de: 'Wolke' },
    keywords: { en: ['cloud', 'mind', 'thought'], ar: ['سحابة', 'فكر'], de: ['wolke', 'gedanke'] },
  },
  {
    id: 'smiley',
    group: 'nature',
    d: ['M8.5 14.2 C9.5 16.2 14.5 16.2 15.5 14.2'],
    circles: [
      { cx: 12, cy: 12, r: 8.5 },
      { cx: 9.2, cy: 10, r: 0.9 },
      { cx: 14.8, cy: 10, r: 0.9 },
    ],
    names: { en: 'Hand-drawn smile', ar: 'ابتسامة', de: 'Lächeln' },
    keywords: { en: ['smile', 'happy', 'cute', 'good'], ar: ['ابتسامة', 'سعيد', 'لطيف'], de: ['lächeln', 'gut', 'süß'] },
  },
]

export const STICKER_BY_ID: Record<string, StickerDef> = Object.fromEntries(
  STICKER_CATALOG.map((s) => [s.id, s]),
)

export function getStickerDef(id: string): StickerDef {
  return (
    STICKER_BY_ID[id] ??
    STICKER_CATALOG[0] ?? {
      id: 'star',
      group: 'marks',
      d: ['M12 2.8 L14.7 8.4 L20.9 9.2 L16.3 13.5 L17.5 19.6 L12 16.6 L6.5 19.6 L7.7 13.5 L3.1 9.2 L9.3 8.4 Z'],
      names: { en: 'Star', ar: 'نجمة', de: 'Stern' },
      keywords: { en: ['star'], ar: ['نجمة'], de: ['stern'] },
    }
  )
}
