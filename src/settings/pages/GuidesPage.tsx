import { useState } from 'react';
import { ChevronRightIcon } from '../../components/icons';
import { GUIDES, guideFor, type Guide } from '../../pwa/guides';
import { getInstallContext } from '../../pwa/installContext';
import { SettingsPageShell } from '../settingsParts';
import type { PageProps } from './types';

function GuideRow({ guide, onOpen }: { guide: (typeof GUIDES)[number]; onOpen: (guide: Guide) => void }) {
  return (
    <li>
      <button type="button" className="settings-row settings-guide" onClick={() => onOpen(guide.guide)}>
        <span className="settings-guide__text">
          <span>{guide.title}</span>
          <span className="settings-guide__detail">{guide.detail}</span>
        </span>
        <ChevronRightIcon className="settings-row__chevron" />
      </button>
    </li>
  );
}

// Settings > Add to Home Screen (Guides) (2026-11-04): every device's guide,
// in every version, the same list everywhere -- a teacher may look one up to
// help a student whose phone differs from theirs. This device's guide comes
// first, under its own heading and outlined in the accent. iOS Safari's guide
// opens full screen over the sheet (InstallGuide.tsx), which stays here, so
// closing it comes back to this list; the others are a page below this one
// (GuidePage.tsx).
export function GuidesPage({
  headerSlot,
  onBack,
  onDone,
  onOpenGuide,
}: PageProps & { onOpenGuide: (guide: Guide, thisDevice: boolean) => void }) {
  const [context] = useState(getInstallContext);
  const mine = guideFor(context);
  const mineRow = GUIDES.find((g) => g.guide === mine);
  const others = GUIDES.filter((g) => g.guide !== mine);

  return (
    <SettingsPageShell title="Add to Home Screen" onBack={onBack} onDone={onDone} headerSlot={headerSlot}>
      {context === 'installed' ? (
        // Boxed, with the Home Screen icon they opened it from, so it's
        // noticed before someone follows a guide for nothing (2026-11-04).
        <div className="settings-notice">
          <img className="settings-notice__icon" src="/apple-touch-icon.png" alt="" width={44} height={44} />
          <p className="settings-notice__text">
            <b>You're using the Home Screen version already.</b> These guides help someone else set it up.
          </p>
        </div>
      ) : (
        <p className="settings-hint">
          You can add EasyTiger to your Home Screen with its own icon. Optional.
        </p>
      )}
      {mineRow && (
        <>
          <h3 className="settings-section-title">This device</h3>
          <ul className="settings-list settings-list--mine">
            <GuideRow guide={mineRow} onOpen={(g) => onOpenGuide(g, context !== 'installed')} />
          </ul>
        </>
      )}
      <h3 className="settings-section-title">{mineRow ? 'Other devices' : 'Guides'}</h3>
      <ul className="settings-list">
        {others.map((g) => (
          <GuideRow key={g.guide} guide={g} onOpen={(guide) => onOpenGuide(guide, false)} />
        ))}
      </ul>
    </SettingsPageShell>
  );
}
