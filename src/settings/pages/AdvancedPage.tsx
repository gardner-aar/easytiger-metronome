import {
  CLICK_ROLE_GAIN_MAX_DB,
  CLICK_ROLE_GAIN_MIN_DB,
  type ClickKitKey,
  type ClickRole,
  type ClickRoleGainsDb,
} from '../../audio/clickKits';
import { useClickPreview } from '../../audio/useClickPreview';
import { DarkenSlider } from '../DarkenSlider';
import type { Vividness } from '../explorerPalettes';
import { LookSlider, LookToggle, NavRow, SettingsPageShell } from '../settingsParts';
import type { PageProps, SettingsPage } from './types';

const CLICK_ROLE_GAIN_RANGE = { min: CLICK_ROLE_GAIN_MIN_DB, max: CLICK_ROLE_GAIN_MAX_DB, step: 0.5 };

// The Click Level rows, in playing order.
const CLICK_ROLE_ROWS: readonly { role: ClickRole; label: string }[] = [
  { role: 'accent', label: 'Accent (count 1)' },
  { role: 'beat', label: 'Beat' },
  { role: 'sub', label: 'Subdivision' },
];

function formatGainDb(db: number): string {
  return `${db > 0 ? '+' : ''}${db.toFixed(1)} dB`;
}

interface AdvancedPageProps extends PageProps {
  onOpen: (page: SettingsPage) => void;
  // Whether the sheet is open: closing it stops a running preview.
  isOpen: boolean;
  // Per-role level offsets for the sample Click Sounds (clickKits.ts) -- also
  // applied to the Click Sound preview (the Sound sheet's, and Darken's here).
  clickRoleGainsDb: ClickRoleGainsDb;
  onClickRoleGainDbChange: (role: ClickRole, db: number) => void;
  // Darken (-3 darkest .. 0 off, outputBus.ts). Releasing the slider plays the
  // current Click Sound's preview, only while stopped (while playing the
  // change is audible live).
  darken: number;
  onDarkenChange: (darken: number) => void;
  isPlaying: boolean;
  volume: number;
  clickKit: ClickKitKey;
  // Rich Colors: Soft or Rich, for both areas' Colors.
  colorVividness: Vividness;
  onColorVividnessChange: (vividness: Vividness) => void;
}

// Settings > Advanced: one page (2026-10-17; a menu of Audio, Audio Session,
// Debug and Backup & Restore pages before). The debug tools moved to the Debug
// Overlay (src/debug/overlay/); only Restore Defaults still opens a page, as
// an extra step before resetting.
export function AdvancedPage({
  headerSlot,
  onBack,
  onDone,
  onOpen,
  isOpen,
  clickRoleGainsDb,
  onClickRoleGainDbChange,
  darken,
  onDarkenChange,
  isPlaying,
  volume,
  clickKit,
  colorVividness,
  onColorVividnessChange,
}: AdvancedPageProps) {
  const preview = useClickPreview(volume, clickRoleGainsDb, isOpen);
  return (
    <SettingsPageShell title="Advanced" advanced onBack={onBack} onDone={onDone} headerSlot={headerSlot}>
      <h3 className="settings-section-title">Audio</h3>
      {/* Tuning tool for balancing the sample Click Sounds by ear (see
          clickKits.ts). Applies live while the metronome is playing, and to
          the Click Sound picker's preview. Synth sounds are unaffected. */}
      {CLICK_ROLE_ROWS.map(({ role, label }) => (
        <LookSlider
          key={role}
          label={`Click Level: ${label}`}
          value={clickRoleGainsDb[role]}
          display={formatGainDb(clickRoleGainsDb[role])}
          range={CLICK_ROLE_GAIN_RANGE}
          onChange={(db) => onClickRoleGainDbChange(role, db)}
        />
      ))}
      {/* The Filter: everything the metronome plays (clicks and drum grooves).
          In the Sound sheet until 2026-10-01, Settings' main page (Sound &
          EQ) until 2026-10-04. */}
      <DarkenSlider
        darken={darken}
        onChange={onDarkenChange}
        onRelease={() => {
          if (!isPlaying) void preview.start(clickKit);
        }}
      />
      <p className="settings-hint">
        Softens the high end of everything the metronome plays, if the sound is a little harsh on your speaker, room or
        headphones.
      </p>

      <h3 className="settings-section-title">Appearance</h3>
      <LookToggle
        label="Rich Colors"
        on={colorVividness === 'rich'}
        onChange={(on) => onColorVividnessChange(on ? 'rich' : 'soft')}
      />
      <p className="settings-hint">On: deeper, more colorful. Off: Soft, paler and gentler. Applies to both areas.</p>

      <ul className="settings-list">
        <NavRow label="Restore Defaults" onClick={() => onOpen('restoreDefaults')} />
      </ul>
    </SettingsPageShell>
  );
}
