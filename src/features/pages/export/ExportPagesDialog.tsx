import { useRef, useState } from 'react'
import { Download, FileUp } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type * as Y from 'yjs'
import { Alert, Button, Dialog, toast } from '@/components/ui'
import { cn } from '@/lib/cn'
import type { PageJsonContent, PageRow } from '@/lib/database.types'
import { usePagesStore } from '../pagesStore'
import {
  collectPagesForScope,
  exportPageAsPng,
  exportPagesJsonBackup,
  exportPagesZipMarkdown,
  exportPageSvgBundle,
  exportSinglePageMarkdown,
  extractDrawingBlocks,
  pageExportDoc,
  type PageExportFormat,
  type PageExportScope,
} from './pageExport'
import {
  importHtmlToPageDraft,
  importJsonPagesBackup,
  importMarkdownToPageDraft,
} from './pageImport'

interface ExportPagesDialogProps {
  open: boolean
  onClose: () => void
  activePage: PageRow | null
  activeContent?: PageJsonContent | null
  activeYDoc?: Y.Doc | null
  getSheetElement?: () => HTMLElement | null
  canEdit: boolean
  mapTitle: string
  onImportedPage?: (pageId: string) => void
}

export function ExportPagesDialog({
  open,
  onClose,
  activePage,
  activeContent,
  activeYDoc,
  getSheetElement,
  canEdit,
  mapTitle,
  onImportedPage,
}: ExportPagesDialogProps) {
  const { t } = useTranslation()
  const pages = usePagesStore((s) => s.pages)
  const createEntry = usePagesStore((s) => s.createEntry)
  const fileRef = useRef<HTMLInputElement>(null)

  const [scope, setScope] = useState<PageExportScope>(activePage ? 'current' : 'all')
  const [format, setFormat] = useState<PageExportFormat>('md')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const resolvedScope: PageExportScope = !activePage && scope !== 'all' ? 'all' : scope
  const targetPages = collectPagesForScope(pages, activePage, resolvedScope)

  const currentDrawingsCount = activePage
    ? activePage.kind === 'sketch'
      ? 1
      : extractDrawingBlocks(
          pageExportDoc(activePage, { content: activeContent, yDoc: activeYDoc }).doc,
          activeYDoc,
        ).length
    : 0

  const handleExport = async () => {
    if (!targetPages.length) return
    setBusy(true)
    setError(null)
    try {
      if (format === 'md' && resolvedScope === 'current' && activePage) {
        exportSinglePageMarkdown(
          activePage,
          activeContent ?? activePage.content_json,
          activeYDoc,
        )
      } else if (format === 'md' || format === 'md-zip') {
        exportPagesZipMarkdown({
          pages: targetPages,
          pagesMap: pages,
          archiveTitle: resolvedScope === 'all' ? mapTitle : activePage?.title || mapTitle,
          activePageId: activePage?.id,
          activeContent,
          activeYDoc,
        })
      } else if (format === 'png') {
        const el = getSheetElement?.() ?? null
        if (!el) throw new Error('Sheet not ready')
        await exportPageAsPng(el, activePage?.title || 'Page')
      } else if (format === 'svg') {
        if (!activePage) throw new Error('No page selected')
        const ok = exportPageSvgBundle(
          activePage,
          activeContent ?? activePage.content_json,
          activeYDoc,
        )
        if (!ok) {
          toast(t('pages.export.noSvg'), 'info')
          setBusy(false)
          return
        }
      } else if (format === 'json') {
        exportPagesJsonBackup({
          pages: targetPages,
          mapTitle,
          activePageId: activePage?.id,
          activeContent,
          activeYDoc,
        })
      }
      toast(t('export.done'), 'success')
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || !canEdit) return
    setBusy(true)
    setError(null)
    try {
      const text = await file.text()
      const lower = file.name.toLowerCase()
      if (lower.endsWith('.json')) {
        const drafts = importJsonPagesBackup(text)
        if (!drafts.length) {
          toast(t('pages.import.invalidJson'), 'danger')
          return
        }
        let firstCreatedId: string | null = null
        for (const draft of drafts.slice(0, 50)) {
          const row = await createEntry({
            kind: draft.kind === 'sketch' ? 'sketch' : 'page',
            parentId: activePage?.parent_id ?? null,
            title: draft.title,
            settings: draft.settings,
            contentJson: draft.contentJson,
            boardJson: draft.boardJson,
          })
          if (row && !firstCreatedId) firstCreatedId = row.id
        }
        if (firstCreatedId) {
          toast(t('pages.import.doneCount', { count: drafts.length }), 'success')
          onImportedPage?.(firstCreatedId)
          onClose()
        }
        return
      }

      const draft =
        lower.endsWith('.html') || lower.endsWith('.htm')
          ? importHtmlToPageDraft(text, file.name)
          : importMarkdownToPageDraft(text, file.name)

      const created = await createEntry({
        kind: 'page',
        parentId: activePage?.parent_id ?? null,
        title: draft.title,
        contentJson: draft.contentJson,
      })
      if (!created) {
        toast(t('pages.tree.actionFailed'), 'danger')
        return
      }
      if (draft.skippedImagesCount > 0) {
        toast(
          t('pages.import.doneSkippedImages', { count: draft.skippedImagesCount }),
          'info',
        )
      } else {
        toast(t('pages.import.done'), 'success')
      }
      onImportedPage?.(created.id)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const scopes: Array<{ id: PageExportScope; label: string; disabled?: boolean }> = [
    { id: 'current', label: t('pages.export.scopeCurrent'), disabled: !activePage },
    { id: 'folder', label: t('pages.export.scopeFolder'), disabled: !activePage?.parent_id },
    { id: 'all', label: t('pages.export.scopeAll') },
  ]

  const formats: Array<{ id: PageExportFormat; label: string; hint: string; show: boolean }> = [
    {
      id: 'md',
      label: t('pages.export.formats.md'),
      hint: t('pages.export.formats.mdHint'),
      show: resolvedScope === 'current',
    },
    {
      id: 'md-zip',
      label: t('pages.export.formats.mdZip'),
      hint: t('pages.export.formats.mdZipHint'),
      show: true,
    },
    {
      id: 'png',
      label: t('pages.export.formats.png'),
      hint: t('pages.export.formats.pngHint'),
      show: resolvedScope === 'current' && Boolean(getSheetElement),
    },
    {
      id: 'svg',
      label: t('pages.export.formats.svg'),
      hint: t('pages.export.formats.svgHint'),
      show: resolvedScope === 'current' && currentDrawingsCount > 0,
    },
    {
      id: 'json',
      label: t('pages.export.formats.json'),
      hint: t('pages.export.formats.jsonHint'),
      show: true,
    },
  ]

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('pages.export.title')}
      className="w-[min(94vw,36rem)]"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} className="min-h-10">
            {t('common.cancel')}
          </Button>
          <Button
            onClick={() => void handleExport()}
            loading={busy}
            disabled={!targetPages.length}
            icon={<Download size={16} aria-hidden />}
            className="min-h-10"
          >
            {t('pages.export.download')}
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
            {scopes.map((s) => (
              <button
                key={s.id}
                type="button"
                disabled={s.disabled || busy}
                onClick={() => {
                  setScope(s.id)
                  if (s.id !== 'current' && (format === 'png' || format === 'svg' || format === 'md')) {
                    setFormat('md-zip')
                  }
                }}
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

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-xs font-bold text-ink-muted uppercase">
            {t('export.format')}
          </legend>
          {formats
            .filter((f) => f.show)
            .map((f) => (
              <label
                key={f.id}
                className={cn(
                  'flex min-h-10 cursor-pointer items-start gap-2.5 rounded-neo border-2 px-3 py-2',
                  format === f.id
                    ? 'border-line bg-brand-soft/50'
                    : 'border-line-soft hover:bg-surface-muted',
                )}
              >
                <input
                  type="radio"
                  name="pages-export-format"
                  checked={format === f.id}
                  disabled={busy}
                  onChange={() => setFormat(f.id)}
                  className="mt-0.5 size-4 accent-[var(--brand)]"
                />
                <span className="flex flex-col">
                  <span className="text-sm font-bold">{f.label}</span>
                  <span className="text-xs text-ink-muted">{f.hint}</span>
                </span>
              </label>
            ))}
        </fieldset>

        {canEdit && (
          <div className="rounded-neo border-2 border-dashed border-line-soft bg-surface-muted/50 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-bold">{t('pages.import.title')}</p>
                <p className="text-xs text-ink-muted">{t('pages.import.hint')}</p>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                loading={busy}
                icon={<FileUp size={15} aria-hidden />}
                onClick={() => fileRef.current?.click()}
              >
                {t('pages.import.button')}
              </Button>
              <input
                ref={fileRef}
                type="file"
                accept=".md,.markdown,.txt,.html,.htm,.json"
                onChange={(e) => void handleFileChange(e)}
                className="hidden"
              />
            </div>
          </div>
        )}

        {error && <Alert tone="danger">{error}</Alert>}
      </div>
    </Dialog>
  )
}
