import { useEffect, useState, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { computeSheetGuides } from './sheetGeometry'

/**
 * Dashed A4 guides of Sheets mode. An overlay on the paper: it never changes the text layout, so
 * blocks may cross a guide.
 */
export function SheetGuides({
  paperRef,
  zoom,
}: {
  paperRef: RefObject<HTMLElement | null>
  zoom: number
}) {
  const { t } = useTranslation()
  const [height, setHeight] = useState(0)

  useEffect(() => {
    const el = paperRef.current
    if (!el) return
    const measure = () => setHeight(el.offsetHeight)
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [paperRef])

  return (
    <div className="mynota-sheet-guides mynota-print-hide" aria-hidden="true">
      {computeSheetGuides(height, zoom).map((g) => (
        <div key={g.page} className="mynota-sheet-guide" style={{ top: g.top }}>
          <span className="mynota-sheet-guide-label">
            {t('pages.mode.pageLabel', { n: g.page })}
          </span>
        </div>
      ))}
    </div>
  )
}
