import { useState } from 'react';
import type { ClickKitKey, ClickRoleGainsDb } from '../audio/clickKits';
import { DRUM_GROOVES, DRUM_GROOVE_ORDER, type DrumGrooveKey } from '../audio/drumGrooves';
import type { CountValue, SoundMode } from '../audio/scheduler';
import { useClickPreview } from '../audio/useClickPreview';
import { CLICK_KIT_OPTIONS, COUNT_VALUES, SUBDIVISION_OPTIONS, subdivisionLabel } from '../clickConfig/options';
import type { ClickConfig } from '../clickConfig/types';
import { CheckIcon, ChevronRightIcon } from '../components/icons';
import { useSettingsKeyboardNav } from '../keyboard/useSettingsKeyboardNav';
import { SettingsPageShell } from '../settings/settingsParts';
import { ChipRow, type Chip } from './ChipRow';
import type { SoundPending } from './soundPending';

interface SoundSheetProps {
  isOpen: boolean;
  onClose: () => void;
  headerSlot: HTMLDivElement | null;
  // The Click Sound preview only plays while the metronome is stopped.
  isPlaying: boolean;
  volume: number;
  clickRoleGainsDb: ClickRoleGainsDb;
  soundMode: SoundMode;
  onSoundModeChange: (mode: SoundMode) => void;
  clickConfig: ClickConfig;
  onClickConfigChange: (config: ClickConfig) => void;
  drumGrooveKey: DrumGrooveKey;
  onDrumGrooveChange: (key: DrumGrooveKey) => void;
  // What's waiting to land on the beat (soundPending.ts).
  pending: SoundPending;
}

// The main page, or the Click Sound list drilled into from it.
type SoundSheetPage = 'sound' | 'soundKit';

const modeChips: readonly Chip<SoundMode>[] = [
  { value: 'click', label: 'Click' },
  { value: 'drums', label: 'Drums' },
];
const countChips: readonly Chip<CountValue>[] = COUNT_VALUES.map((value) =>
  value === null ? { value, label: 'Off', ariaLabel: 'Count off' } : { value, label: String(value) },
);
// Keyed by the option's label ("2S"), since Sub and Swing are one choice.
const subChips: readonly Chip<string>[] = SUBDIVISION_OPTIONS.map(({ label, subdivision, swing }) => ({
  value: label,
  label: subdivision === null ? 'Off' : `${subdivision}${swing ? 'S' : ''}`,
  ariaLabel: subdivision === null ? 'Subdivision off' : `Subdivision ${subdivision}${swing ? ' swing' : ''}`,
}));

// The Sound pill's sheet (BpmSoundRow.tsx; 2026-09-30, replacing the
// Click/Count/Sub row and Settings > Click Sound): the sound mode, the click
// pattern and Click Sound (a drill-down list since 2026-10-01), or the drum
// groove. (The Filter moved to Settings 2026-10-01; it's Advanced > Audio > Darken now.) Changes made
// while playing are queued to land on the beat (docs/spec-transitions.md); the
// waiting choice pulses. S opens it; its settings have no keys of their own.
export function SoundSheet({
  isOpen,
  onClose,
  headerSlot,
  isPlaying,
  volume,
  clickRoleGainsDb,
  soundMode,
  onSoundModeChange,
  clickConfig,
  onClickConfigChange,
  drumGrooveKey,
  onDrumGrooveChange,
  pending,
}: SoundSheetProps) {
  const [page, setPage] = useState<SoundSheetPage>('sound');
  // Opens on the main page every time (reset while rendering the close, not
  // in an effect).
  const [wasOpen, setWasOpen] = useState(isOpen);
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen);
    if (!isOpen) setPage('sound');
  }
  useSettingsKeyboardNav({ isOpen, page, headerSlot, onClose });
  const preview = useClickPreview(volume, clickRoleGainsDb, isOpen);

  // Picking a sound always applies it at once (the scheduler reads the kit per
  // slice, no queueing). The preview is only while stopped: while playing in
  // Click mode the real click already changed, and in Drums mode the kit has
  // no live effect, so a preview under the groove would just confuse.
  function selectKit(kit: ClickKitKey) {
    onClickConfigChange({ ...clickConfig, clickKit: kit });
    if (!isPlaying) void preview.start(kit);
  }

  function selectSub(label: string) {
    const option = SUBDIVISION_OPTIONS.find((o) => o.label === label);
    if (option) onClickConfigChange({ ...clickConfig, subdivision: option.subdivision, swing: option.swing });
  }

  if (page === 'soundKit') {
    return (
      <SettingsPageShell title="Click Sound" onBack={() => setPage('sound')} onDone={onClose} headerSlot={headerSlot}>
        <ul className="settings-list">
          {CLICK_KIT_OPTIONS.map(({ key, label }) => (
            <li key={key}>
              <button type="button" className="settings-row" onClick={() => selectKit(key)}>
                <span>{label}</span>
                {clickConfig.clickKit === key && <CheckIcon className="settings-row__check" />}
              </button>
            </li>
          ))}
        </ul>
      </SettingsPageShell>
    );
  }

  const kitLabel = CLICK_KIT_OPTIONS.find((o) => o.key === clickConfig.clickKit)?.label ?? '';

  return (
    <SettingsPageShell title="Sound" onDone={onClose} headerSlot={headerSlot}>
      <ChipRow label="Sound mode" chips={modeChips} selected={soundMode} onSelect={onSoundModeChange} pendingValue={pending.mode} />

      {soundMode === 'click' ? (
        <>
          <h3 className="settings-section-title">Count</h3>
          <ChipRow
            label="Count"
            chips={countChips}
            selected={clickConfig.count}
            onSelect={(count) => onClickConfigChange({ ...clickConfig, count })}
            pendingValue={pending.count}
          />
          <h3 className="settings-section-title">Subdivision</h3>
          <ChipRow
            label="Subdivision"
            chips={subChips}
            selected={subdivisionLabel(clickConfig.subdivision, clickConfig.swing)}
            onSelect={selectSub}
            pendingValue={pending.subdivisionLabel}
          />
          <p className="picker-note">S = Swing rhythm (long-short long-short ...)</p>
          <ul className="settings-list">
            <li>
              <button type="button" className="settings-row" onClick={() => setPage('soundKit')}>
                <span>Click Sound</span>
                <span className="settings-row__trailing">
                  <span className="settings-row__value">{kitLabel}</span>
                  <ChevronRightIcon className="settings-row__chevron" />
                </span>
              </button>
            </li>
          </ul>
        </>
      ) : (
        <>
          <h3 className="settings-section-title">Groove</h3>
          <ul className="settings-list">
            {DRUM_GROOVE_ORDER.map((key) => (
              <li key={key}>
                <button
                  type="button"
                  className={pending.grooveKey === key ? 'settings-row pending-pulse' : 'settings-row'}
                  onClick={() => onDrumGrooveChange(key)}
                >
                  <span>{DRUM_GROOVES[key].label}</span>
                  {drumGrooveKey === key && <CheckIcon className="settings-row__check" />}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </SettingsPageShell>
  );
}
