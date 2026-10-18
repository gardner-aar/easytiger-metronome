import {
  CLICK_ROLE_GAIN_MAX_DB,
  CLICK_ROLE_GAIN_MIN_DB,
  type ClickKitKey,
  type ClickRole,
  type ClickRoleGainsDb,
} from '../../audio/clickKits';
import { useClickPreview } from '../../audio/useClickPreview';
import { TREBLE_REDUCTION_LEVELS } from '../../audio/outputBus';
import { ChipRow, type Chip } from '../../mainScreen/ChipRow';
import { STAY_AWAKE_OPTIONS, type StayAwakeMinutes } from '../../pwa/screenWakeLock';
import type { Vividness } from '../explorerPalettes';
import { InfoHeading, LookSlider, NavRow, SettingsPageShell } from '../settingsParts';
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

const TREBLE_CHIPS: readonly Chip<number>[] = TREBLE_REDUCTION_LEVELS.map(({ value, label }) => ({ value, label }));

// Soft, not "Pale": what the palettes are called in code, and gentler.
const INTENSITY_CHIPS: readonly Chip<Vividness>[] = [
  { value: 'rich', label: 'Rich' },
  { value: 'soft', label: 'Soft' },
];

// Short enough for one row of chips; the full label for screen readers.
const STAY_AWAKE_CHIPS: readonly Chip<StayAwakeMinutes>[] = STAY_AWAKE_OPTIONS.map(({ minutes, label }) => ({
  value: minutes,
  label: minutes === 0 ? 'Phone' : `${minutes} min`,
  ariaLabel: label,
}));

interface AdvancedPageProps extends PageProps {
  onOpen: (page: SettingsPage) => void;
  // Whether the sheet is open: closing it stops a running preview.
  isOpen: boolean;
  // Per-role level offsets for the sample Click Sounds (clickKits.ts) -- also
  // applied to the Click Sound preview (the Sound sheet's, and Treble Reduction's here).
  clickRoleGainsDb: ClickRoleGainsDb;
  onClickRoleGainDbChange: (role: ClickRole, db: number) => void;
  // Treble Reduction (0 / -2 / -4, TREBLE_REDUCTION_LEVELS in outputBus.ts).
  darken: number;
  onDarkenChange: (darken: number) => void;
  isPlaying: boolean;
  volume: number;
  clickKit: ClickKitKey;
  // Color Intensity: Rich or Soft, for both areas' Colors.
  colorVividness: Vividness;
  onColorVividnessChange: (vividness: Vividness) => void;
  stayAwakeMinutes: StayAwakeMinutes;
  onStayAwakeMinutesChange: (minutes: StayAwakeMinutes) => void;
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
  stayAwakeMinutes,
  onStayAwakeMinutesChange,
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
      {/* The Filter, for everything the metronome plays (clicks and drum
          grooves). Darken, a -3..0 slider, until 2026-10-17; in the Sound
          sheet until 2026-10-01, Settings' main page (Sound & EQ) until
          2026-10-04. A pick plays the Click Sound's preview while stopped
          (while playing the change is heard live). */}
      <div className="settings-swatches">
        <h3 className="settings-swatches__title">Treble Reduction</h3>
        <ChipRow
          label="Treble Reduction"
          chips={TREBLE_CHIPS}
          selected={darken}
          onSelect={(value) => {
            onDarkenChange(value);
            if (!isPlaying) void preview.start(clickKit);
          }}
        />
      </div>

      {/* Rich Colors, an on/off switch, until 2026-10-17. */}
      <h3 className="settings-section-title">Appearance</h3>
      <div className="settings-swatches">
        <h3 className="settings-swatches__title">Color Intensity</h3>
        <ChipRow
          label="Color Intensity"
          chips={INTENSITY_CHIPS}
          selected={colorVividness}
          onSelect={onColorVividnessChange}
        />
      </div>

      {/* On Settings' top page until 2026-10-17. */}
      <InfoHeading title="Stay Awake After Stop">
        The screen stays on while the metronome plays. After Stop it stays on this long, then your phone's own
        Auto-Lock (iPhone) or Screen timeout (Android) takes over. Phone hands it back right at Stop.
      </InfoHeading>
      <ChipRow
        label="Stay Awake After Stop"
        chips={STAY_AWAKE_CHIPS}
        selected={stayAwakeMinutes}
        onSelect={onStayAwakeMinutesChange}
      />

      <ul className="settings-list">
        <NavRow label="Restore Defaults" onClick={() => onOpen('restoreDefaults')} />
      </ul>
    </SettingsPageShell>
  );
}
