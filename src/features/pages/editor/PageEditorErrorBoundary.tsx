import { Component, type ReactNode } from 'react'
import { AlertTriangle, RotateCcw } from 'lucide-react'
import i18n from '@/lib/i18n'
import { reportError } from '@/lib/errors/report'
import { Button } from '@/components/ui'

interface Props {
  pageId: string
  canRestoreSnapshot?: boolean
  onRestoreFromSnapshot?: () => void
  children: ReactNode
}

interface State {
  hasError: boolean
}

/**
 * Isolates rendering crashes inside the Tiptap/notebook sheet so sidebar & header remain usable.
 * Reports a scrubbed, content-free error via `reportError('render', ...)`.
 */
export class PageEditorErrorBoundary extends Component<Props, State> {
  override state: State = { hasError: false }

  static getDerivedStateFromError(): State {
    return { hasError: true }
  }

  override componentDidCatch(error: Error): void {
    // Pass only error name + scrubbed message — never any page text/content.
    const safeErr = new Error(error.name ? `${error.name}: PageEditor render error` : 'PageEditor render error')
    safeErr.stack = error.stack
    reportError('render', safeErr)
  }

  override componentDidUpdate(prevProps: Props): void {
    if (prevProps.pageId !== this.props.pageId && this.state.hasError) {
      this.setState({ hasError: false })
    }
  }

  override render() {
    if (!this.state.hasError) return this.props.children
    return (
      <div
        role="alert"
        className="my-6 rounded-neo-lg border-2 border-danger bg-danger-soft p-6 text-ink"
      >
        <div className="flex items-start gap-3">
          <AlertTriangle size={20} className="mt-0.5 shrink-0 text-danger" aria-hidden />
          <div className="min-w-0 flex-1">
            <h3 className="text-base font-bold">{i18n.t('pages.crash.title')}</h3>
            <p className="mt-1 text-sm text-ink-muted">{i18n.t('pages.crash.body')}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="secondary"
                icon={<RotateCcw size={14} aria-hidden />}
                onClick={() => this.setState({ hasError: false })}
              >
                {i18n.t('pages.crash.retry')}
              </Button>
              {this.props.canRestoreSnapshot && this.props.onRestoreFromSnapshot && (
                <Button
                  size="sm"
                  onClick={() => {
                    this.props.onRestoreFromSnapshot?.()
                    this.setState({ hasError: false })
                  }}
                >
                  {i18n.t('pages.crash.restoreSaved')}
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>
    )
  }
}
