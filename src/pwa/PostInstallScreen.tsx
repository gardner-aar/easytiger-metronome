import type { InstallContext } from './installContext';
import './PostInstallScreen.css';

interface PostInstallScreenProps {
  context: InstallContext;
  // "Use the website anyway": gone until the next visit.
  onUseWebsite: () => void;
  // "Didn't work?": clears the mark and opens the steps.
  onShowStepsAgain: () => void;
}

// The website once "I've added it" was tapped (2026-10-25, docs/install-
// onboarding-plan.md, pain point 2 item 2): Safari can't learn whether the
// app really was added, nor can its storage see the Home Screen version's,
// so every later visit to the website opens here, pointing back to the icon.
// This is what would have kept the tester from using the Safari tab as if it
// were the app. Covers the main screen below the strip (the amber frame stays
// on top, z-index 45), under any sheet.
export function PostInstallScreen({ context, onUseWebsite, onShowStepsAgain }: PostInstallScreenProps) {
  const tab = context === 'ios-safari' ? 'this Safari tab' : 'this tab';
  return (
    <div className="post-install" role="dialog" aria-modal="true" aria-labelledby="post-install-title">
      <img className="post-install__icon" src="/apple-touch-icon.png" alt="" width={88} height={88} />
      <h2 id="post-install-title" className="post-install__title">
        EasyTiger is on your Home Screen
      </h2>
      <p className="post-install__text">
        Open it from there: look for this icon. It opens full screen and works without internet.
      </p>
      <p className="post-install__text post-install__text--quiet">You can close {tab}.</p>
      <div className="post-install__links">
        <button type="button" className="post-install__link" onClick={onUseWebsite}>
          Use the website anyway
        </button>
        <button type="button" className="post-install__link" onClick={onShowStepsAgain}>
          Not on your Home Screen? Show the steps again
        </button>
      </div>
    </div>
  );
}
