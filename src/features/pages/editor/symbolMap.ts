import { matchesQuery } from '@/lib/searchText'

export type SymbolCategory =
  | 'greek'
  | 'operators'
  | 'relations'
  | 'arrows'
  | 'sets'
  | 'calculus'
  | 'geometry'
  | 'chemistry'
  | 'units'
  | 'fractions'

export interface SymbolEntry {
  id: string
  category: SymbolCategory
  /** Plain Unicode glyph inserted in normal text. */
  glyph: string
  /** LaTeX code inserted inside the equation editor. */
  latex: string
  /** Optional caret offset marker if inserted as snippet, else appended at end. */
  names: {
    en: string
    ar: string
    de: string
  }
  keywords: string[]
  /** Optional backslash shortcut without leading slash (e.g. 'alpha'). */
  shortcut?: string
}

export interface MathTemplate {
  id: string
  labelKey: string
  /** LaTeX snippet using `|` as cursor placement marker when inserting into equation input. */
  snippet: string
  previewLatex: string
  keywords: string[]
}

export const SYMBOL_CATEGORIES: readonly SymbolCategory[] = [
  'greek',
  'operators',
  'relations',
  'arrows',
  'sets',
  'calculus',
  'geometry',
  'chemistry',
  'units',
  'fractions',
]

export const MATH_TEMPLATES: readonly MathTemplate[] = [
  {
    id: 'fraction',
    labelKey: 'pages.math.tpl.fraction',
    snippet: '\\frac{|}{}',
    previewLatex: '\\frac{a}{b}',
    keywords: ['fraction', 'frac', 'divide', 'كسر', 'bruch'],
  },
  {
    id: 'sqrt',
    labelKey: 'pages.math.tpl.sqrt',
    snippet: '\\sqrt{|}',
    previewLatex: '\\sqrt{x}',
    keywords: ['root', 'sqrt', 'radical', 'جذر', 'wurzel'],
  },
  {
    id: 'nthroot',
    labelKey: 'pages.math.tpl.nthroot',
    snippet: '\\sqrt[n]{|}',
    previewLatex: '\\sqrt[n]{x}',
    keywords: ['nth root', 'root', 'جذر نوني', 'wurzel'],
  },
  {
    id: 'power',
    labelKey: 'pages.math.tpl.power',
    snippet: '^{|}',
    previewLatex: 'x^{n}',
    keywords: ['power', 'exponent', 'sup', 'أس', 'potenz', 'hoch'],
  },
  {
    id: 'subscript',
    labelKey: 'pages.math.tpl.subscript',
    snippet: '_{|}',
    previewLatex: 'x_{i}',
    keywords: ['subscript', 'index', 'دليل', 'index'],
  },
  {
    id: 'sum',
    labelKey: 'pages.math.tpl.sum',
    snippet: '\\sum_{i=1}^{n} |',
    previewLatex: '\\sum_{i=1}^{n} x_i',
    keywords: ['sum', 'sigma', 'series', 'مجموع', 'summe'],
  },
  {
    id: 'integral',
    labelKey: 'pages.math.tpl.integral',
    snippet: '\\int_{a}^{b} | \\,dx',
    previewLatex: '\\int_{a}^{b} f(x)\\,dx',
    keywords: ['integral', 'int', 'تكامل', 'integral'],
  },
  {
    id: 'limit',
    labelKey: 'pages.math.tpl.limit',
    snippet: '\\lim_{x \\to |} ',
    previewLatex: '\\lim_{x \\to 0} f(x)',
    keywords: ['limit', 'lim', 'نهاية', 'grenzwert', 'limes'],
  },
  {
    id: 'matrix',
    labelKey: 'pages.math.tpl.matrix',
    snippet: '\\begin{pmatrix} | & b \\\\ c & d \\end{pmatrix}',
    previewLatex: '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}',
    keywords: ['matrix', 'pmatrix', 'مصفوفة', 'matrix'],
  },
  {
    id: 'piecewise',
    labelKey: 'pages.math.tpl.piecewise',
    snippet: '\\begin{cases} | & x \\ge 0 \\\\ -x & x < 0 \\end{cases}',
    previewLatex: '\\begin{cases} x & x \\ge 0 \\\\ -x & x < 0 \\end{cases}',
    keywords: ['piecewise', 'cases', 'دالة متفرعة', 'fallunterscheidung'],
  },
]

export const CHEMISTRY_SNIPPETS: ReadonlyArray<{
  id: string
  labelKey: string
  latex: string
  keywords: string[]
}> = [
  {
    id: 'water',
    labelKey: 'pages.math.chem.water',
    latex: '\\ce{H2O}',
    keywords: ['water', 'h2o', 'ماء', 'wasser'],
  },
  {
    id: 'combustion',
    labelKey: 'pages.math.chem.combustion',
    latex: '\\ce{CH4 + 2O2 -> CO2 + 2H2O}',
    keywords: ['combustion', 'methane', 'احتراق', 'verbrennung'],
  },
  {
    id: 'acidBase',
    labelKey: 'pages.math.chem.acidBase',
    latex: '\\ce{HCl + NaOH -> NaCl + H2O}',
    keywords: ['acid', 'base', 'neutralization', 'حمض', 'قاعدة', 'säure'],
  },
  {
    id: 'ionic',
    labelKey: 'pages.math.chem.ionic',
    latex: '\\ce{Fe^{2+} + 2OH- -> Fe(OH)2 v}',
    keywords: ['ionic', 'ion', 'charge', 'أيون', 'ionen'],
  },
  {
    id: 'equilibrium',
    labelKey: 'pages.math.chem.equilibrium',
    latex: '\\ce{N2 + 3H2 <=> 2NH3}',
    keywords: ['equilibrium', 'reversible', 'اتزان', 'gleichgewicht'],
  },
  {
    id: 'organic',
    labelKey: 'pages.math.chem.organic',
    latex: '\\ce{CH3COOH + C2H5OH <=>[H+] CH3COOC2H5 + H2O}',
    keywords: ['organic', 'ester', 'عضوية', 'organisch'],
  },
]

export const SYMBOL_CATALOG: readonly SymbolEntry[] = [
  // Greek lowercase & uppercase
  {
    id: 'alpha',
    category: 'greek',
    glyph: 'α',
    latex: '\\alpha',
    shortcut: 'alpha',
    names: { en: 'Alpha', ar: 'ألفا', de: 'Alpha' },
    keywords: ['greek', 'angle', 'زاوية'],
  },
  {
    id: 'beta',
    category: 'greek',
    glyph: 'β',
    latex: '\\beta',
    shortcut: 'beta',
    names: { en: 'Beta', ar: 'بيتا', de: 'Beta' },
    keywords: ['greek'],
  },
  {
    id: 'gamma',
    category: 'greek',
    glyph: 'γ',
    latex: '\\gamma',
    shortcut: 'gamma',
    names: { en: 'Gamma', ar: 'غاما', de: 'Gamma' },
    keywords: ['greek', 'photon'],
  },
  {
    id: 'delta',
    category: 'greek',
    glyph: 'δ',
    latex: '\\delta',
    shortcut: 'delta',
    names: { en: 'Delta (lowercase)', ar: 'دلتا صغيرة', de: 'Delta klein' },
    keywords: ['greek', 'change'],
  },
  {
    id: 'Delta',
    category: 'greek',
    glyph: 'Δ',
    latex: '\\Delta',
    shortcut: 'Delta',
    names: { en: 'Delta (capital)', ar: 'دلتا كبيرة', de: 'Delta groß' },
    keywords: ['greek', 'difference', 'فرق'],
  },
  {
    id: 'epsilon',
    category: 'greek',
    glyph: 'ε',
    latex: '\\varepsilon',
    shortcut: 'epsilon',
    names: { en: 'Epsilon', ar: 'إبسيلون', de: 'Epsilon' },
    keywords: ['greek', 'permittivity', 'small'],
  },
  {
    id: 'zeta',
    category: 'greek',
    glyph: 'ζ',
    latex: '\\zeta',
    shortcut: 'zeta',
    names: { en: 'Zeta', ar: 'زيتا', de: 'Zeta' },
    keywords: ['greek'],
  },
  {
    id: 'eta',
    category: 'greek',
    glyph: 'η',
    latex: '\\eta',
    shortcut: 'eta',
    names: { en: 'Eta', ar: 'إيتا', de: 'Eta' },
    keywords: ['greek', 'efficiency', 'كفاءة'],
  },
  {
    id: 'theta',
    category: 'greek',
    glyph: 'θ',
    latex: '\\theta',
    shortcut: 'theta',
    names: { en: 'Theta', ar: 'ثيتا', de: 'Theta' },
    keywords: ['greek', 'angle', 'زاوية', 'winkel'],
  },
  {
    id: 'Theta',
    category: 'greek',
    glyph: 'Θ',
    latex: '\\Theta',
    shortcut: 'Theta',
    names: { en: 'Theta (capital)', ar: 'ثيتا كبيرة', de: 'Theta groß' },
    keywords: ['greek'],
  },
  {
    id: 'iota',
    category: 'greek',
    glyph: 'ι',
    latex: '\\iota',
    shortcut: 'iota',
    names: { en: 'Iota', ar: 'أيوتا', de: 'Iota' },
    keywords: ['greek'],
  },
  {
    id: 'kappa',
    category: 'greek',
    glyph: 'κ',
    latex: '\\kappa',
    shortcut: 'kappa',
    names: { en: 'Kappa', ar: 'كابا', de: 'Kappa' },
    keywords: ['greek'],
  },
  {
    id: 'lambda',
    category: 'greek',
    glyph: 'λ',
    latex: '\\lambda',
    shortcut: 'lambda',
    names: { en: 'Lambda', ar: 'لامدا', de: 'Lambda' },
    keywords: ['greek', 'wavelength', 'طول موجي', 'wellenlänge'],
  },
  {
    id: 'Lambda',
    category: 'greek',
    glyph: 'Λ',
    latex: '\\Lambda',
    shortcut: 'Lambda',
    names: { en: 'Lambda (capital)', ar: 'لامدا كبيرة', de: 'Lambda groß' },
    keywords: ['greek'],
  },
  {
    id: 'mu',
    category: 'greek',
    glyph: 'μ',
    latex: '\\mu',
    shortcut: 'mu',
    names: { en: 'Mu', ar: 'ميو', de: 'My' },
    keywords: ['greek', 'micro', 'friction', 'ميكرو'],
  },
  {
    id: 'nu',
    category: 'greek',
    glyph: 'ν',
    latex: '\\nu',
    shortcut: 'nu',
    names: { en: 'Nu', ar: 'نيو', de: 'Ny' },
    keywords: ['greek', 'frequency', 'تردد'],
  },
  {
    id: 'xi',
    category: 'greek',
    glyph: 'ξ',
    latex: '\\xi',
    shortcut: 'xi',
    names: { en: 'Xi', ar: 'كسي', de: 'Xi' },
    keywords: ['greek'],
  },
  {
    id: 'pi',
    category: 'greek',
    glyph: 'π',
    latex: '\\pi',
    shortcut: 'pi',
    names: { en: 'Pi', ar: 'باي', de: 'Pi' },
    keywords: ['greek', 'circle', 'دائرة', 'kreis'],
  },
  {
    id: 'Pi',
    category: 'greek',
    glyph: 'Π',
    latex: '\\Pi',
    shortcut: 'Pi',
    names: { en: 'Pi (product / capital)', ar: 'باي كبيرة', de: 'Pi groß' },
    keywords: ['greek', 'product'],
  },
  {
    id: 'rho',
    category: 'greek',
    glyph: 'ρ',
    latex: '\\rho',
    shortcut: 'rho',
    names: { en: 'Rho', ar: 'رو', de: 'Rho' },
    keywords: ['greek', 'density', 'كثافة', 'dichte'],
  },
  {
    id: 'sigma',
    category: 'greek',
    glyph: 'σ',
    latex: '\\sigma',
    shortcut: 'sigma',
    names: { en: 'Sigma (lowercase)', ar: 'سيغما صغيرة', de: 'Sigma klein' },
    keywords: ['greek', 'deviation', 'stress'],
  },
  {
    id: 'Sigma',
    category: 'greek',
    glyph: 'Σ',
    latex: '\\Sigma',
    shortcut: 'Sigma',
    names: { en: 'Sigma (summation)', ar: 'سيغما كبيرة / مجموع', de: 'Sigma groß' },
    keywords: ['greek', 'sum', 'مجموع'],
  },
  {
    id: 'tau',
    category: 'greek',
    glyph: 'τ',
    latex: '\\tau',
    shortcut: 'tau',
    names: { en: 'Tau', ar: 'تاو', de: 'Tau' },
    keywords: ['greek', 'torque', 'عزم'],
  },
  {
    id: 'upsilon',
    category: 'greek',
    glyph: 'υ',
    latex: '\\upsilon',
    shortcut: 'upsilon',
    names: { en: 'Upsilon', ar: 'أبسيلون', de: 'Ypsilon' },
    keywords: ['greek'],
  },
  {
    id: 'phi',
    category: 'greek',
    glyph: 'φ',
    latex: '\\varphi',
    shortcut: 'phi',
    names: { en: 'Phi', ar: 'فاي', de: 'Phi' },
    keywords: ['greek', 'phase', 'golden'],
  },
  {
    id: 'Phi',
    category: 'greek',
    glyph: 'Φ',
    latex: '\\Phi',
    shortcut: 'Phi',
    names: { en: 'Phi (flux)', ar: 'فاي كبيرة / تدفق', de: 'Phi groß' },
    keywords: ['greek', 'flux', 'تدفق'],
  },
  {
    id: 'chi',
    category: 'greek',
    glyph: 'χ',
    latex: '\\chi',
    shortcut: 'chi',
    names: { en: 'Chi', ar: 'كاي', de: 'Chi' },
    keywords: ['greek', 'chi-squared'],
  },
  {
    id: 'psi',
    category: 'greek',
    glyph: 'ψ',
    latex: '\\psi',
    shortcut: 'psi',
    names: { en: 'Psi', ar: 'بساي', de: 'Psi' },
    keywords: ['greek', 'wavefunction'],
  },
  {
    id: 'Psi',
    category: 'greek',
    glyph: 'Ψ',
    latex: '\\Psi',
    shortcut: 'Psi',
    names: { en: 'Psi (capital)', ar: 'بساي كبيرة', de: 'Psi groß' },
    keywords: ['greek'],
  },
  {
    id: 'omega',
    category: 'greek',
    glyph: 'ω',
    latex: '\\omega',
    shortcut: 'omega',
    names: { en: 'Omega (angular speed)', ar: 'أوميغا صغيرة', de: 'Omega klein' },
    keywords: ['greek', 'angular'],
  },
  {
    id: 'Omega',
    category: 'greek',
    glyph: 'Ω',
    latex: '\\Omega',
    shortcut: 'Omega',
    names: { en: 'Omega (ohm)', ar: 'أوم / أوميغا كبيرة', de: 'Ohm / Omega groß' },
    keywords: ['greek', 'ohm', 'resistance', 'مقاومة'],
  },

  // Operators
  {
    id: 'plus-minus',
    category: 'operators',
    glyph: '±',
    latex: '\\pm',
    names: { en: 'Plus or minus', ar: 'زائد أو ناقص', de: 'Plusminus' },
    keywords: ['pm', 'tolerance', 'خطأ'],
  },
  {
    id: 'minus-plus',
    category: 'operators',
    glyph: '∓',
    latex: '\\mp',
    names: { en: 'Minus or plus', ar: 'ناقص أو زائد', de: 'Minusplus' },
    keywords: ['mp'],
  },
  {
    id: 'times',
    category: 'operators',
    glyph: '×',
    latex: '\\times',
    names: { en: 'Multiply (cross)', ar: 'ضرب', de: 'Malzeichen' },
    keywords: ['multiply', 'cross', 'product'],
  },
  {
    id: 'cdot',
    category: 'operators',
    glyph: '·',
    latex: '\\cdot',
    names: { en: 'Dot product', ar: 'ضرب نقطي', de: 'Malpunkt' },
    keywords: ['dot', 'multiply'],
  },
  {
    id: 'div',
    category: 'operators',
    glyph: '÷',
    latex: '\\div',
    names: { en: 'Divide', ar: 'قسمة', de: 'Geteiltzeichen' },
    keywords: ['divide', 'division'],
  },
  {
    id: 'sqrt',
    category: 'operators',
    glyph: '√',
    latex: '\\sqrt{x}',
    names: { en: 'Square root', ar: 'جذر تربيعي', de: 'Quadratwurzel' },
    keywords: ['root', 'radical', 'جذر'],
  },
  {
    id: 'cbrt',
    category: 'operators',
    glyph: '∛',
    latex: '\\sqrt[3]{x}',
    names: { en: 'Cube root', ar: 'جذر تكعيبي', de: 'Kubikwurzel' },
    keywords: ['root', 'cube'],
  },
  {
    id: 'compose',
    category: 'operators',
    glyph: '∘',
    latex: '\\circ',
    names: { en: 'Composition', ar: 'تركيب دالتين', de: 'Verkettung' },
    keywords: ['circle', 'compose'],
  },
  {
    id: 'oplus',
    category: 'operators',
    glyph: '⊕',
    latex: '\\oplus',
    names: { en: 'Direct sum / XOR', ar: 'جمع مباشر', de: 'Direkte Summe' },
    keywords: ['xor', 'plus'],
  },
  {
    id: 'otimes',
    category: 'operators',
    glyph: '⊗',
    latex: '\\otimes',
    names: { en: 'Tensor product', ar: 'ضرب تنسوري', de: 'Tensorprodukt' },
    keywords: ['tensor', 'product'],
  },

  // Relations
  {
    id: 'neq',
    category: 'relations',
    glyph: '≠',
    latex: '\\neq',
    names: { en: 'Not equal', ar: 'لا يساوي', de: 'Ungleich' },
    keywords: ['not equal', 'diff'],
  },
  {
    id: 'leq',
    category: 'relations',
    glyph: '≤',
    latex: '\\leq',
    names: { en: 'Less than or equal', ar: 'أصغر أو يساوي', de: 'Kleiner gleich' },
    keywords: ['le', 'inequality'],
  },
  {
    id: 'geq',
    category: 'relations',
    glyph: '≥',
    latex: '\\geq',
    names: { en: 'Greater than or equal', ar: 'أكبر أو يساوي', de: 'Größer gleich' },
    keywords: ['ge', 'inequality'],
  },
  {
    id: 'approx',
    category: 'relations',
    glyph: '≈',
    latex: '\\approx',
    names: { en: 'Approximately equal', ar: 'يساوي تقريباً', de: 'Ungefähr gleich' },
    keywords: ['approx', 'tilde', 'تقريباً'],
  },
  {
    id: 'equiv',
    category: 'relations',
    glyph: '≡',
    latex: '\\equiv',
    names: { en: 'Identical / congruent', ar: 'يطابق / يكافئ', de: 'Identisch / Kongruent' },
    keywords: ['mod', 'equivalent'],
  },
  {
    id: 'propto',
    category: 'relations',
    glyph: '∝',
    latex: '\\propto',
    names: { en: 'Proportional to', ar: 'يتناسب مع', de: 'Proportional zu' },
    keywords: ['proportional'],
  },
  {
    id: 'sim',
    category: 'relations',
    glyph: '∼',
    latex: '\\sim',
    names: { en: 'Similar / distributed', ar: 'مشابه / يتبع توزيع', de: 'Ähnlich' },
    keywords: ['similar', 'tilde'],
  },
  {
    id: 'cong',
    category: 'relations',
    glyph: '≅',
    latex: '\\cong',
    names: { en: 'Congruent', ar: 'متطابق', de: 'Kongruent' },
    keywords: ['congruent'],
  },

  // Arrows
  {
    id: 'right',
    category: 'arrows',
    glyph: '→',
    latex: '\\rightarrow',
    names: { en: 'Right arrow', ar: 'سهم لليمين', de: 'Pfeil rechts' },
    keywords: ['arrow', 'leads to', 'سهم'],
  },
  {
    id: 'left',
    category: 'arrows',
    glyph: '←',
    latex: '\\leftarrow',
    names: { en: 'Left arrow', ar: 'سهم لليسار', de: 'Pfeil links' },
    keywords: ['arrow', 'سهم'],
  },
  {
    id: 'lr',
    category: 'arrows',
    glyph: '↔',
    latex: '\\leftrightarrow',
    names: { en: 'Left-right arrow', ar: 'سهم مزدوج الاتجاه', de: 'Doppelpfeil' },
    keywords: ['arrow', 'both'],
  },
  {
    id: 'implies',
    category: 'arrows',
    glyph: '⇒',
    latex: '\\Rightarrow',
    names: { en: 'Implies', ar: 'يستلزم / يؤدي إلى', de: 'Impliziert' },
    keywords: ['implies', 'double arrow'],
  },
  {
    id: 'impliedby',
    category: 'arrows',
    glyph: '⇐',
    latex: '\\Leftarrow',
    names: { en: 'Implied by', ar: 'ينتج عن', de: 'Folgt aus' },
    keywords: ['double arrow'],
  },
  {
    id: 'iff',
    category: 'arrows',
    glyph: '⇔',
    latex: '\\Leftrightarrow',
    names: { en: 'If and only if', ar: 'إذا وفقط إذا', de: 'Genau dann wenn' },
    keywords: ['iff', 'equivalence'],
  },
  {
    id: 'up',
    category: 'arrows',
    glyph: '↑',
    latex: '\\uparrow',
    names: { en: 'Up arrow (increase)', ar: 'سهم للأعلى (زيادة)', de: 'Pfeil hoch' },
    keywords: ['increase', 'up'],
  },
  {
    id: 'down',
    category: 'arrows',
    glyph: '↓',
    latex: '\\downarrow',
    names: { en: 'Down arrow (decrease)', ar: 'سهم للأسفل (نقصان)', de: 'Pfeil runter' },
    keywords: ['decrease', 'precipitate', 'down'],
  },
  {
    id: 'mapsto',
    category: 'arrows',
    glyph: '↦',
    latex: '\\mapsto',
    names: { en: 'Maps to', ar: 'يُقرن بـ', de: 'Wird abgebildet auf' },
    keywords: ['function', 'map'],
  },
  {
    id: 'equilibrium-arrow',
    category: 'arrows',
    glyph: '⇌',
    latex: '\\rightleftharpoons',
    names: { en: 'Equilibrium arrow', ar: 'سهم اتزان كيميائي', de: 'Gleichgewichtspfeil' },
    keywords: ['equilibrium', 'reversible', 'chemistry'],
  },

  // Sets & logic
  {
    id: 'in',
    category: 'sets',
    glyph: '∈',
    latex: '\\in',
    names: { en: 'Element of', ar: 'ينتمي إلى', de: 'Element von' },
    keywords: ['member', 'set'],
  },
  {
    id: 'notin',
    category: 'sets',
    glyph: '∉',
    latex: '\\notin',
    names: { en: 'Not an element of', ar: 'لا ينتمي إلى', de: 'Kein Element von' },
    keywords: ['set'],
  },
  {
    id: 'subset',
    category: 'sets',
    glyph: '⊂',
    latex: '\\subset',
    names: { en: 'Proper subset', ar: 'مجموعة جزئية', de: 'Echte Teilmenge' },
    keywords: ['subset'],
  },
  {
    id: 'subseteq',
    category: 'sets',
    glyph: '⊆',
    latex: '\\subseteq',
    names: { en: 'Subset or equal', ar: 'مجموعة جزئية أو تساوي', de: 'Teilmenge' },
    keywords: ['subset'],
  },
  {
    id: 'union',
    category: 'sets',
    glyph: '∪',
    latex: '\\cup',
    names: { en: 'Union', ar: 'اتحاد', de: 'Vereinigung' },
    keywords: ['union', 'or'],
  },
  {
    id: 'intersection',
    category: 'sets',
    glyph: '∩',
    latex: '\\cap',
    names: { en: 'Intersection', ar: 'تقاطع', de: 'Schnittmenge' },
    keywords: ['intersection', 'and'],
  },
  {
    id: 'emptyset',
    category: 'sets',
    glyph: '∅',
    latex: '\\emptyset',
    names: { en: 'Empty set', ar: 'مجموعة خالية', de: 'Leere Menge' },
    keywords: ['empty', 'null'],
  },
  {
    id: 'forall',
    category: 'sets',
    glyph: '∀',
    latex: '\\forall',
    names: { en: 'For all', ar: 'لكل', de: 'Für alle' },
    keywords: ['logic', 'universal'],
  },
  {
    id: 'exists',
    category: 'sets',
    glyph: '∃',
    latex: '\\exists',
    names: { en: 'There exists', ar: 'يوجد', de: 'Es existiert' },
    keywords: ['logic'],
  },
  {
    id: 'reals',
    category: 'sets',
    glyph: 'ℝ',
    latex: '\\mathbb{R}',
    names: { en: 'Real numbers', ar: 'الأعداد الحقيقية', de: 'Reelle Zahlen' },
    keywords: ['real', 'numbers'],
  },
  {
    id: 'integers',
    category: 'sets',
    glyph: 'ℤ',
    latex: '\\mathbb{Z}',
    names: { en: 'Integers', ar: 'الأعداد الصحيحة', de: 'Ganze Zahlen' },
    keywords: ['integer'],
  },
  {
    id: 'naturals',
    category: 'sets',
    glyph: 'ℕ',
    latex: '\\mathbb{N}',
    names: { en: 'Natural numbers', ar: 'الأعداد الطبيعية', de: 'Natürliche Zahlen' },
    keywords: ['natural'],
  },

  // Calculus
  {
    id: 'integral',
    category: 'calculus',
    glyph: '∫',
    latex: '\\int',
    names: { en: 'Integral', ar: 'تكامل', de: 'Integral' },
    keywords: ['calculus', 'area'],
  },
  {
    id: 'contour',
    category: 'calculus',
    glyph: '∮',
    latex: '\\oint',
    names: { en: 'Contour integral', ar: 'تكامل مغلق', de: 'Ringintegral' },
    keywords: ['loop', 'flux'],
  },
  {
    id: 'partial',
    category: 'calculus',
    glyph: '∂',
    latex: '\\partial',
    names: { en: 'Partial derivative', ar: 'مشتق جزئي', de: 'Partielle Ableitung' },
    keywords: ['derivative'],
  },
  {
    id: 'nabla',
    category: 'calculus',
    glyph: '∇',
    latex: '\\nabla',
    names: { en: 'Nabla / gradient', ar: 'نابلا / تدرج', de: 'Nabla / Gradient' },
    keywords: ['gradient', 'divergence'],
  },
  {
    id: 'infinity',
    category: 'calculus',
    glyph: '∞',
    latex: '\\infty',
    shortcut: 'infty',
    names: { en: 'Infinity', ar: 'ما لا نهاية', de: 'Unendlich' },
    keywords: ['infinite', 'limit'],
  },
  {
    id: 'sum',
    category: 'calculus',
    glyph: '∑',
    latex: '\\sum',
    names: { en: 'Summation', ar: 'مجموع', de: 'Summe' },
    keywords: ['sum', 'series'],
  },
  {
    id: 'prod',
    category: 'calculus',
    glyph: '∏',
    latex: '\\prod',
    names: { en: 'Product', ar: 'جداء', de: 'Produkt' },
    keywords: ['product'],
  },
  {
    id: 'prime',
    category: 'calculus',
    glyph: '′',
    latex: "'",
    names: { en: 'Prime (derivative)', ar: 'فتحة (مشتقة)', de: 'Strich (Ableitung)' },
    keywords: ['derivative'],
  },

  // Geometry
  {
    id: 'angle',
    category: 'geometry',
    glyph: '∠',
    latex: '\\angle',
    names: { en: 'Angle', ar: 'زاوية', de: 'Winkel' },
    keywords: ['triangle', 'degree'],
  },
  {
    id: 'degree',
    category: 'geometry',
    glyph: '°',
    latex: '^\\circ',
    names: { en: 'Degree', ar: 'درجة', de: 'Grad' },
    keywords: ['angle', 'temperature'],
  },
  {
    id: 'perp',
    category: 'geometry',
    glyph: '⊥',
    latex: '\\perp',
    names: { en: 'Perpendicular', ar: 'عمودي على', de: 'Senkrecht' },
    keywords: ['orthogonal', 'right angle'],
  },
  {
    id: 'parallel',
    category: 'geometry',
    glyph: '∥',
    latex: '\\parallel',
    names: { en: 'Parallel', ar: 'موازٍ لـ', de: 'Parallel' },
    keywords: ['lines'],
  },
  {
    id: 'triangle',
    category: 'geometry',
    glyph: '△',
    latex: '\\triangle',
    names: { en: 'Triangle', ar: 'مثلث', de: 'Dreieck' },
    keywords: ['shape'],
  },
  {
    id: 'measured-angle',
    category: 'geometry',
    glyph: '∡',
    latex: '\\measuredangle',
    names: { en: 'Measured angle', ar: 'قياس زاوية', de: 'Gemessener Winkel' },
    keywords: ['angle'],
  },

  // Chemistry
  {
    id: 'chem-eq',
    category: 'chemistry',
    glyph: '⇌',
    latex: '\\ce{A <=> B}',
    names: { en: 'Reversible reaction', ar: 'تفاعل عكوس', de: 'Gleichgewichtsreaktion' },
    keywords: ['equilibrium', 'mhchem'],
  },
  {
    id: 'chem-rxn',
    category: 'chemistry',
    glyph: '⟶',
    latex: '\\ce{A -> B}',
    names: { en: 'Reaction arrow', ar: 'سهم التفاعل', de: 'Reaktionspfeil' },
    keywords: ['reaction', 'mhchem'],
  },
  {
    id: 'chem-water',
    category: 'chemistry',
    glyph: 'H₂O',
    latex: '\\ce{H2O}',
    names: { en: 'Water formula', ar: 'صيغة الماء', de: 'Wasserformel' },
    keywords: ['water'],
  },
  {
    id: 'chem-gas',
    category: 'chemistry',
    glyph: '↑',
    latex: '\\ce{^}',
    names: { en: 'Gas evolved', ar: 'تصاعد غاز', de: 'Gas entweicht' },
    keywords: ['gas'],
  },
  {
    id: 'chem-precip',
    category: 'chemistry',
    glyph: '↓',
    latex: '\\ce{v}',
    names: { en: 'Precipitate formed', ar: 'تكوّن راسب', de: 'Niederschlag' },
    keywords: ['precipitate'],
  },
  {
    id: 'chem-heat',
    category: 'chemistry',
    glyph: 'Δ',
    latex: '\\ce{->[\\Delta]}',
    names: { en: 'Heat catalyst', ar: 'تسخين / حرارة', de: 'Wärme' },
    keywords: ['heat', 'catalyst'],
  },

  // Units
  {
    id: 'celsius',
    category: 'units',
    glyph: '℃',
    latex: '^\\circ\\mathrm{C}',
    names: { en: 'Degrees Celsius', ar: 'درجة مئوية', de: 'Grad Celsius' },
    keywords: ['temperature'],
  },
  {
    id: 'kelvin',
    category: 'units',
    glyph: 'K',
    latex: '\\mathrm{K}',
    names: { en: 'Kelvin', ar: 'كلفن', de: 'Kelvin' },
    keywords: ['temperature'],
  },
  {
    id: 'angstrom',
    category: 'units',
    glyph: 'Å',
    latex: '\\text{\\AA}',
    names: { en: 'Angstrom', ar: 'أنغستروم', de: 'Angström' },
    keywords: ['length', 'atomic'],
  },
  {
    id: 'micro',
    category: 'units',
    glyph: 'µ',
    latex: '\\mu\\mathrm{m}',
    names: { en: 'Micrometer', ar: 'ميكرومتر', de: 'Mikrometer' },
    keywords: ['micro', 'unit'],
  },
  {
    id: 'ohm',
    category: 'units',
    glyph: 'Ω',
    latex: '\\Omega',
    names: { en: 'Ohm', ar: 'أوم', de: 'Ohm' },
    keywords: ['resistance'],
  },
  {
    id: 'per-mille',
    category: 'units',
    glyph: '‰',
    latex: '\\text{\\textperthousand}',
    names: { en: 'Per mille', ar: 'في الألف', de: 'Promille' },
    keywords: ['percent'],
  },

  // Fractions & powers
  {
    id: 'half',
    category: 'fractions',
    glyph: '½',
    latex: '\\frac{1}{2}',
    names: { en: 'One half', ar: 'نصف', de: 'Einhalb' },
    keywords: ['half', 'fraction', '1/2'],
  },
  {
    id: 'third',
    category: 'fractions',
    glyph: '⅓',
    latex: '\\frac{1}{3}',
    names: { en: 'One third', ar: 'ثلث', de: 'Ein Drittel' },
    keywords: ['third', '1/3'],
  },
  {
    id: 'quarter',
    category: 'fractions',
    glyph: '¼',
    latex: '\\frac{1}{4}',
    names: { en: 'One quarter', ar: 'ربع', de: 'Ein Viertel' },
    keywords: ['quarter', '1/4'],
  },
  {
    id: 'sup2',
    category: 'fractions',
    glyph: '²',
    latex: '^{2}',
    names: { en: 'Squared', ar: 'تربيع', de: 'Quadrat' },
    keywords: ['power', 'square', '2'],
  },
  {
    id: 'sup3',
    category: 'fractions',
    glyph: '³',
    latex: '^{3}',
    names: { en: 'Cubed', ar: 'تكعيب', de: 'Hoch drei' },
    keywords: ['power', 'cube', '3'],
  },
  {
    id: 'sub2',
    category: 'fractions',
    glyph: '₂',
    latex: '_{2}',
    names: { en: 'Subscript 2', ar: 'دليل ٢', de: 'Tiefgestellt 2' },
    keywords: ['subscript', 'h2o'],
  },
]

const SHORTCUT_MAP: ReadonlyMap<string, string> = new Map(
  SYMBOL_CATALOG.filter((s) => s.shortcut).map((s) => [s.shortcut ?? '', s.glyph]),
)

export function lookupSymbolShortcut(name: string): string | undefined {
  return SHORTCUT_MAP.get(name)
}

export function searchSymbols(query: string, category?: SymbolCategory | 'all'): SymbolEntry[] {
  const base =
    category && category !== 'all'
      ? SYMBOL_CATALOG.filter((s) => s.category === category)
      : [...SYMBOL_CATALOG]
  const q = query.trim()
  if (!q) return base
  return base.filter((s) => {
    const haystack = [
      s.id,
      s.glyph,
      s.latex,
      s.shortcut ?? '',
      s.names.en,
      s.names.ar,
      s.names.de,
      ...s.keywords,
    ].join(' ')
    return matchesQuery(haystack, q)
  })
}

const RECENT_SYMBOLS_KEY = 'mynota.pages.recentSymbols'
const MAX_RECENT_SYMBOLS = 12

export function readRecentSymbolIds(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_SYMBOLS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

export function recordRecentSymbolId(id: string): string[] {
  const cur = readRecentSymbolIds().filter((x) => x !== id)
  cur.unshift(id)
  const next = cur.slice(0, MAX_RECENT_SYMBOLS)
  try {
    localStorage.setItem(RECENT_SYMBOLS_KEY, JSON.stringify(next))
  } catch {
    /* storage optional */
  }
  return next
}
