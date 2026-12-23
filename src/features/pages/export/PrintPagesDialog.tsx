import { useEffect, useState } from 'react'
import { Printer } from 'lucide-react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { Alert, Button, Dialog } from '@/components/ui'
import type * as Y from 'yjs'
import { cn } from '@/lib/cn'
import type { PageJsonContent, PageRow } from '@/lib/database.types'
import { StaticPageContent } from '../editor/StaticPageContent'
import { normalizeNotebookSettings } from '../notebook/settings'
import { usePagesStore } from '../pagesStore'
import { collectPagesForScope, pageExportDoc, type PageExportScope } from './pageExport'

interface PrintPagesDialogProps {
  open: boolean
  onClose: () => void
  activePage: PageRow | null
  activeContent?: PageJsonContent | null
  activeYDoc?: Y.Doc | null
  mapTitle: string
}

export function PrintPagesDialog({
  open,
  onClose,
  activePage,
  activeContent,
  activeYDoc,
  mapTitle,
}: PrintPagesDialogProps) {
  const { t } = useTranslation()
  const pages = usePagesStore((s) => s.pages)
  const [scope, setScope] = useState<PageExportScope>('current')
  const [includeCover, setIncludeCover] = useState(true)
  const [includeToc, setIncludeToc] = useState(true)
  const [printingBundle, setPrintingBundle] = useState(false)

  const resolvedScope: PageExportScope = !activePage && scope !== 'all' ? 'all' : scope
  const targetPages = collectPagesForScope(pages, activePage, resolvedScope)

  useEffect(() => {
    if (!printingBundle) return
    const onAfterPrint = () => {
      document.body.classList.remove('mynota-printing-bundle')
      setPrintingBundle(false)
    }
    window.addEventListener('afterprint', onAfterPrint)
    document.body.classList.add('mynota-printing-bundle')
    const id = requestAnimationFrame(() => {
      window.print()
    })
    return () => {
      cancelAnimationFrame(id)
      window.removeEventListener('afterprint', onAfterPrint)
      document.body.classList.remove('mynota-printing-bundle')
    }
  }, [printingBundle])

  const handlePrint = () => {
    onClose()
    if (resolvedScope === 'current' && !includeCover && !includeToc) {
      requestAnimationFrame(() => window.print())
      return
    }
    setPrintingBundle(true)
  }

  return (
    <>
      <Dialog
        open={open}
        onClose={onClose}
        title={t('pages.print.title')}
        className="w-[min(94vw,32rem)]"
        footer={
          <>
            <Button variant="ghost" onClick={onClose} className="min-h-10">
              {t('common.cancel')}
            </Button>
            <Button
              onClick={handlePrint}
              disabled={!targetPages.length}
              icon={<Printer size={16} aria-hidden />}
              className="min-h-10"
            >
              {t('pages.header.print')}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <div>
            <span className="mb-1.5 block text-xs font-bold text-ink-muted uppercase">
              {t('pages.export.scopeLabel')}
            </span>
            <div className="flex flex-wrap gap-2">
              {[
                { id: 'current' as const, label: t('pages.export.scopeCurrent'), disabled: !activePage },
                { id: 'folder' as const, label: t('pages.export.scopeFolder'), disabled: !activePage?.parent_id },
                { id: 'all' as const, label: t('pages.export.scopeAll') },
              ].map((s) => (
                <button
                  key={s.id}
                  type="button"
                  disabled={s.disabled}
                  onClick={() => setScope(s.id)}
                  className={cn(
                    'min-h-9 cursor-pointer rounded-neo border-2 px-3 text-xs font-bold transition-colors disabled:cursor-default disabled:opacity-45',
                    resolvedScope === s.id
                      ? 'border-line bg-brand-soft text-ink'
                      : 'border-line-soft bg-surface hover:bg-surface-muted',
                  )}
                >
                  {s.label}
                </button>
              ))}
            </div>
            <p className="mt-1 text-xs text-ink-muted">
              {t('pages.export.selectedCount', { count: targetPages.length })}
            </p>
          </div>

          <div className="space-y-2">
            <label className="flex min-h-9 cursor-pointer items-center gap-2 text-sm font-semibold">
              <input
                type="checkbox"
                checked={includeCover}
                onChange={(e) => setIncludeCover(e.target.checked)}
                className="size-4 accent-[var(--brand)]"
              />
              {t('pages.print.includeCover')}
            </label>
            <label className="flex min-h-9 cursor-pointer items-center gap-2 text-sm font-semibold">
              <input
                type="checkbox"
                checked={includeToc}
                onChange={(e) => setIncludeToc(e.target.checked)}
                className="size-4 accent-[var(--brand)]"
              />
              {t('pages.print.includeToc')}
            </label>
          </div>

          <Alert tone="info">{t('pages.export.pdfViaPrintNote')}</Alert>
        </div>
      </Dialog>

      {printingBundle &&
        createPortal(
          <section className="mynota-print-bundle hidden print:block" aria-label={t('pages.print.title')}>
            {includeCover && (
              <div className="mynota-print-cover flex min-h-[80vh] flex-col justify-between p-10">
                <div>
                  <p className="text-xs font-bold tracking-wider uppercase">{t('pages.tree.title')}</p>
                  <h1 dir="auto" className="mt-3 text-4xl font-bold">
                    {mapTitle}
                  </h1>
                </div>
                <p className="text-sm text-ink-muted">
                  {t('pages.export.selectedCount', { count: targetPages.length })}
                </p>
              </div>
            )}
            {includeToc && (
              <div className="mynota-print-toc p-8">
                <h2 className="mb-4 text-xl font-bold">{t('export.study.contents')}</h2>
                <ol className="space-y-1.5 text-sm">
                  {targetPages.map((p, idx) => (
                    <li key={p.id} dir="auto" className="flex justify-between border-b border-line-subtle pb-1">
                      <span>
                        {idx + 1}. {p.title.trim() || t('pages.untitled')}
                      </span>
                      <span className="font-mono text-xs text-ink-muted">
                        {t('pages.words', { count: p.word_count })}
                      </span>
                    </li>
                  ))}
                </ol>
              </div>
            )}
            {targetPages.map((pg) => {
              const { doc } = pageExportDoc(pg, pg.id === activePage?.id ? { content: activeContent, yDoc: activeYDoc } : undefined)
              const nb = normalizeNotebookSettings(pg.settings)
              return (
                <article
                  key={pg.id}
                  className="mynota-print-page p-8"
                  data-nb-palette={nb.palette}
                  data-nb-font={nb.fontPair}
                >
                  <h2 dir="auto" className="mb-4 border-b border-line-subtle pb-2 text-2xl font-bold">
                    {pg.title.trim() || t('pages.untitled')}
                  </h2>
                  <StaticPageContent json={doc} />
                </article>
              )
            })}
          </section>,
          document.body,
        )}
    </>
  )
}
