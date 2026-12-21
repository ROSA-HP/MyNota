import {
  Bookmark,
  BookOpen,
  Calculator,
  Calendar,
  CheckSquare,
  Clock,
  Code2,
  Compass,
  FileText,
  FlaskConical,
  Globe,
  Layers,
  Lightbulb,
  PenTool,
  Sparkles,
  Star,
  Target,
  type LucideIcon,
} from 'lucide-react'

export const PAGE_LUCIDE_ICONS: ReadonlyArray<{ id: string; Icon: LucideIcon; label: string }> = [
  { id: 'lucide:file-text', Icon: FileText, label: 'Note' },
  { id: 'lucide:book-open', Icon: BookOpen, label: 'Book' },
  { id: 'lucide:lightbulb', Icon: Lightbulb, label: 'Idea' },
  { id: 'lucide:flask', Icon: FlaskConical, label: 'Science' },
  { id: 'lucide:calculator', Icon: Calculator, label: 'Math' },
  { id: 'lucide:globe', Icon: Globe, label: 'World' },
  { id: 'lucide:sparkles', Icon: Sparkles, label: 'Highlight' },
  { id: 'lucide:calendar', Icon: Calendar, label: 'Calendar' },
  { id: 'lucide:bookmark', Icon: Bookmark, label: 'Bookmark' },
  { id: 'lucide:star', Icon: Star, label: 'Star' },
  { id: 'lucide:compass', Icon: Compass, label: 'Guide' },
  { id: 'lucide:clock', Icon: Clock, label: 'Timeline' },
  { id: 'lucide:check-square', Icon: CheckSquare, label: 'Tasks' },
  { id: 'lucide:target', Icon: Target, label: 'Goal' },
  { id: 'lucide:layers', Icon: Layers, label: 'Overview' },
  { id: 'lucide:code', Icon: Code2, label: 'Code' },
  { id: 'lucide:pen-tool', Icon: PenTool, label: 'Draft' },
]

export const PAGE_EMOJIS: readonly string[] = [
  '📝', '📚', '📖', '📓', '✏️', '🧠', '💡', '🔬',
  '🧪', '🧬', '📐', '📊', '🌍', '🏛️', '⚖️', '💻',
  '🎯', '✅', '⭐', '🔥', '💬', '❓', '📌', '🗂️',
]

export const INLINE_EMOJIS: ReadonlyArray<{ emoji: string; name: string; keywords: string[] }> = [
  { emoji: '✅', name: 'check', keywords: ['done', 'ok', 'صح', 'تم', 'fertig'] },
  { emoji: '⭐', name: 'star', keywords: ['important', 'favorite', 'نجمة', 'مهم', 'stern'] },
  { emoji: '💡', name: 'bulb', keywords: ['idea', 'tip', 'فكرة', 'idee'] },
  { emoji: '🔥', name: 'fire', keywords: ['hot', 'urgent', 'مهم', 'wichtig'] },
  { emoji: '⚠️', name: 'warning', keywords: ['alert', 'caution', 'تحذير', 'warnung'] },
  { emoji: '📌', name: 'pin', keywords: ['note', 'remember', 'تذكير', 'pin'] },
  { emoji: '🧠', name: 'brain', keywords: ['concept', 'memory', 'عقل', 'wissen'] },
  { emoji: '📚', name: 'books', keywords: ['study', 'read', 'كتب', 'lernen'] },
  { emoji: '❓', name: 'question', keywords: ['ask', 'why', 'سؤال', 'frage'] },
  { emoji: '🎯', name: 'target', keywords: ['goal', 'exam', 'هدف', 'ziel'] },
  { emoji: '🔬', name: 'microscope', keywords: ['science', 'bio', 'علوم', 'forschung'] },
  { emoji: '💻', name: 'laptop', keywords: ['code', 'dev', 'برمجة', 'code'] },
  { emoji: '❤️', name: 'heart', keywords: ['love', 'like', 'حب', 'herz'] },
  { emoji: '👍', name: 'thumbsup', keywords: ['good', 'yes', 'ممتاز', 'gut'] },
  { emoji: '➡️', name: 'arrow', keywords: ['next', 'then', 'سهم', 'pfeil'] },
  { emoji: '🎉', name: 'tada', keywords: ['celebrate', 'win', 'مبروك', 'super'] },
]

export function getPageLucideIcon(icon: string | null | undefined): LucideIcon | null {
  if (!icon) return null
  if (icon === 'sparkles') return Sparkles
  if (icon === 'calendar') return Calendar
  if (!icon.startsWith('lucide:')) return null
  return PAGE_LUCIDE_ICONS.find((entry) => entry.id === icon)?.Icon ?? null
}
