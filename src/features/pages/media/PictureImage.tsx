import type { CSSProperties, ReactNode } from 'react'
import { shownAspect } from './imageGeometry'
import type { PictureLook } from './mediaTypes'

const pct = (n: number) => `${n * 100}%`

/** The picture itself, cropped and turned with CSS only: the stored file never changes. */
export function PictureImage({
  look,
  url,
  alt,
  children,
}: {
  look: Pick<PictureLook, 'crop' | 'rot' | 'nw' | 'nh'>
  url: string | null
  alt: string
  /** Shown instead of the picture while there is none. */
  children?: ReactNode
}) {
  const aspect = shownAspect(look.nw, look.nh, look.crop, look.rot)
  const turned = look.rot === 90 || look.rot === 270
  const c = look.crop ?? { x: 0, y: 0, w: 1, h: 1 }
  const box: CSSProperties = {
    left: '50%',
    top: '50%',
    width: turned ? pct(1 / aspect) : '100%',
    height: turned ? pct(aspect) : '100%',
    transform: `translate(-50%, -50%) rotate(${look.rot}deg)`,
  }
  if (!url) return <div className="absolute inset-0 overflow-hidden rounded-[inherit]">{children}</div>
  return (
    <div className="absolute inset-0 overflow-hidden rounded-[inherit]">
      <div className="absolute overflow-hidden" style={box}>
        <img
          src={url}
          alt={alt}
          width={Math.round(look.nw)}
          height={Math.round(look.nh)}
          loading="lazy"
          decoding="async"
          draggable={false}
          referrerPolicy="no-referrer"
          className="mynota-picture-img"
          style={{ width: pct(1 / c.w), height: pct(1 / c.h), left: pct(-c.x / c.w), top: pct(-c.y / c.h) }}
        />
      </div>
    </div>
  )
}
