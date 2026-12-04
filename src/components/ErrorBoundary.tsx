import { Component, type ErrorInfo, type ReactNode } from 'react'
import { useStore } from '../store'
import { translate } from '../lib/i18n'

interface Props {
  children: ReactNode
}

interface State {
  error: Error | null
}

/**
 * Last line of defence: a render error shows a recovery screen instead of a
 * blank page. The diary lives on the server, so reloading is always safe.
 */
export class ErrorBoundary extends Component<Props, State> {
  override state: State = { error: null }

  static getDerivedStateFromError(error: unknown): State {
    return { error: error instanceof Error ? error : new Error(String(error)) }
  }

  override componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error('Unhandled render error', error, info.componentStack)
  }

  override render() {
    const { error } = this.state
    if (!error) return this.props.children
    const lang = useStore.getState().settings.lang
    return (
      <div className="page" role="alert">
        <section className="card form">
          <h3>{translate(lang, 'errorBoundaryTitle')}</h3>
          <p className="muted">{translate(lang, 'errorBoundaryBody')}</p>
          <pre className="muted small" dir="ltr" style={{ whiteSpace: 'pre-wrap' }}>
            {error.message}
          </pre>
          <div className="row-end">
            <button className="btn primary" onClick={() => location.reload()}>
              {translate(lang, 'reload')}
            </button>
          </div>
        </section>
      </div>
    )
  }
}
