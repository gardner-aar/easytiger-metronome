import { useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode, SyntheticEvent } from 'react';
import { TigerLogo } from '../../brand/TigerLogo';
import { CloseIcon } from '../../components/icons';
import { useDoubleTap } from '../../mainScreen/useDoubleTap';
import './DebugOverlay.css';

const PAGE_KEY = 'easytiger.debugOverlayPage';

export interface DebugOverlayPage {
  // Short: the tabs across the top have to fit a phone.
  tab: string;
  content: ReactNode;
}

interface DebugOverlayProps {
  pages: readonly DebugOverlayPage[];
  onClose: () => void;
}

function loadPage(count: number): number {
  try {
    const i = Number(localStorage.getItem(PAGE_KEY));
    return Number.isInteger(i) && i >= 0 && i < count ? i : 0;
  } catch {
    return 0;
  }
}

function savePage(i: number) {
  try {
    localStorage.setItem(PAGE_KEY, String(i));
  } catch {
    // Only a convenience: it opens on the first page next time.
  }
}

// Touches here are the overlay's own: never the animation area's tap to
// start/stop or its swipe to change animation underneath.
const stop = (e: SyntheticEvent) => e.stopPropagation();

// The Debug Overlay (2026-10-17): developer tools over the animation area,
// one page per tool, swiped left and right (native scroll-snap, so no
// gesture code) or picked from the tabs. Opened and closed by double-tapping
// the logo (TopBar.tsx) -- temporary, and deliberately not a Sheet: it's for
// the developer, and it leaves the BPM row, the dial and Play usable while
// it's up. Opens on the page it was left on. It runs from the top of the
// top row's logo (over the top row, so its bar repeats the logo for the
// double-tap that closes it) down to the BPM row: top is pulled up to the
// logo's top edge, measured, since the top row's height comes from several
// tokens. Not the top of .main-screen: that includes the safe-area padding,
// which put the tabs under the Dynamic Island.
export function DebugOverlay({ pages, onClose }: DebugOverlayProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [index, setIndex] = useState(() => loadPage(pages.length));
  const rootRef = useRef<HTMLDivElement | null>(null);
  const onLogoPointerUp = useDoubleTap(onClose);

  useLayoutEffect(() => {
    const root = rootRef.current;
    const area = root?.parentElement;
    const screen = root?.closest('.main-screen');
    const logo = screen?.querySelector('.top-bar__logo');
    if (!root || !area || !screen || !logo) return;
    const fit = () => {
      root.style.top = `${logo.getBoundingClientRect().top - area.getBoundingClientRect().top}px`;
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(screen);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    const track = trackRef.current;
    if (track) track.scrollLeft = index * track.clientWidth;
    // Only on opening; after that the scroll position leads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function onScroll() {
    const track = trackRef.current;
    if (!track || track.clientWidth === 0) return;
    const i = Math.round(track.scrollLeft / track.clientWidth);
    if (i !== index && i >= 0 && i < pages.length) {
      setIndex(i);
      savePage(i);
    }
  }

  function goTo(i: number) {
    const track = trackRef.current;
    track?.scrollTo({ left: i * track.clientWidth, behavior: 'smooth' });
  }

  return (
    <div
      ref={rootRef}
      className="debug-overlay"
      onPointerDown={stop}
      onPointerUp={stop}
      onPointerCancel={stop}
      onClick={stop}
      role="dialog"
      aria-label="Debug overlay"
    >
      <div className="debug-overlay__bar">
        <span className="debug-overlay__logo" onPointerUp={onLogoPointerUp}>
          <TigerLogo className="debug-overlay__logo-icon" title="Double-tap to close" />
        </span>
        <div className="debug-overlay__tabs" role="tablist">
          {pages.map((page, i) => (
            <button
              key={page.tab}
              type="button"
              role="tab"
              aria-selected={i === index}
              className="debug-overlay__tab"
              onClick={() => goTo(i)}
            >
              {page.tab}
            </button>
          ))}
        </div>
        <button type="button" className="debug-overlay__close" onClick={onClose} aria-label="Close debug overlay">
          <CloseIcon className="debug-overlay__close-icon" />
        </button>
      </div>
      <div className="debug-overlay__track" ref={trackRef} onScroll={onScroll}>
        {pages.map((page, i) => (
          <div key={page.tab} className="debug-overlay__page" role="tabpanel" aria-hidden={i !== index}>
            {page.content}
          </div>
        ))}
      </div>
    </div>
  );
}
