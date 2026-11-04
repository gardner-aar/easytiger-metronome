import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { CloseIcon, MoreIcon, ShareIcon } from '../components/icons';
import { info } from '../debug/log';
import {
  getInstallContext,
  isIPad,
  promptInstall,
  safariMajorVersion,
  useCanPromptInstall,
  useInstalledThisSession,
  type InstallContext,
} from './installContext';
import { MarkAdded } from './MarkAdded';
import {
  AddDialogPicture,
  HomeScreenPicture,
  MoreThenSharePicture,
  ScrollToAddPicture,
  ShareButtonPicture,
} from './installPictures';
import { AndroidSteps, DesktopSteps, InAppBrowserSteps, IosOtherBrowserSteps } from './writtenSteps';
import './InstallSteps.css';
import './InstallGuide.css';

// Which of Safari's screens to picture. iOS 26 on an iPhone moved Share into
// the ⋯ menu, regrouped the share sheet's list (icons on the left) and added
// Open as Web App to the dialog; an iPad keeps Share in its toolbar. A wrong
// guess is one tap away from fixed: "Your screens look different?".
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
      ? { caption: <>Tap <b>⋯</b>, then <b>Share</b></>, sub: 'Share is at the top of the menu.', picture: <MoreThenSharePicture /> }
      : { caption: <>Tap <b>Share</b></>, sub: 'The square with an arrow.', picture: <ShareButtonPicture /> },
    // Scrolling the share sheet gets to Add to Home Screen without View More
    // (found on an iPhone, iOS 26.2), so there's no extra button to show.
    {
      caption: <>Scroll down, tap <b>Add to Home Screen</b></>,
      sub: "It's near the bottom of Safari's list.",
      picture: <ScrollToAddPicture iconsLeft={ios26} />,
    },
    {
      caption: <>Tap <b>Add</b></>,
      sub: ios26 ? 'Leave Open as Web App on.' : 'At the top right.',
      picture: <AddDialogPicture webAppSwitch={ios26} />,
    },
    {
      caption: <>Open the tiger on your Home Screen</>,
      sub: 'Then you can close this Safari tab.',
      picture: <HomeScreenPicture />,
    },
  ];
}

// The pinned one-line summary: the taps in order, small enough to stay in
// the strip of our page that shows above Safari's menus.
function Summary({ moreMenu }: { moreMenu: boolean }) {
  const parts: ReactNode[] = [
    ...(moreMenu
      ? [
          <span key="more" className="install-guide__chip install-guide__chip--icon" aria-label="⋯">
            <MoreIcon />
          </span>,
        ]
      : []),
    <span key="share" className="install-guide__chip">
      <ShareIcon className="install-guide__chip-icon" />
      Share
    </span>,
    <span key="scroll" className="install-guide__chip install-guide__chip--plain">
      scroll
    </span>,
    <span key="add-home" className="install-guide__chip">
      Add to Home Screen
    </span>,
    <span key="add" className="install-guide__chip">
      Add
    </span>,
  ];
  return (
    <p className="install-guide__summary">
      {parts.map((part, i) => (
        <Fragment key={i}>
          {i > 0 && (
            <span className="install-guide__then" aria-hidden="true">
              ›
            </span>
          )}
          {part}
        </Fragment>
      ))}
    </p>
  );
}

const HERE_TITLE: Record<Exclude<InstallContext, 'installed' | 'ios-safari'>, string> = {
  'ios-other-browser': 'On this iPhone or iPad',
  'in-app-browser': 'First, open it in your browser',
  android: 'On this Android phone',
  desktop: 'On a computer',
  other: 'On this device',
};

interface InstallGuideProps {
  onClose: () => void;
  onMarkAdded: () => void;
}

// The install guide (2026-10-25, docs/install-onboarding-plan.md step 3),
// opened from Settings > Add to Home Screen (and the post-install screen's
// "Show the steps again"). Since 2026-11-04 it's the only place with the
// steps: Settings' own written page was removed, so the other platforms'
// written steps (writtenSteps.tsx) and "Good to know" live here too.
//
// iOS Safari: its steps on one screen that scrolls, with pictures. Not one
// step per swipe page: a swipe (any touch on the page) closes Safari's ⋯
// menu, so paging between steps while following them didn't work on an
// iPhone. Instead the person scrolls whichever step they're on to the top --
// steps snap there gently -- and a one-line summary of every tap stays pinned
// at the top. Safari's ⋯ menu and share sheet come up from the bottom; only
// about the top 115px of our page shows above the share sheet, which is what
// the pinned header is sized for. Everywhere else: this device's written
// steps, then the iPhone pictures and Android's steps, for helping a student
// with a different phone.
//
// "Did it work?": adding to the Home Screen leaves the browser, so a page that
// was hidden while this was open asks on its return (where adding is done by
// hand: iOS, and Android without Chrome's dialog). Yes marks it, and from
// then on the website opens to the post-install screen -- the moment someone
// would otherwise add a second copy (iOS can't tell a website that a Home
// Screen copy exists).
export function InstallGuide({ onClose, onMarkAdded }: InstallGuideProps) {
  const [context] = useState(getInstallContext);
  const canPrompt = useCanPromptInstall();
  const installedNow = useInstalledThisSession();
  const [screens, setScreens] = useState<Screens>(detectScreens);
  const [ipad] = useState(() => isIPad());
  const [checking, setChecking] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const steps = stepsFor(screens, ipad);
  const moreMenu = screens === 'ios26' && !ipad;
  const safari = context === 'ios-safari';
  const here = context === 'installed' || safari ? null : context;
  // The iPhone pictures: this device's steps in Safari, the "other phone"
  // ones on Android or a computer. Not in another iOS browser, whose own
  // steps differ.
  const pictures = context !== 'ios-other-browser';
  // Where adding to the Home Screen happens by hand (with Chrome's own dialog,
  // Android reports the install itself: appinstalled).
  const markable = safari || context === 'ios-other-browser' || (context === 'android' && !canPrompt);

  useEffect(() => {
    info(`[install] guide opened (${context}, ${screens}${ipad ? ', iPad' : ''})`);
    // Once per opening; a switch to the other set logs its own line.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!markable) return;
    let left = false;
    function onVisibility() {
      if (document.hidden) {
        left = true;
      } else if (left) {
        left = false;
        info('[install] back while the guide was open: asking "Did it work?"');
        setChecking(true);
      }
    }
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [markable]);

  // A layer's own key (an iPad keyboard): Esc closes. MainScreen keeps the
  // shortcut dispatcher out of the way (the 'sheet' scope).
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Escape' || e.metaKey || e.ctrlKey || e.altKey) return;
      e.preventDefault();
      onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  // Back from "Did it work?" (Not yet): where the person had scrolled to.
  const savedScroll = useRef(0);
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (checking) {
      savedScroll.current = el.scrollTop;
      el.scrollTop = 0;
    } else {
      el.scrollTop = savedScroll.current;
    }
  }, [checking]);

  function switchScreens() {
    const next = screens === 'ios26' ? 'classic' : 'ios26';
    info(`[install] guide switched to ${next}`);
    setScreens(next);
    scrollRef.current?.scrollTo({ top: 0 });
  }

  async function handleInstall() {
    const outcome = await promptInstall();
    info(`[install] prompt from the guide: ${outcome}`);
  }

  const pictureSteps = (
    <ol className="install-guide__steps">
      {steps.map((step, i) => (
        <li key={i} className="install-guide__step">
          <span className="install-guide__num" aria-hidden="true">
            {i + 1}
          </span>
          <div className="install-guide__body">
            <p className="install-guide__step-of">
              Step {i + 1} of {steps.length}
            </p>
            <p className="install-guide__caption">{step.caption}</p>
            {step.sub && <p className="install-guide__sub">{step.sub}</p>}
            <div className="install-guide__picture">{step.picture}</div>
          </div>
        </li>
      ))}
    </ol>
  );

  return (
    <div className="install-guide" role="dialog" aria-label="Add to Home Screen">
      <div className="install-guide__scroll" ref={scrollRef}>
        <div className="install-guide__pinned">
          <div className="install-guide__head">
            <h2 className="install-guide__title">Add to Home Screen</h2>
            <button type="button" className="install-guide__close" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
          {safari && !checking && <Summary moreMenu={moreMenu} />}
        </div>

        {checking ? (
          <div className="install-guide__check">
            <p className="install-guide__check-title">Did it work?</p>
            <p className="install-guide__sub">Is the tiger on your Home Screen now?</p>
            <button type="button" className="settings-update__btn install-now" onClick={onMarkAdded}>
              Yes, it's there
            </button>
            <button type="button" className="install-guide__link" onClick={() => setChecking(false)}>
              Not yet
            </button>
          </div>
        ) : (
          <>
            {/* A snap target too, so opening at the top never settles on step 1
                and skips this. */}
            <div className="install-guide__intro">
              <p className="install-guide__lead">
                {context === 'desktop'
                  ? 'EasyTiger is made for a phone or tablet: added to its Home Screen, it gets its own icon and works without internet.'
                  : 'Gives EasyTiger its own icon, like an app. No App Store, nothing to buy. Works without internet.'}
              </p>
            </div>

            {installedNow && <p className="install-done">Installed -- open it from your Home Screen or app list.</p>}
            {canPrompt && (
              <button type="button" className="settings-update__btn install-now install-guide__install" onClick={handleInstall}>
                {context === 'desktop' ? 'Install on This Computer' : 'Install'}
              </button>
            )}

            {safari && pictureSteps}
            {here && (
              <section className="install-guide__section">
                <h3 className="install-guide__section-title">{HERE_TITLE[here]}</h3>
                {here === 'ios-other-browser' && (
                  <>
                    <IosOtherBrowserSteps />
                    <p className="install-guide__sub">Safari works best on an iPhone or iPad.</p>
                  </>
                )}
                {here === 'android' && !canPrompt && <AndroidSteps />}
                {here === 'android' && canPrompt && (
                  <p className="install-guide__sub">Tap Install above, or use the browser's menu: Install app.</p>
                )}
                {here === 'in-app-browser' && <InAppBrowserSteps />}
                {here === 'desktop' && <DesktopSteps />}
                {here === 'other' && (
                  <p className="install-guide__sub">Look for Install or Add to Home Screen in your browser's menu.</p>
                )}
              </section>
            )}

            {markable && <MarkAdded onMarkAdded={onMarkAdded} />}

            {/* Other phones' steps, for helping a student. */}
            {here && pictures && (
              <section className="install-guide__section">
                <h3 className="install-guide__section-title">iPhone or iPad (Safari)</h3>
                {pictureSteps}
              </section>
            )}
            {here && here !== 'android' && (
              <section className="install-guide__section">
                <h3 className="install-guide__section-title">Android</h3>
                <AndroidSteps />
              </section>
            )}

            <section className="install-guide__trouble">
              {pictures && (
                <>
                  <h3 className="install-guide__trouble-title">Trouble?</h3>
                  <ul className="install-guide__list">
                    {moreMenu && (
                      <li>
                        <b>No ⋯ button?</b> Tap <b>Share</b> instead: the square with an arrow.
                      </li>
                    )}
                    <li>
                      <b>Add to Home Screen not in the list?</b> Tap <b>View More</b> (the last round button) or{' '}
                      <b>Edit Actions</b> at the bottom of the list, and add it there.
                    </li>
                    <li>
                      <b>Your screens look different?</b>{' '}
                      <button type="button" className="install-guide__link" onClick={switchScreens}>
                        {screens === 'ios26' ? 'Show the steps for iOS 16-18' : 'Show the steps for iOS 26'}
                      </button>
                    </li>
                  </ul>
                </>
              )}
              <h3 className="install-guide__trouble-title install-guide__good-to-know">Good to know</h3>
              <ul className="install-guide__list">
                <li>
                  <b>Open it once with the internet on</b> after adding it, so it can save itself for offline use.
                </li>
                <li>
                  <b>Your settings start fresh</b> on the Home Screen: it keeps its own, separate from the website's.
                </li>
                <li>
                  <b>No sound on an older iPhone (iOS 16)?</b> Check that it isn't on silent (the Ring/Silent switch).
                  Newer iPhones play it either way.
                </li>
                <li>
                  <b>Updates</b> show up as a &ldquo;new version&rdquo; banner. It never changes in the middle of a
                  lesson.
                </li>
                <li>
                  <b>To remove it</b>, press and hold its icon, like any app.
                </li>
              </ul>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
