import { useState } from 'react';

// Crash tests (2026-12-08): one button per kind of failure, to see on a real
// device what a tester would -- the crash screen (ErrorBoundary.tsx) for a
// render crash, Info Logs lines for the rest (globalErrors.ts).

function Bomb(): never {
  throw new Error('Test render crash (Debug Overlay)');
}

// An error every frame for ~2s, like a broken animation loop: Info Logs
// should get 3 lines, then one "repeated N more times" line ~30s later.
function throwEveryFrame() {
  const end = performance.now() + 2000;
  const tick = () => {
    if (performance.now() < end) requestAnimationFrame(tick);
    throw new Error('Test repeating error (Debug Overlay)');
  };
  requestAnimationFrame(tick);
}

export function CrashPage() {
  const [renderCrash, setRenderCrash] = useState(false);

  return (
    <>
      {renderCrash && <Bomb />}
      <div className="debug-overlay__actions">
        <button type="button" className="debug-overlay__btn" onClick={() => setRenderCrash(true)}>
          Render crash
        </button>
        <button
          type="button"
          className="debug-overlay__btn"
          onClick={() =>
            setTimeout(() => {
              throw new Error('Test thrown error (Debug Overlay)');
            })
          }
        >
          Thrown error
        </button>
        <button
          type="button"
          className="debug-overlay__btn"
          onClick={() => void Promise.reject(new Error('Test rejected promise (Debug Overlay)'))}
        >
          Rejected promise
        </button>
        <button type="button" className="debug-overlay__btn" onClick={throwEveryFrame}>
          Repeating error
        </button>
      </div>
      <p className="settings-hint">
        Render crash shows the crash screen (the metronome stops; Reload comes back). The others only add lines to
        Logs; Repeating error logs 3, then a &ldquo;repeated&rdquo; count about 30s later.
      </p>
    </>
  );
}
