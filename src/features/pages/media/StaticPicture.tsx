import { useMemo } from 'react'
import { PictureBlock } from './PictureBlock'
import { parsePictureData } from './ImageNode'
import { readPictureLook, type ImageStatus } from './mediaTypes'

const nothing = () => undefined

/** A picture in content that is drawn without an editor (far cards, print, previews). */
export function StaticPicture({ id, data }: { id: string; data: string | null }) {
  const attrs = useMemo(() => parsePictureData(data), [data])
  const look = useMemo(() => readPictureLook(attrs), [attrs])
  return (
    <div className="mynota-image-static" style={{ width: `${typeof attrs.w === 'number' ? attrs.w : 60}%` }}>
      <PictureBlock
        id={id}
        look={look}
        status={(attrs.status as ImageStatus | undefined) ?? 'ready'}
        caption={typeof attrs.caption === 'string' ? attrs.caption : ''}
        canEdit={false}
        selected={false}
        onPatch={nothing}
        onDuplicate={nothing}
        onRemove={nothing}
      />
    </div>
  )
}
