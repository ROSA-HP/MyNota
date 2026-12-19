import { FilePlus2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Avatar } from '@/app/Avatar'
import { Alert, Button } from '@/components/ui'
import { chapterColor } from '@/features/workspace/canvas/visuals'
import { personName } from '@/features/workspace/live/LivePresence'
import { personColor } from '@/features/workspace/live/presence'
import { pagePeople, usePresence } from '@/features/workspace/live/presenceStore'
import type { PageJsonContent, PageRow } from '@/lib/database.types'
import type * as Y from 'yjs'
import { PageEditor } from './editor/PageEditor'
import { MAX_PAGE_TITLE } from './types'

interface PageSheetProps {
  page: PageRow | null
  title: string
  wordCount: number
  canEdit: boolean
  fragment?: Y.XmlFragment | null
  staticContent?: PageJsonContent | null
  hasAnyPages: boolean
  recoveredNotice: boolean
  tooLargeNotice: boolean
  deletedNotice: boolean
  onTitleChange: (next: string) => void
  onTitleBlur: () => void
  onJsonChange?: (json: PageJsonContent) => void
  onCreateFirstPage?: () => void
  onOpenFirstPage?: () => void
  onDismissDeleted?: () => void
}

export function PageSheet({
  page,
  title,
  wordCount,
  canEdit,
  fragment,
  staticContent,
  hasAnyPages,
  recoveredNotice,
  tooLargeNotice,
  deletedNotice,
  onTitleChange,
  onTitleBlur,
  onJsonChange,
  onCreateFirstPage,
  onOpenFirstPage,
  onDismissDeleted,
}: PageSheetProps) {
  const { t } = useTranslation()
  const here = usePresence((s) => s.here)
  const people = usePresence((s) => s.people)
  const viewers = pagepeopleList(here, page?.id)

  if (deletedNotice) {
    return (
      <div className="mx-auto w-full max-w-[780px]">
        <div className="mynota-page-sheet rounded-neo-lg border-2 border-line bg-white p-6 text-[#121c1b] neo-shadow sm:p-10">
          <Alert tone="warning">
            <p className="font-bold">{t('pages.deletedTitle')}</p>
            <p className="mt-1 text-sm">{t('pages.deletedNotice')}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {onOpenFirstPage && (
                <Button size="sm" onClick={onOpenFirstPage}>
                  {t('pages.openAnother')}
                </Button>
              )}
              {onDismissDeleted && (
                <Button variant="secondary" size="sm" onClick={onDismissDeleted}>
                  {t('common.close')}
                </Button>
              )}
            </div>
          </Alert>
        </div>
      </div>
    )
  }

  if (!page) {
    return (
      <div className="mx-auto w-full max-w-[780px]">
        <div className="mynota-page-sheet flex min-h-[54vh] flex-col items-center justify-center rounded-neo-lg border-2 border-line bg-white p-8 text-center text-[#121c1b] neo-shadow sm:p-12">
          <h2 className="text-xl font-bold">
            {hasAnyPages ? t('pages.empty.pickTitle') : t('pages.empty.title')}
          </h2>
          <p className="mt-2 max-w-md text-sm text-[#46524f]">
            {hasAnyPages
              ? t('pages.empty.pickBody')
              : canEdit
                ? t('pages.empty.body')
                : t('pages.empty.readOnlyBody')}
          </p>
          {canEdit && onCreateFirstPage && (
            <Button
              size="md"
              className="mt-5"
              icon={<FilePlus2 size={17} aria-hidden />}
              onClick={onCreateFirstPage}
            >
              {t('pages.tree.newPage')}
            </Button>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-[780px]">
      {(recoveredNotice || tooLargeNotice) && (
        <div className="mb-3 space-y-2">
          {recoveredNotice && (
            <Alert tone="info">
              {t('pages.recoveredNotice')}
            </Alert>
          )}
          {tooLargeNotice && (
            <Alert tone="warning">
              {t('pages.tooLargeNotice')}
            </Alert>
          )}
        </div>
      )}

      <article className="mynota-page-sheet rounded-neo-lg border-2 border-line bg-white px-6 py-7 text-[#121c1b] neo-shadow sm:px-11 sm:py-10">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[#5c6865]">
          <span className="font-mono font-semibold tabular-nums">
            {t('pages.words', { count: wordCount })}
          </span>
          {viewers.length > 0 && (
            <div
              className="flex items-center gap-1.5"
              aria-label={t('pages.hereOnPage', { count: viewers.length })}
            >
              <div className="flex items-center">
                {viewers.slice(0, 4).map((h) => {
                  const p = people[h.userId]
                  const name = personName(p)
                  return (
                    <span
                      key={h.session}
                      title={name}
                      className="-ms-1.5 rounded-full first:ms-0"
                      style={{
                        boxShadow: `0 0 0 2px ${chapterColor(personColor(h.userId)).strong}`,
                      }}
                    >
                      <Avatar
                        name={p?.name ?? ''}
                        username={p?.username ?? '?'}
                        url={p?.avatar_url ?? null}
                        size={24}
                      />
                    </span>
                  )
                })}
              </div>
            </div>
          )}
        </div>

        <input
          type="text"
          dir="auto"
          readOnly={!canEdit}
          value={title}
          maxLength={MAX_PAGE_TITLE}
          placeholder={t('pages.untitled')}
          aria-label={t('pages.titleLabel')}
          onChange={(e) => onTitleChange(e.target.value)}
          onBlur={onTitleBlur}
          className="mb-5 w-full border-0 bg-transparent text-2xl font-bold tracking-tight text-[#121c1b] placeholder:text-[#9aa1b1] focus:outline-none sm:text-3xl"
        />

        <PageEditor
          key={`${page.id}:${fragment ? 'live' : 'static'}`}
          pageId={page.id}
          fragment={fragment}
          staticContent={staticContent ?? page.content_json}
          canEdit={canEdit}
          onJsonChange={onJsonChange}
        />
      </article>
    </div>
  )
}

function pagepeopleList(here: ReturnType<typeof usePresence.getState>['here'], pageId?: string) {
  return pagePeople(here, pageId)
}
