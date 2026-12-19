import React from 'react';
import { FORMSPREE_ENDPOINT } from './ui/modals/AppModals';

type State = {
  error: Error | null;
  componentStack: string;
  backup: 'pending' | 'saved' | 'failed';
  report: 'idle' | 'sending' | 'sent' | 'failed';
  showDetails: boolean;
};

/**
 * If the interface crashes, show a calm screen instead of a red wall of
 * code: the document is backed up first, then "Recover my work" reloads the
 * app, which offers the backup back. "Send report" sends only the error
 * details (never the document's text).
 */
export default class ErrorBoundary extends React.Component<React.PropsWithChildren<unknown>, State> {
  state: State = { error: null, componentStack: '', backup: 'pending', report: 'idle', showDetails: false };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('Scribe UI error:', error, info);
    this.setState({ componentStack: info.componentStack ?? '' });
    const backup = window.__scribeEmergencyBackup;
    if (!backup) {
      this.setState({ backup: 'failed' });
      return;
    }
    backup()
      .then(ok => this.setState({ backup: ok ? 'saved' : 'failed' }))
      .catch(() => this.setState({ backup: 'failed' }));
  }

  private recover = () => {
    try {
      location.reload();
    } catch {
      /* nothing else to do */
    }
  };

  private sendReport = async () => {
    const { error, componentStack } = this.state;
    if (!error) return;
    this.setState({ report: 'sending' });
    try {
      const info = await window.api.getAppInfo().catch(() => null);
      const res = await fetch(FORMSPREE_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          _subject: 'Scribe — Crash report',
          type: 'Crash report',
          message: `${error.name}: ${error.message}`,
          stack: (error.stack ?? '').slice(0, 4000),
          componentStack: componentStack.slice(0, 2000),
          appVersion: info?.version,
          platform: info ? `${info.platform}/${info.arch}` : undefined,
        }),
      });
      this.setState({ report: res.ok ? 'sent' : 'failed' });
    } catch {
      this.setState({ report: 'failed' });
    }
  };

  render() {
    const { error, backup, report, showDetails, componentStack } = this.state;
    if (!error) return this.props.children;

    const btn = 'px-4 py-2 rounded-lg font-medium';
    return (
      <div className="fixed inset-0 z-[100] flex items-center justify-center bg-gray-100 dark:bg-gray-900 p-6 text-gray-900 dark:text-gray-100">
        <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-gray-800 shadow-2xl p-8">
          <div className="text-4xl mb-3">🛟</div>
          <h1 className="text-2xl font-bold">Something went wrong</h1>
          <p className="mt-2 opacity-80">
            {backup === 'saved' && 'Don’t worry: your document was backed up. Click “Recover my work” to reopen Scribe with it.'}
            {backup === 'pending' && 'Backing up your document…'}
            {backup === 'failed' &&
              'Scribe hit a problem. Click “Recover my work” to reload; the last automatic backup (made within the last 30 seconds) will be offered.'}
          </p>
          <div className="flex flex-wrap gap-2 mt-6">
            <button className={`${btn} bg-blue-600 text-white hover:bg-blue-700`} onClick={this.recover} disabled={backup === 'pending'}>
              Recover my work
            </button>
            <button
              className={`${btn} bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 disabled:opacity-60`}
              onClick={this.sendReport}
              disabled={report === 'sending' || report === 'sent'}
              title="Sends the error message and app version only, never your document"
            >
              {report === 'idle' && 'Send report'}
              {report === 'sending' && 'Sending…'}
              {report === 'sent' && 'Report sent, thank you'}
              {report === 'failed' && 'Couldn’t send. Try again'}
            </button>
          </div>
          <p className="text-xs opacity-60 mt-3">The report includes the error details and app version only, never your writing.</p>
          <button className="text-xs opacity-60 hover:opacity-100 mt-4 underline" onClick={() => this.setState({ showDetails: !showDetails })}>
            {showDetails ? 'Hide' : 'Show'} technical details
          </button>
          {showDetails && (
            <pre className="mt-2 max-h-48 overflow-auto text-[11px] bg-gray-100 dark:bg-gray-900 rounded p-2 whitespace-pre-wrap">
              {String(error)}
              {'\n'}
              {error.stack}
              {componentStack}
            </pre>
          )}
        </div>
      </div>
    );
  }
}
