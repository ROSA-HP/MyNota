import { useEffect, useMemo, useRef } from 'react'
import { DOMSerializer, type Schema } from '@tiptap/pm/model'
import katex from 'katex'
import { cn } from '@/lib/cn'
import type { PageJsonContent } from '@/lib/database.types'
import { getPageSchema } from './extensions'

let cachedSchema: Schema | null = null

/** Draws the equations of serialised page content (the editor does this with node views). */
function drawMath(root: HTMLElement): void {
  root.querySelectorAll<HTMLElement>('[data-latex]').forEach((el) => {
    try {
      katex.render(el.getAttribute('data-latex') ?? '', el, {
        displayMode: el.tagName === 'DIV',
        throwOnError: false,
        trust: false,
        strict: 'ignore',
      })
    } catch {
      el.textContent = el.getAttribute('data-latex')
    }
  })
}

/**
 * Page content without an editor: for far-away board cards, print bundles and previews. Built
 * through the page schema, so it never sees raw HTML.
 */
export function StaticPageContent({
  json,
  className,
}: {
  json: PageJsonContent | null | undefined
  className?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const fragment = useMemo(() => {
    if (!json || typeof document === 'undefined') return null
    try {
      cachedSchema ??= getPageSchema()
      const node = cachedSchema.nodeFromJSON(json)
      return DOMSerializer.fromSchema(cachedSchema).serializeFragment(node.content)
    } catch {
      return null
    }
  }, [json])

  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (fragment) el.replaceChildren(fragment.cloneNode(true))
    else el.replaceChildren()
    drawMath(el)
  }, [fragment])

  return (
    <div className="mynota-editor">
      <div ref={ref} dir="auto" className={cn('mynota-prosemirror ProseMirror', className)} />
    </div>
  )
}
