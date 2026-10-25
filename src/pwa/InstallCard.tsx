import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDownIcon, ChevronRightIcon, CloseIcon } from '../components/icons';
import { info } from '../debug/log';
import { isIPad, safariMajorVersion } from './installContext';
import {
  AddDialogPicture,
  HomeScreenPicture,
  MoreThenSharePicture,
  ScrollToAddPicture,
  ShareButtonPicture,
  ViewMorePicture,
} from './installPictures';
import '../settings/pages/InstallPage.css';
import './InstallCard.css';

// Which of Safari's screens to picture. iOS 26 changed two of them: on an
// iPhone the toolbar's Share moved into the ⋯ menu, and the share sheet hides
// Add to Home Screen behind View More (and the dialog gained Open as Web App).
// An iPad keeps Share in its toolbar either way. A wrong guess is one tap
// away from fixed: "Your screens look different?" flips to the other set.
type Screens = 'ios26' | 'classic';

function detectScreens(): Screens {
  const v = safariMajorVersion();
  return v !== null && v < 26 ? 'classic' : 'ios26';
}

interface StepDef {
  caption: ReactNode;
  sub?: ReactNode;
  picture: ReactNode;
}

function stepsFor(screens: Screens, ipad: boolean): StepDef[] {
  const ios26 = screens === 'ios26';
  return [
    ios26 && !ipad
      ? { caption: <>Tap <b>⋯</b>, then <b>Share</b></>, picture: <MoreThenSharePicture /> }
      : { caption: <>Tap <b>Share</b></>, sub: 'The square with an arrow.', picture: <ShareButtonPicture /> },
    // One step for both taps: View More expands Safari's sheet over the whole
    // screen, card and all, so both have to be remembered before the first.
    ios26
      ? {
          caption: (
            <>
              Tap <b>View More</b> <ChevronDownIcon className="install-card__glyph" />, then <b>Add to Home Screen</b>
            </>
          ),
          sub: 'View More is the last round button.',
          picture: <ViewMorePicture />,
        }
      : { caption: <>Scroll down, tap <b>Add to Home Screen</b></>, picture: <ScrollToAddPicture /> },
    {
      caption: <>Tap <b>Add</b></>,
      sub: ios26 ? 'Leave Open as Web App on.' : undefined,
      picture: <AddDialogPicture webAppSwitch={ios26} />,
    },
    {
      caption: <>Open the tiger on your Home Screen</>,
      sub: 'Then you can close this Safari tab.',
      picture: <HomeScreenPicture />,
    },
  ];
}

interface InstallCardProps {
  onClose: () => void;
  onMarkAdded: () => void;
  // Settings > Add to Home Screen: every platform's steps, written out.
  onMoreHelp: () => void;
}

// The install card (2026-10-25, docs/install-onboarding-plan.md step 3): iOS
// Safari's steps, one at a time, swiped or with the arrows. At the top of
// the app, under the amber strip, because Safari's ⋯ menu and share sheet
// come up from the bottom -- the share sheet's top edge sits about a quarter
// of the way down, so each page puts its words first, above the picture, to
// stay readable while it's up. No backdrop: the page under it doesn't need
// to be dimmed, and Safari's own toolbar is outside it anyway.
//
// "Did it work?": adding to the Home Screen leaves Safari, so a page that was
// hidden while this was open asks on its return. Yes marks it, like "I've
// added it", and from then on the website opens to the post-install screen
// -- the moment someone would otherwise add a second copy (iOS can't tell a
// website that a Home Screen copy exists).
export function InstallCard({ onClose, onMarkAdded, onMoreHelp }: InstallCardProps) {
  const [screens, setScreens] = useState<Screens>(detectScreens);
  const [ipad] = useState(() => isIPad());
  const [view, setView] = useState<'steps' | 'trouble' | 'check'>('steps');
  const [index, setIndex] = useState(0);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const steps = stepsFor(screens, ipad);
  const last = steps.length - 1;

  useEffect(() => {
    info(`[install] card opened (${screens}${ipad ? ', iPad' : ''})`);
    // Logged once per opening; a flip to the other set logs its own line below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let left = false;
    function onVisibility() {
      if (document.hidden) {
        left = true;
      } else if (left) {
        left = false;
        info('[install] back while the card was open: asking "Did it work?"');
        setView('check');
      }
    }
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  // A layer's own keys (an iPad keyboard): Esc closes, arrows page.
  // MainScreen keeps the shortcut dispatcher out of the way (the 'sheet' scope).
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') goTo(index + 1);
      else if (e.key === 'ArrowLeft') goTo(index - 1);
      else return;
      e.preventDefault();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  // The track is remade on coming back from Trouble? or "Did it work?":
  // put it back on the step it was on.
  useLayoutEffect(() => {
    const track = trackRef.current;
    if (view === 'steps' && track) track.scrollLeft = index * track.clientWidth;
    // Only when the view changes; after that the scroll position leads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  function onScroll() {
    const track = trackRef.current;
    if (!track || track.clientWidth === 0) return;
    const i = Math.round(track.scrollLeft / track.clientWidth);
    if (i !== index && i >= 0 && i <= last) setIndex(i);
  }

  function goTo(i: number) {
    const track = trackRef.current;
    if (!track || i < 0 || i > last) return;
    track.scrollTo({ left: i * track.clientWidth, behavior: 'smooth' });
  }

  function flipScreens() {
    const next = screens === 'ios26' ? 'classic' : 'ios26';
    info(`[install] card switched to ${next}`);
    setScreens(next);
    setIndex(0);
    setView('steps');
  }

  return (
    <div className="install-card" role="dialog" aria-label="Add to Home Screen">
      <div className="install-card__head">
        <span className="install-card__count">
          {view === 'steps' ? `Add to Home Screen · ${index + 1} of ${steps.length}` : 'Add to Home Screen'}
        </span>
        <button type="button" className="install-card__close" onClick={onClose} aria-label="Close">
          <CloseIcon />
        </button>
      </div>

      {view === 'steps' && (
        <>
          <div className="install-card__track" ref={trackRef} onScroll={onScroll}>
            {steps.map((step, i) => (
              <section key={i} className="install-card__page" aria-label={`Step ${i + 1}`}>
                <p className="install-card__caption">{step.caption}</p>
                {step.sub && <p className="install-card__sub">{step.sub}</p>}
                <div className="install-card__picture">{step.picture}</div>
                {i === last && (
                  <button type="button" className="settings-update__btn install-now" onClick={onMarkAdded}>
                    I've added it
                  </button>
                )}
              </section>
            ))}
          </div>
          <div className="install-card__nav">
            <button
              type="button"
              className="install-card__arrow install-card__arrow--back"
              onClick={() => goTo(index - 1)}
              disabled={index === 0}
              aria-label="Previous step"
            >
              <ChevronRightIcon />
            </button>
            <div className="install-card__dots" aria-hidden="true">
              {steps.map((_, i) => (
                <span key={i} className="install-card__dot" data-current={i === index || undefined} />
              ))}
            </div>
            <button
              type="button"
              className="install-card__arrow"
              onClick={() => goTo(index + 1)}
              disabled={index === last}
              aria-label="Next step"
            >
              <ChevronRightIcon />
            </button>
          </div>
          <button type="button" className="install-card__link install-card__trouble" onClick={() => setView('trouble')}>
            Trouble?
          </button>
        </>
      )}

      {view === 'trouble' && (
        <div className="install-card__body">
          <ul className="install-card__list">
            {screens === 'ios26' && !ipad && (
              <li>
                <b>No ⋯ button?</b> Tap <b>Share</b> instead: the square with an arrow.
              </li>
            )}
            <li>
              <b>Add to Home Screen not in the list?</b> Scroll down. Still not there? Tap <b>Edit Actions</b> at the
              bottom and add it.
            </li>
            <li>
              <b>Your screens look different?</b>{' '}
              <button type="button" className="install-card__link" onClick={flipScreens}>
                {screens === 'ios26' ? 'Show the steps for iOS 16-18' : 'Show the steps for iOS 26'}
              </button>
            </li>
            <li>
              <button type="button" className="install-card__link" onClick={onMoreHelp}>
                More help, and the steps for Android
              </button>
            </li>
          </ul>
          <button type="button" className="install-card__link" onClick={() => setView('steps')}>
            Back to the steps
          </button>
        </div>
      )}

      {view === 'check' && (
        <div className="install-card__body install-card__body--check">
          <p className="install-card__caption">Did it work?</p>
          <p className="install-card__sub">Is the tiger on your Home Screen now?</p>
          <button type="button" className="settings-update__btn install-now" onClick={onMarkAdded}>
            Yes, it's there
          </button>
          <button type="button" className="install-card__link" onClick={() => setView('steps')}>
            Not yet
          </button>
        </div>
      )}
    </div>
  );
}
