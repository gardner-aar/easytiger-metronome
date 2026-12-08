import { Component, useState } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { error } from '../debug/log';
import { buildReportDetails, buildReportMailto } from '../debug/problemReport';
import './ErrorBoundary.css';

// The crash screen, in place of a blank page. Plain elements and only the
// palette's :root tokens: nothing from the app that might be what crashed.
// The metronome has stopped by now (unmounting the main screen stops the
// scheduler), which is right: clicks with no Stop button would be worse.
function CrashScreen() {
  const [copied, setCopied] = useState<'idle' | 'copied' | 'failed'>('idle');

  async function copyDetails() {
    try {
      await navigator.clipboard.writeText(buildReportDetails());
      setCopied('copied');
    } catch {
      setCopied('failed');
    }
  }

  return (
    <div className="crash-screen" role="alert">
      <h1 className="crash-screen__title">Something went wrong</h1>
      <p className="crash-screen__text">EasyTiger stopped working. Reloading usually fixes it, and keeps your settings.</p>
      <button
        type="button"
        className="crash-screen__btn crash-screen__btn--primary"
        onClick={() => window.location.reload()}
      >
        Reload
      </button>
      {/* The href is built on the press, so the newest log lines are in it. */}
      <a
        className="crash-screen__btn"
        href="mailto:"
        onClick={(e) => {
          e.currentTarget.href = buildReportMailto('crash');
        }}
      >
        Report a Problem
      </a>
      <button type="button" className="crash-screen__link" onClick={copyDetails}>
        {copied === 'copied' ? 'Copied' : copied === 'failed' ? "Couldn't copy" : 'Copy details'}
      </button>
    </div>
  );
}

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  crashed: boolean;
}

// The top-level error boundary (2026-12-08), around <App /> in main.tsx: a
// render crash anywhere logs to Info Logs and shows CrashScreen. A class --
// React has no hook for this. Errors outside rendering (timers, listeners,
// the scheduler, promises) are globalErrors.ts's.
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { crashed: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { crashed: true };
  }

  componentDidCatch(err: unknown, info: ErrorInfo) {
    const message = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    error(`[crash] render: ${message}`, {
      stack: err instanceof Error ? err.stack?.slice(0, 1200) : undefined,
      componentStack: info.componentStack?.slice(0, 1200),
    });
  }

  render() {
    return this.state.crashed ? <CrashScreen /> : this.props.children;
  }
}
