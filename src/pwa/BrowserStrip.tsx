import { info } from '../debug/log';
import { promptInstall, useCanPromptInstall, type InstallContext } from './installContext';
import './BrowserStrip.css';

interface BrowserStripProps {
  context: InstallContext;
  // "I've added it" was tapped (or Android reported the install).
  marked: boolean;
  // Settings > Add to Home Screen.
  onOpenSteps: () => void;
  // The post-install screen again, once it's marked.
  onShowAdded: () => void;
}

// The website's permanent amber strip (2026-10-25, docs/install-onboarding-
// plan.md, pain point 2): the thick top edge of the amber frame (index.css),
// in a phone or tablet browser only. Its job is saying where you are, so
// unlike the old install banner it never goes away. One tap target, the
// whole strip: what "Add to Home Screen" means is explained first on the page
// it opens. No "install" or "app" wording -- to someone non-technical that
// sounds like the App Store; "Add to Home Screen" is the label of the item
// they'll tap in Safari's share sheet.
export function BrowserStrip({ context, marked, onOpenSteps, onShowAdded }: BrowserStripProps) {
  const canPrompt = useCanPromptInstall();

  let label: string;
  let action: string | null;
  let onClick: () => void;
  if (marked) {
    label = 'Website version';
    action = "It's on your Home Screen";
    onClick = onShowAdded;
  } else if (context === 'in-app-browser') {
    label = "Can't add from here";
    action = 'Open in Safari';
    onClick = onOpenSteps;
  } else {
    label = 'Website version';
    action = 'Add to Home Screen';
    onClick = canPrompt
      ? () => {
          void promptInstall().then((outcome) => info(`[install] prompt from strip: ${outcome}`));
        }
      : onOpenSteps;
  }

  return (
    <button type="button" className="browser-strip" onClick={onClick}>
      <span className="browser-strip__label">{label}</span>
      <span className="browser-strip__dot" aria-hidden="true">
        ·
      </span>
      <span className="browser-strip__action">
        {action}
        {!marked && (
          <span className="browser-strip__chevron" aria-hidden="true">
            ›
          </span>
        )}
      </span>
    </button>
  );
}
