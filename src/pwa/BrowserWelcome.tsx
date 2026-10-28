import { useEffect } from 'react';
import { TigerLogo } from '../brand/TigerLogo';
import { info } from '../debug/log';
import type { InstallContext } from './installContext';
import './BrowserWelcome.css';

interface BrowserWelcomeProps {
  context: InstallContext;
  // "Use the Website", or a tap outside the card.
  onUseWebsite: () => void;
  onShowSteps: () => void;
}

// The website's welcome (2026-10-27): replaced the amber frame and strip,
// which said "you're in the wrong place" when the website is a full metronome
// that's fine to keep using. Says so, says what adding it to the Home Screen
// gets you, and offers the steps. Shown by itself once, on the first visit
// (browserWelcomeShown), and from a tap on the tiger (TopBar.tsx); see
// MainScreen.tsx. Settings > Add to Home Screen has the rest. (A "Website version" label under the tiger reopened it, and
// "Use the Website" shrank the card into it, for a day: it didn't look right
// on a phone.) No "install" or "app" wording on phones (src/pwa/CLAUDE.md).
export function BrowserWelcome({ context, onUseWebsite, onShowSteps }: BrowserWelcomeProps) {
  useEffect(() => {
    info('[install] website welcome shown');
  }, []);

  function chooseWebsite() {
    info('[install] website welcome: use the website');
    onUseWebsite();
  }

  function showSteps() {
    info('[install] website welcome: see the steps');
    onShowSteps();
  }

  const browserBar = context === 'ios-safari' ? "Safari's address bar" : "the browser's address bar";

  return (
    <div className="browser-welcome__backdrop" onClick={chooseWebsite}>
      <div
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
