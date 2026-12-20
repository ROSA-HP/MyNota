import { useState } from 'react'
import { NodeViewContent, NodeViewWrapper, type NodeViewProps } from '@tiptap/react'
import { Check, Copy } from 'lucide-react'
import { useTranslation } from 'react-i18next'

export const CODE_LANGUAGES: ReadonlyArray<{ id: string; label: string }> = [
  { id: '', label: 'Plain text' },
  { id: 'javascript', label: 'JavaScript' },
  { id: 'typescript', label: 'TypeScript' },
  { id: 'python', label: 'Python' },
  { id: 'c', label: 'C' },
  { id: 'cpp', label: 'C++' },
  { id: 'sql', label: 'SQL' },
  { id: 'json', label: 'JSON' },
  { id: 'bash', label: 'Bash' },
]

export function CodeBlockView({ node, updateAttributes, editor }: NodeViewProps) {
  const { t } = useTranslation()
  const [copied, setCopied] = useState(false)
  const language = String(node.attrs.language ?? '')
  const canEdit = editor.isEditable

  const handleCopy = () => {
    const text = node.textContent ?? ''
    void navigator.clipboard?.writeText(text).then(() => {
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    })
  }

  return (
    <NodeViewWrapper className="mynota-codeblock" dir="ltr">
      <div
        contentEditable={false}
        className="flex items-center justify-between gap-2 border-b border-line-subtle px-3 py-1.5"
      >
        <select
          aria-label={t('pages.editor.codeLanguage')}
          disabled={!canEdit}
          value={language}
          onChange={(e) => updateAttributes({ language: e.target.value || null })}
          className="cursor-pointer rounded bg-transparent py-0.5 font-mono text-xs font-semibold text-ink-muted focus:outline-none disabled:cursor-default"
        >
          {CODE_LANGUAGES.map((lang) => (
            <option key={lang.id || 'plain'} value={lang.id}>
              {lang.label}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={handleCopy}
          aria-label={t('pages.editor.copyCode')}
          className="inline-flex h-7 cursor-pointer items-center gap-1 rounded px-2 text-xs font-semibold text-ink-muted transition-colors hover:bg-paper-sunken hover:text-ink"
        >
          {copied ? <Check size={13} aria-hidden /> : <Copy size={13} aria-hidden />}
          <span>{copied ? t('pages.editor.copied') : t('pages.editor.copy')}</span>
        </button>
      </div>
      <pre>
        <NodeViewContent className="mynota-codeblock-content" />
      </pre>
    </NodeViewWrapper>
  )
}
