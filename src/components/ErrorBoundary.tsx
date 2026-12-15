import { Component, type ErrorInfo, type ReactNode } from 'react';
import { buildDiagnostics } from '../lib/diagnostics';
import { toUserMessage } from '../lib/errors';
import { recentLogEvents } from '../lib/log';

type Props = { children: ReactNode; appVersion?: string };
type State = { error: Error | null; copyState: 'idle' | 'copied' | 'failed' };

/**
 * Catches a render error anywhere in the app and shows a plain crash screen
 * with a copy button. The rest of the page cannot render after such an error.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, copyState: 'idle' };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('LegalMerge stopped', error, info.componentStack);
  }

  private diagnosticsText(): string {
    const error = this.state.error;
    return buildDiagnostics({
      title: 'LegalMerge crash report',
      message: error ? toUserMessage(error) : 'Unknown error',
      stack: error?.stack,
      userAgent: typeof navigator === 'undefined' ? '' : navigator.userAgent,
      appVersion: this.props.appVersion,
      at: new Date(),
      events: recentLogEvents(),
    });
  }

  private handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(this.diagnosticsText());
      this.setState({ copyState: 'copied' });
    } catch {
      this.setState({ copyState: 'failed' });
    }
  };

  private handleReload = () => {
    window.location.reload();
  };

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    return (
      <div className="shell theme-fade">
        <main className="container" role="alert">
          <div className="card" style={{ maxWidth: 620, margin: '48px auto', padding: 24 }}>
            <p className="eyebrow">Something went wrong</p>
            <h1 style={{ margin: '8px 0 12px', fontSize: 26 }}>The app stopped working</h1>
            <p style={{ margin: '0 0 8px', color: 'var(--text-2)' }}>{toUserMessage(error)}</p>
            <p style={{ margin: '0 0 20px', color: 'var(--text-muted)' }}>
              Your saved templates and data are still in this browser. Reload the page to start
              again.
            </p>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button className="btn btn-primary" onClick={this.handleReload}>
                Reload the page
              </button>
              <button className="btn" onClick={this.handleCopy}>
                {this.state.copyState === 'copied'
                  ? 'Details copied'
                  : this.state.copyState === 'failed'
                    ? 'Copy failed'
                    : 'Copy details'}
              </button>
            </div>
            <details style={{ marginTop: 18 }}>
              <summary style={{ cursor: 'pointer', color: 'var(--text-muted)' }}>
                Show the technical details
              </summary>
              <pre
                className="code-block"
                style={{ marginTop: 10, whiteSpace: 'pre-wrap', fontSize: 11.5 }}
              >
                {this.diagnosticsText()}
              </pre>
            </details>
          </div>
        </main>
      </div>
    );
  }
}
