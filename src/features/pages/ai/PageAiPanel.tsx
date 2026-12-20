import { useRef, useState } from 'react'
import type { Editor } from '@tiptap/core'
import { RefreshCw, Sparkles, ShieldCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { PAGE_AI_ACTIONS, type PageAiAction, type PageAiBlock } from '@/ai/schemas/pageAi'
import { Alert, Button, Dialog, Spinner, toast } from '@/components/ui'
import { useAiKey } from '@/features/settings/aiKeyStore'
import { cn } from '@/lib/cn'
import { aiBlocksToPageNodes } from './aiBlocksToDoc'
import { hasAcceptedPageAiNotice, markAcceptedPageAiNotice, runPageAi } from './runPageAi'

interface PageAiPanelProps {
  open: boolean
  editor: Editor | null
  pageTitle: string
  pageBodyText: string
  language: string | null
  selectionRange?: { from: number; to: number } | null
  selectedText?: string
  initialAction?: PageAiAction | null
  onClose: () => void
}

function AiBlockPreview({ block }: { block: PageAiBlock }) {
  if (block.type === 'heading') {
    return (
      <div dir="auto" className="text-sm font-bold text-ink">
        {block.text}
      </div>
    )
  }
  if (block.type === 'paragraph') {
    return (
      <p dir="auto" className="text-sm leading-relaxed text-ink">
        {block.text}
      </p>
    )
  }
  if (block.type === 'bulletList') {
    return (
      <ul dir="auto" className="list-disc space-y-1 ps-5 text-sm text-ink">
        {(block.items ?? []).map((item, i) => (
          <li key={i}>{item}</li>
        ))}
      </ul>
    )
  }
  if (block.type === 'callout') {
    return (
      <div className="rounded-neo border-2 border-line bg-paper-sunken p-2.5 text-sm">
        {(block.title || block.variant) && (
          <div className="mb-1 text-[11px] font-bold text-ink-muted uppercase">
            {block.title || block.variant}
          </div>
        )}
        {block.text && <p dir="auto">{block.text}</p>}
        {block.items?.length ? (
          <ul dir="auto" className="mt-1 list-disc space-y-0.5 ps-4 text-xs">
            {block.items.map((it, idx) => (
              <li key={idx}>{it}</li>
            ))}
          </ul>
        ) : null}
      </div>
    )
  }
  if (block.type === 'table' && block.headers?.length) {
    return (
      <div className="overflow-x-auto rounded border border-line-soft">
        <table className="w-full text-start text-xs">
          <thead className="bg-paper-sunken font-bold">
            <tr>
              {block.headers.map((h, i) => (
                <th key={i} className="border-b border-line-soft px-2 py-1 text-start">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(block.rows ?? []).slice(0, 6).map((r, ri) => (
              <tr key={ri} className="border-t border-line-soft">
                {(block.headers ?? []).map((_, ci) => (
                  <td key={ci} className="px-2 py-1">
                    {r[ci] ?? ''}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )
  }
  if (block.type === 'cornell') {
    return (
      <div className="grid grid-cols-3 gap-2 rounded-neo border border-line-soft bg-paper p-2 text-xs">
        <div className="border-e border-line-soft pe-2">
          {(block.cues ?? []).map((c, i) => (
            <p key={i} dir="auto" className="font-semibold">
              {c}
            </p>
          ))}
        </div>
        <div className="col-span-2">
          {(block.notes ?? []).map((n, i) => (
            <p key={i} dir="auto">
              {n}
            </p>
          ))}
          {block.summary && (
            <p dir="auto" className="mt-1.5 border-t border-line-soft pt-1 font-semibold text-ink-muted">
              {block.summary}
            </p>
          )}
        </div>
      </div>
    )
  }
  if (block.type === 'mathBlock') {
    return (
      <div dir="ltr" className="rounded border border-line-soft bg-paper-sunken px-3 py-2 font-mono text-xs text-ink">
        $${block.latex}$$
      </div>
    )
  }
  if (block.type === 'flowChain' && block.steps?.length) {
    const steps = block.steps
    return (
      <div dir="auto" className="flex flex-wrap items-center gap-1.5 text-xs font-bold">
        {steps.map((step, i) => (
          <span key={i} className="inline-flex items-center gap-1.5">
            <span className="rounded-neo border border-line bg-surface px-2 py-1">{step}</span>
            {i < steps.length - 1 && <span aria-hidden>→</span>}
          </span>
        ))}
      </div>
    )
  }
  return null
}

export function PageAiPanel({
  open,
  editor,
  pageTitle,
  pageBodyText,
  language,
  selectionRange,
  selectedText,
  initialAction,
  onClose,
}: PageAiPanelProps) {
  const { t } = useTranslation()
  const key = useAiKey((s) => s.key)
  const abortRef = useRef<AbortController | null>(null)

  const [action, setAction] = useState<PageAiAction>(initialAction ?? 'summarise')
  const [targetLang, setTargetLang] = useState<'en' | 'ar' | 'de'>('en')
  const [needsConsent, setNeedsConsent] = useState(false)
  const [pendingConsentAction, setPendingConsentAction] = useState<PageAiAction | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [blocks, setBlocks] = useState<PageAiBlock[] | null>(null)

  const sourceText = (selectedText?.trim() || pageBodyText.trim()).slice(0, 10_000)
  const hasSelection = Boolean(selectionRange && selectionRange.to > selectionRange.from && selectedText?.trim())

  const executeAction = async (act: PageAiAction) => {
    if (!key || !sourceText) return
    if (!hasAcceptedPageAiNotice()) {
      setPendingConsentAction(act)
      setNeedsConsent(true)
      return
    }
    abortRef.current?.abort()
    const ctrl = new AbortController()
    abortRef.current = ctrl
    setAction(act)
    setBusy(true)
    setError(null)
    try {
      const out = await runPageAi({
        key,
        action: act,
        text: sourceText,
        pageTitle,
        language,
        targetLang,
        signal: ctrl.signal,
      })
      if (!ctrl.signal.aborted) {
        setBlocks(out)
      }
    } catch (e) {
      if (ctrl.signal.aborted) return
      setError(e instanceof Error ? e.message : t('common.errorGeneric'))
    } finally {
      if (!ctrl.signal.aborted) setBusy(false)
    }
  }

  const handleClose = () => {
    abortRef.current?.abort()
    setBusy(false)
    setNeedsConsent(false)
    setPendingConsentAction(null)
    onClose()
  }

  /**
   * Note AI edits apply directly via Tiptap/ProseMirror transactions so they join the editor's
   * normal Yjs UndoManager + dual-stack `PageUndoCoordinator` (Ctrl+Z undoes the AI insertion in
   * one step). This intentionally differs from map AI merges (`live/mapDoc.ts › AI`), which apply
   * batch graph mutations onto the map Y.Map directly.
   */
  const commitResult = (mode: 'insert' | 'replace') => {
    if (!editor || editor.isDestroyed || !blocks?.length) return
    const nodes = aiBlocksToPageNodes(blocks)
    if (!nodes.length) return

    if (mode === 'replace' && hasSelection && selectionRange) {
      editor
        .chain()
        .focus()
        .insertContentAt({ from: selectionRange.from, to: selectionRange.to }, nodes)
        .run()
    } else if (hasSelection && selectionRange) {
      const endPos = Math.min(selectionRange.to + 1, editor.state.doc.content.size)
      editor.chain().focus().insertContentAt(endPos, nodes).run()
    } else {
      const endPos = editor.state.doc.content.size
      editor.chain().focus().insertContentAt(endPos, nodes).run()
    }

    toast(t('pages.ai.appliedToast'), 'success')
    handleClose()
  }

  return (
    <Dialog open={open} onClose={handleClose} title={t('pages.ai.title')} className="max-w-xl">
      <div className="space-y-3">
        {needsConsent ? (
          <div className="rounded-neo border-2 border-line bg-paper p-3.5 text-sm">
            <div className="flex items-start gap-2.5">
              <ShieldCheck size={18} className="mt-0.5 shrink-0 text-brand" aria-hidden />
              <div className="space-y-2">
                <p className="font-bold text-ink">{t('pages.ai.privacyTitle')}</p>
                <p className="text-xs text-ink-muted">{t('pages.ai.privacyBody')}</p>
                <div className="flex justify-end gap-2 pt-1">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setNeedsConsent(false)
                      setPendingConsentAction(null)
                    }}
                  >
                    {t('common.cancel')}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      markAcceptedPageAiNotice()
                      setNeedsConsent(false)
                      const next = pendingConsentAction ?? action
                      setPendingConsentAction(null)
                      void executeAction(next)
                    }}
                  >
                    {t('pages.ai.privacyContinue')}
                  </Button>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap gap-1.5">
              {PAGE_AI_ACTIONS.map((act) => (
                <button
                  key={act}
                  type="button"
                  disabled={busy || !sourceText}
                  onClick={() => {
                    if (act === 'translate') {
                      setAction('translate')
                      if (blocks) setBlocks(null)
                    } else {
                      void executeAction(act)
                    }
                  }}
                  className={cn(
                    'h-8 cursor-pointer rounded-neo border px-2.5 text-xs font-bold transition-colors disabled:opacity-50',
                    action === act
                      ? 'border-line bg-selected text-selected-ink'
                      : 'border-line-soft bg-surface text-ink hover:bg-paper-sunken',
                  )}
                >
                  {t(`pages.ai.actions.${act}`)}
                </button>
              ))}
            </div>

            {action === 'translate' && (
              <div className="flex flex-wrap items-center gap-2 rounded-neo border border-line-soft bg-paper px-3 py-2">
                <span className="text-xs font-bold text-ink-muted">{t('pages.ai.targetLang')}:</span>
                {(['en', 'ar', 'de'] as const).map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => setTargetLang(code)}
                    className={cn(
                      'h-7 cursor-pointer rounded border px-2 font-mono text-xs font-bold uppercase',
                      targetLang === code
                        ? 'border-line bg-selected text-selected-ink'
                        : 'border-line-soft bg-surface text-ink',
                    )}
                  >
                    {code}
                  </button>
                ))}
                <Button
                  type="button"
                  size="sm"
                  disabled={busy || !sourceText}
                  onClick={() => void executeAction('translate')}
                  className="ms-auto"
                >
                  {t('pages.ai.run')}
                </Button>
              </div>
            )}

            {!sourceText && <Alert tone="info">{t('pages.ai.emptySource')}</Alert>}
            {error && <Alert tone="danger">{error}</Alert>}

            {busy && (
              <div className="flex items-center justify-between rounded-neo border border-line-soft bg-paper p-3 text-sm text-ink-muted">
                <span className="inline-flex items-center gap-2">
                  <Spinner size={16} />
                  <span>{t('pages.ai.working')}</span>
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    abortRef.current?.abort()
                    setBusy(false)
                  }}
                >
                  {t('common.cancel')}
                </Button>
              </div>
            )}

            {!busy && blocks && (
              <div className="space-y-3">
                <div className="max-h-72 space-y-2.5 overflow-y-auto rounded-neo border-2 border-line bg-paper p-3">
                  {blocks.map((b, i) => (
                    <AiBlockPreview key={i} block={b} />
                  ))}
                </div>
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <Button type="button" variant="ghost" size="sm" onClick={handleClose}>
                    {t('pages.ai.discard')}
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    icon={<RefreshCw size={13} aria-hidden />}
                    onClick={() => void executeAction(action)}
                  >
                    {t('pages.ai.tryAgain')}
                  </Button>
                  {hasSelection && (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => commitResult('replace')}
                    >
                      {t('pages.ai.replace')}
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    icon={<Sparkles size={13} aria-hidden />}
                    onClick={() => commitResult('insert')}
                  >
                    {t('pages.ai.insertBelow')}
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </Dialog>
  )
}
