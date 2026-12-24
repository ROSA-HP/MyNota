import { createElement, useState } from 'react'
import { FileText, NotebookPen, Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { Button, Dialog, SelectField, TextField, toast } from '@/components/ui'
import { getPageLucideIcon } from '@/features/pages/editor/icons'
import { createMap } from '@/features/workspace/mapRepo'
import { chapterColor } from '@/features/workspace/canvas/visuals'
import type { ChapterColor, LessonRow, MapRow, SubjectRow } from '@/lib/database.types'
import { newLessonPath } from './lessonsRepo'
import { useUpdated } from './mapBits'

/** Lessons shown before "Show all". */
const SHOWN = 6
const NEW_NOTEBOOK = 'new'

function LessonIcon({ lesson }: { lesson: LessonRow }) {
  const Icon =
    getPageLucideIcon(lesson.icon) ??
    (lesson.icon ? null : lesson.kind === 'sketch' ? NotebookPen : FileText)
  if (Icon) return createElement(Icon, { size: 18, 'aria-hidden': true })
  return <span className="text-base leading-none">{lesson.icon}</span>
}

/** The lessons (written pages) of one subject. */
export function LessonGrid({
  lessons,
  color,
}: {
  lessons: LessonRow[]
  color: ChapterColor | null
}) {
  const { t } = useTranslation()
  const updated = useUpdated()
  const [all, setAll] = useState(false)
  const shown = all ? lessons : lessons.slice(0, SHOWN)
  return (
    <>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((l) => (
          <li key={l.id} className="min-w-0">
            <Link
              to={`/maps/${l.map_id}/pages/${l.id}`}
              className="group flex min-h-16 items-center gap-3 rounded-neo border-2 border-line bg-surface p-2.5 transition-transform duration-200 hover:-translate-y-0.5 hover:neo-shadow-sm"
            >
              <span
                className="flex size-10 shrink-0 items-center justify-center rounded-[8px] border-2 border-line text-ink"
                style={{ background: chapterColor(color ?? 'mint').fill, color: '#121c1b' }}
              >
                <LessonIcon lesson={l} />
              </span>
              <span className="min-w-0 flex-1">
                <span dir="auto" className="block truncate font-bold">
                  {l.title || t('library.untitledLesson')}
                </span>
                <span className="block truncate text-xs text-ink-muted">
                  <bdi>{l.map_title}</bdi> · {updated(l.updated_at)}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {lessons.length > SHOWN && (
        <button
          type="button"
          onClick={() => setAll((v) => !v)}
          className="mt-3 cursor-pointer text-sm font-semibold text-brand underline underline-offset-4"
        >
          {all ? t('library.showFewer') : t('library.showAllLessons', { count: lessons.length })}
        </button>
      )}
    </>
  )
}

/**
 * Asks for the title of a lesson and the map it belongs to. A subject without a map gets one
 * with its own name, because a page always belongs to a map.
 */
export function NewLessonDialog({
  open,
  subject,
  maps,
  onClose,
}: {
  open: boolean
  subject: SubjectRow | null
  /** Maps of this subject the student may write in. */
  maps: MapRow[]
  onClose: () => void
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [title, setTitle] = useState('')
  const [mapId, setMapId] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [seenOpen, setSeenOpen] = useState(false)
  if (open !== seenOpen) {
    setSeenOpen(open)
    if (open) {
      setTitle('')
      setMapId(maps[0]?.id ?? NEW_NOTEBOOK)
      setError(null)
    }
  }

  async function create() {
    const name = title.trim()
    if (!name) return setError(t('library.lesson.errTitle'))
    setBusy(true)
    try {
      const target =
        mapId === NEW_NOTEBOOK
          ? (
              await createMap({
                title: subject?.name ?? name,
                type: 'notes',
                subjectId: subject?.id ?? null,
                language: null,
                paragraphs: [],
              })
            ).mapId
          : mapId
      navigate(newLessonPath(target, name.slice(0, 200)))
    } catch {
      toast(t('library.subject.saveFailed'), 'danger')
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={subject ? t('library.lesson.newIn', { name: subject.name }) : t('library.lesson.new')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button loading={busy} onClick={() => void create()}>
            {t('library.lesson.create')}
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          void create()
        }}
      >
        <TextField
          label={t('library.lesson.title')}
          value={title}
          maxLength={200}
          data-autofocus
          dir="auto"
          error={error}
          onChange={(e) => setTitle(e.target.value)}
        />
        <SelectField
          label={t('library.lesson.map')}
          hint={t('library.lesson.mapHint')}
          value={mapId}
          onChange={(e) => setMapId(e.target.value)}
          options={[
            ...maps.map((m) => ({ value: m.id, label: m.title })),
            {
              value: NEW_NOTEBOOK,
              label: subject
                ? t('library.lesson.newMap', { name: subject.name })
                : t('library.lesson.newMapPlain'),
            },
          ]}
        />
        <button type="submit" hidden />
      </form>
    </Dialog>
  )
}

export function NewLessonButton({ onClick }: { onClick: () => void }) {
  const { t } = useTranslation()
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border-2 border-line bg-ch-mint px-3 text-sm font-semibold text-ink transition-transform hover:-translate-y-0.5"
    >
      <Plus size={15} aria-hidden /> {t('library.lesson.new')}
    </button>
  )
}
