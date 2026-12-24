import { ChevronRight } from 'lucide-react'

/** Where a card comes from: map › folder › page, then the headings and bullets above its line. */
export function CardContext({ trail, lines }: { trail: readonly string[]; lines: readonly string[] }) {
  return (
    <div className="flex flex-col gap-1.5 text-sm text-ink-muted">
      {trail.length ? (
        <p className="flex flex-wrap items-center gap-1 text-xs font-semibold">
          {trail.map((x, i) => (
            <span key={i} className="inline-flex items-center gap-1">
              {i ? <ChevronRight size={12} aria-hidden className="rtl:-scale-x-100" /> : null}
              <span dir="auto">{x}</span>
            </span>
          ))}
        </p>
      ) : null}
      {lines.length ? (
        <ul>
          {lines.map((x, i) => (
            <li key={i} dir="auto" className="flex gap-1.5" style={{ paddingInlineStart: `${i * 0.9}rem` }}>
              <span aria-hidden>•</span>
              <span>{x}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
