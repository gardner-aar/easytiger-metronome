import { useEffect, useRef, useState } from 'react';
import { TigerLogo } from '../brand/TigerLogo';
import { info } from '../debug/log';
import type { InstallContext } from './installContext';
import './BrowserWelcome.css';

// How long the card takes to shrink into the "Website version" label.
const SHRINK_MS = 420;

interface BrowserWelcomeProps {
  context: InstallContext;
  // What opened it: the first visit, or a tap on the label.
  reason: 'first-visit' | 'label';
  // "Use the Website" (or a tap outside the card), once the card has shrunk
  // into the label.
  onUseWebsite: () => void;
  onShowSteps: () => void;
}

// The website's welcome (2026-10-27): replaced the amber frame and strip,
// which said "you're in the wrong place" when the website is a full metronome
// that's fine to keep using. Says so, says what adding it to the Home Screen
// gets you, and offers the steps. "Use the Website" shrinks the card into the
// "Website version" label under the tiger (TopBar.tsx), which reopens it --
// the shrink is what teaches where it went. Shown by itself once, on the
// first visit (browserWelcomeShown); see MainScreen.tsx. No "install" or
// "app" wording on phones (src/pwa/CLAUDE.md).
export function BrowserWelcome({ context, reason, onUseWebsite, onShowSteps }: BrowserWelcomeProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [leaving, setLeaving] = useState(false);
  const timerRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    info(`[install] website welcome shown (${reason})`);
    return () => window.clearTimeout(timerRef.current);
  }, [reason]);

  function chooseWebsite() {
    if (leaving) return;
    info('[install] website welcome: use the website');
    const card = cardRef.current;
    const label = document.querySelector('.website-label');
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!card || !label || reduceMotion) {
      onUseWebsite();
      return;
    }
    // The card's center onto the label's, scaled down to about its width.
    const from = card.getBoundingClientRect();
    const to = label.getBoundingClientRect();
    const dx = to.left + to.width / 2 - (from.left + from.width / 2);
    const dy = to.top + to.height / 2 - (from.top + from.height / 2);
    const scale = Math.max(to.width / from.width, 0.05);
    card.style.transform = `translate(${dx}px, ${dy}px) scale(${scale})`;
    setLeaving(true);
    // A timer, not transitionend: a transition that never runs (a hidden
    // tab) mustn't leave the card up.
    timerRef.current = window.setTimeout(onUseWebsite, SHRINK_MS);
  }

  function showSteps() {
    info('[install] website welcome: see the steps');
    onShowSteps();
  }

  const browserBar = context === 'ios-safari' ? "Safari's address bar" : "the browser's address bar";

  return (
    <div className="browser-welcome__backdrop" data-leaving={leaving || undefined} onClick={chooseWebsite}>
      <div
        ref={cardRef}
        className="browser-welcome"
        role="dialog"
        aria-modal="true"
        aria-labelledby="browser-welcome-title"
        onClick={(e) => e.stopPropagation()}
      >
        {/* A line of what EasyTiger is goes here later (TBD). */}
        <TigerLogo className="browser-welcome__logo" />
        <h2 id="browser-welcome-title" className="browser-welcome__title">
          Welcome to EasyTiger
        </h2>
        <p className="browser-welcome__text">
          This website is the full metronome. Use it as much as you like. There's nothing to download or sign up for.
        </p>
        <div className="browser-welcome__home">
          <p className="browser-welcome__home-title">When you're ready: add it to your Home Screen</p>
          <p className="browser-welcome__text">
            Like a special bookmark. It gets its own tiger icon, opens without {browserBar}, and turns sideways.
          </p>
          <p className="browser-welcome__text browser-welcome__text--small">
            Settings start fresh there and stay separate from this website.
          </p>
        </div>
        <div className="browser-welcome__buttons">
          <button type="button" className="browser-welcome__primary" onClick={chooseWebsite}>
            Use the Website
          </button>
          <button type="button" className="browser-welcome__secondary" onClick={showSteps}>
            See Home Screen Steps
          </button>
        </div>
      </div>
    </div>
  );
}
