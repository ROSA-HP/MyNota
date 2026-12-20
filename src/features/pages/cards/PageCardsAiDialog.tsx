import { useRef, useState } from 'react'
import { Sparkles } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toProviderSchema } from '@/ai/jsonSchema'
import {
  pageCardsPrompt,
  pageCardsResponseSchema,
  type PageCardSuggestion,
} from '@/ai/prompts/pageCards.v1'
import { SYSTEM_PROMPT } from '@/ai/prompts/shared'
import { createAdapter } from '@/ai/providers'
import { generateStructured } from '@/ai/structured'
import { Alert, Button, Dialog, Spinner, toast } from '@/components/ui'
import { useAiKey } from '@/features/settings/aiKeyStore'

interface PageCardsAiDialogProps {
  open: boolean
  title: string
  bodyText: string
  lang?: string
  onClose: () => void
  onInsertCards: (cards: PageCardSuggestion[]) => void
}

export function PageCardsAiDialog({
  open,
  title,
  bodyText,
  lang,
  onClose,
  onInsertCards,
}: PageCardsAiDialogProps) {
  const { t } = useTranslation()
  const key = useAiKey((s) => s.key)
  const abortRef = useRef<AbortController | null>(null)

  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [items, setItems] = useState<PageCardSuggestion[]>([])
  const [checked, setChecked] = useState<Set<number>>(new Set())

  const handleClose = () => {
    abortRef.current?.abort()
    setBusy(false)
    setError(null)
    onClose()
  }

  const handleGenerate = async () => {
    if (!key || !bodyText.trim()) return
    const ctrl = new AbortController()
    abortRef.current = ctrl
    setBusy(true)
    setError(null)
    try {
      const adapter = createAdapter(key)
      const result = await generateStructured({
        adapter,
        system: SYSTEM_PROMPT,
        prompt: pageCardsPrompt({
          title,
          bodyText,
          language: lang ?? null,
        }),
        schema: pageCardsResponseSchema,
        jsonSchema: toProviderSchema(pageCardsResponseSchema),
        signal: ctrl.signal,
      })
      const next = result.data.cards
      setItems(next)
      setChecked(new Set(next.map((_, i) => i)))
    } catch (e) {
      if (ctrl.signal.aborted) return
      setError(e instanceof Error ? e.message : t('common.errorGeneric'))
    } finally {
      setBusy(false)
    }
  }

  const toggleIdx = (i: number) => {
    setChecked((prev) => {
      const next = new Set(prev)
      if (next.has(i)) next.delete(i)
      else next.add(i)
      return next
    })
  }

  const handleInsert = () => {
    const accepted = items.filter((_, i) => checked.has(i))
    if (!accepted.length) return
    onInsertCards(accepted)
    toast(t('pages.cards.aiInserted', { count: accepted.length }), 'success')
    setItems([])
    setChecked(new Set())
    onClose()
  }

  return (
    <Dialog
      open={open}
      onClose={handleClose}
      title={t('pages.cards.aiTitle')}
      className="max-w-lg"
      footer={
        <>
          <Button variant="ghost" size="sm" onClick={handleClose}>
            {t('common.cancel')}
          </Button>
          {items.length === 0 ? (
            <Button
              size="sm"
              loading={busy}
              disabled={!key || !bodyText.trim()}
              icon={<Sparkles size={15} aria-hidden />}
              onClick={() => void handleGenerate()}
            >
              {t('pages.cards.aiGenerate')}
            </Button>
          ) : (
            <Button
              size="sm"
              disabled={checked.size === 0}
              onClick={handleInsert}
            >
              {t('pages.cards.aiInsert', { count: checked.size })}
            </Button>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="text-sm text-ink-muted">{t('pages.cards.aiBody')}</p>
        {error && <Alert tone="danger">{error}</Alert>}
        {busy && (
          <div className="flex items-center gap-2 py-4 text-sm text-ink-muted">
            <Spinner size={16} />
            <span>{t('pages.cards.aiWorking')}</span>
          </div>
        )}
        {!busy && items.length > 0 && (
          <ul className="max-h-72 space-y-2 overflow-y-auto pe-1">
            {items.map((item, i) => (
              <li
                key={i}
                className="flex items-start gap-2.5 rounded-neo border-2 border-line-soft bg-paper p-2.5 text-sm"
              >
                <input
                  type="checkbox"
                  checked={checked.has(i)}
                  onChange={() => toggleIdx(i)}
                  className="mt-1 size-4 shrink-0 cursor-pointer accent-[var(--brand)]"
                />
                <div className="min-w-0 flex-1">
                  <div dir="auto" className="font-semibold text-ink">
                    {item.front}
                  </div>
                  {item.kind === 'basic' && item.back && (
                    <div dir="auto" className="mt-0.5 text-xs text-ink-muted">
                      {item.back}
                    </div>
                  )}
                  <span className="mt-1 inline-block text-[10px] font-bold text-ink-faint uppercase">
                    {item.kind === 'cloze' ? t('deck.types.cloze') : t('deck.types.basic')}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Dialog>
  )
}
