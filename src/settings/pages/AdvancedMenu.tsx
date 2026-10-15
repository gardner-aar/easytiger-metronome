import { NavRow, SettingsPageShell } from '../settingsParts';
import type { PageProps, SettingsPage } from './types';

// Settings > Advanced's drill-down groups, in display order. (BPM Dial, Tap
// Tempo and Animations were locked 2026-10-12 and removed; Main Layout,
// Spacing and Fonts 2026-10-06.)
const ADVANCED_GROUPS: readonly { page: SettingsPage; label: string }[] = [
  { page: 'advAudio', label: 'Audio' },
  { page: 'advAudioSession', label: 'Audio Session' },
  { page: 'advDebug', label: 'Debug' },
  { page: 'advBackup', label: 'Backup & Restore' },
];

// Settings > Advanced is just a menu of groups; each group is its own page.
export function AdvancedMenu({ headerSlot, onBack, onDone, onOpen }: PageProps & { onOpen: (page: SettingsPage) => void }) {
  return (
    <SettingsPageShell title="Advanced" advanced onBack={onBack} onDone={onDone} headerSlot={headerSlot}>
      <ul className="settings-list">
        {ADVANCED_GROUPS.map(({ page, label }) => (
          <NavRow key={page} label={label} onClick={() => onOpen(page)} />
        ))}
      </ul>
    </SettingsPageShell>
  );
}
