import { GUIDES, type Guide } from '../../pwa/guides';
import { WrittenGuide } from '../../pwa/WrittenGuide';
import { SettingsPageShell } from '../settingsParts';
import type { PageProps } from './types';

// One written guide, under Settings > Add to Home Screen (Guides) (2026-11-04):
// every guide but iOS Safari's, which opens full screen with its pictures.
export function GuidePage({
  headerSlot,
  onBack,
  onDone,
  guide,
  thisDevice,
  onMarkAdded,
}: PageProps & { guide: Exclude<Guide, 'ios-safari'>; thisDevice: boolean; onMarkAdded: () => void }) {
  const { title, detail } = GUIDES.find((g) => g.guide === guide) ?? GUIDES[0];
  return (
    <SettingsPageShell
      title={guide === 'desktop' ? 'Install on a Computer' : 'Add to Home Screen'}
      onBack={onBack}
      onDone={onDone}
      headerSlot={headerSlot}
    >
      <p className="settings-guide-which">
        {title} <span className="settings-guide__detail">· {detail}</span>
      </p>
      <WrittenGuide guide={guide} thisDevice={thisDevice} onMarkAdded={onMarkAdded} />
    </SettingsPageShell>
  );
}
