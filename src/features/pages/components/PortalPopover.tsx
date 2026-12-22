import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'

interface PortalPopoverProps {
  open: boolean
  anchorRef?: RefObject<HTMLElement | null>
  anchorRect?: DOMRect | null
  onClose: () => void
  align?: 'start' | 'end'
  side?: 'bottom' | 'top'
  offset?: number
  className?: string
  children: ReactNode
  role?: string
  ariaLabel?: string
}

/**
 * Renders a popover or menu inside `document.body` using the shared `--z-popover` layer,
 * flipping/shifting automatically so it never clips inside scroll containers or off-screen.
 */
export function PortalPopover({
  open,
  anchorRef,
  anchorRect,
  onClose,
  align = 'start',
  side = 'bottom',
  offset = 6,
  className = '',
  children,
  role = 'menu',
  ariaLabel,
}: PortalPopoverProps) {
  const popRef = useRef<HTMLDivElement>(null)
  const [coords, setCoords] = useState<{ top: number; left: number; ready: boolean }>({
    top: -9999,
    left: -9999,
    ready: false,
  })

  useLayoutEffect(() => {
    if (!open) return
    const updatePosition = () => {
      const pop = popRef.current
      if (!pop) return
      const aRect = anchorRect ?? anchorRef?.current?.getBoundingClientRect()
      if (!aRect) return
      const pRect = pop.getBoundingClientRect()
      const vw = window.innerWidth
      const vh = window.innerHeight
      const isRtl = document.documentElement.dir === 'rtl'
      const pad = 8

      const resolvedAlignStart = isRtl ? align === 'end' : align === 'start'
      let left = resolvedAlignStart ? aRect.left : aRect.right - pRect.width
      if (left + pRect.width > vw - pad) left = vw - pad - pRect.width
      if (left < pad) left = pad

      let top = side === 'bottom' ? aRect.bottom + offset : aRect.top - pRect.height - offset
      if (side === 'bottom' && top + pRect.height > vh - pad && aRect.top - pRect.height - offset >= pad) {
        top = aRect.top - pRect.height - offset
      } else if (side === 'top' && top < pad && aRect.bottom + offset + pRect.height <= vh - pad) {
        top = aRect.bottom + offset
      }
      top = Math.max(pad, Math.min(vh - pad - pRect.height, top))

      setCoords({ top: Math.round(top), left: Math.round(left), ready: true })
    }

    updatePosition()
    window.addEventListener('resize', updatePosition)
    window.addEventListener('scroll', updatePosition, true)
    return () => {
      window.removeEventListener('resize', updatePosition)
      window.removeEventListener('scroll', updatePosition, true)
    }
  }, [open, anchorRef, anchorRect, align, side, offset])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null
      if (!target) return
      if (popRef.current?.contains(target)) return
      if (anchorRef?.current?.contains(target)) return
      onClose()
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
        anchorRef?.current?.focus()
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open, anchorRef, onClose])

  if (!open || typeof document === 'undefined') return null

  return createPortal(
    <div
      ref={popRef}
      role={role}
      aria-label={ariaLabel}
      style={{ top: `${coords.top}px`, left: `${coords.left}px`, visibility: coords.ready ? 'visible' : 'hidden' }}
      className={`mynota-portal-popover z-[var(--z-popover,40)] ${className}`}
    >
      {children}
    </div>,
    document.body,
  )
}
