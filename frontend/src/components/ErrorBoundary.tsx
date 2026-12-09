import { Component, type ErrorInfo, type ReactNode } from 'react'
import { api } from '../lib/api'

interface Props {
  children: ReactNode
}

interface State {
  error: Error | null
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('PROGENY interface error', error, info)
  }

  render() {
    if (!this.state.error) return this.props.children

    return (
      <main className="login-page">
        <section className="login-panel">
          <div className="login-card" role="alert">
            <p className="label">Interface error</p>
            <h1 className="text-on-surface">This screen could not be rendered.</h1>
            <p className="mt-2 text-sm text-muted">
              The rest of your data is unchanged. Reload the screen, or clear the saved session and start again.
            </p>
            <p className="mono mt-3 rounded-2xl bg-canvas p-3 text-xs text-on-error-container">
              {this.state.error.message || 'Unknown error'}
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <button className="btn-primary" onClick={() => window.location.reload()}>Reload screen</button>
              <button className="btn-outline" onClick={() => { void api.post('/api/auth/logout').finally(() => window.location.assign('/')) }}>
                Sign out &amp; reload
              </button>
            </div>
          </div>
        </section>
      </main>
    )
  }
}
