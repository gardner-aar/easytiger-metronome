import { useEffect } from 'react';
import type { ClickKitKey, ClickRoleGainsDb } from '../audio/clickKits';
import { DRUM_GROOVES, DRUM_GROOVE_ORDER, type DrumGrooveKey } from '../audio/drumGrooves';
import type { CountValue, SoundMode } from '../audio/scheduler';
import { useSoundPreview } from '../audio/useSoundPreview';
import { CLICK_KIT_OPTIONS, COUNT_VALUES, SUBDIVISION_OPTIONS, subdivisionLabel } from '../clickConfig/options';
import type { ClickConfig } from '../clickConfig/types';
import { useSettingsKeyboardNav } from '../keyboard/useSettingsKeyboardNav';
import { SettingsPageShell } from '../settings/settingsParts';
import { ChipRow, type Chip } from './ChipRow';
import { PreviewPlayingIcon } from './PreviewPlayingIcon';
import type { SoundPending } from './soundPending';

interface SoundSheetProps {
  isOpen: boolean;
  onClose: () => void;
  headerSlot: HTMLDivElement | null;
  // The Click Sound / Groove preview only plays while the metronome is stopped.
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
const kitChips: readonly Chip<ClickKitKey>[] = CLICK_KIT_OPTIONS.map(({ key, label }) => ({ value: key, label }));
const grooveChips: readonly Chip<DrumGrooveKey>[] = DRUM_GROOVE_ORDER.map((key) => ({
  value: key,
  label: DRUM_GROOVES[key].label,
}));

// The Sound pill's sheet (BpmSoundRow.tsx; 2026-09-30, replacing the
// Click/Count/Sub row and Settings > Click Sound): the sound mode, the click
// pattern and Click Sound, or the drum groove. All on one page that scrolls:
// Click Sound was a drill-down list from 2026-10-01 until 2026-10-28, moved
// up to a section like Groove's -- scrolling is easier than thinking to
// drill down, for 4 choices. (The Filter moved to Settings 2026-10-01; it's Advanced > Audio > Darken now.) Changes made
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
  useSettingsKeyboardNav({ isOpen, page: 'sound', headerSlot, onClose });
  // Stops with the sheet closing or the metronome starting (useSoundPreview),
  // and below on switching Click/Drums.
  const preview = useSoundPreview(volume, clickRoleGainsDb, isOpen && !isPlaying);
  const stopPreview = preview.stop;
  useEffect(() => stopPreview(), [soundMode, stopPreview]);

  // Picking a sound or groove always applies it (the kit at once, a groove
  // queued to the beat while playing). The preview, which loops until the same
  // row is tapped again or another is picked, is only while stopped: while
  // playing the real metronome already changed, and a second rhythm under it
  // would just confuse.
  function selectKit(key: ClickKitKey) {
    onClickConfigChange({ ...clickConfig, clickKit: key });
    if (!isPlaying) preview.toggle({ kind: 'kit', key });
  }

  function selectGroove(key: DrumGrooveKey) {
    onDrumGrooveChange(key);
    if (!isPlaying) preview.toggle({ kind: 'groove', key });
  }

  function selectSub(label: string) {
    const option = SUBDIVISION_OPTIONS.find((o) => o.label === label);
    if (option) onClickConfigChange({ ...clickConfig, subdivision: option.subdivision, swing: option.swing });
  }

  return (
    <SettingsPageShell title="Sound" onDone={onClose} headerSlot={headerSlot}>
      <ChipRow label="Sound mode" chips={modeChips} selected={soundMode} onSelect={onSoundModeChange} pendingValue={pending.mode} />

      {/* Both modes are laid out in one grid cell, the other one hidden and
          inert, so the sheet is the taller one's height in either: switching
          Click / Drums doesn't make it jump. */}
      <div className="sound-sheet__modes">
        <div className="sound-sheet__mode" inert={soundMode !== 'click'} data-shown={soundMode === 'click'}>
          <h3 className="settings-section-title">Count</h3>
          <ChipRow
            label="Count"
            chips={countChips}
            selected={clickConfig.count}
            onSelect={(count) => onClickConfigChange({ ...clickConfig, count })}
            pendingValue={pending.count}
          />
          {/* The Swing key on the title's line, right-aligned (2026-11-04: its
              own line under the chips made the sheet scroll in Safari). */}
          <div className="sound-sheet__title-row">
            <h3 className="settings-section-title">Subdivision</h3>
            <p className="sound-sheet__key">S=Swing</p>
          </div>
          <ChipRow
            label="Subdivision"
            chips={subChips}
            selected={subdivisionLabel(clickConfig.subdivision, clickConfig.swing)}
            onSelect={selectSub}
            pendingValue={pending.subdivisionLabel}
          />
          {/* The preview's bars go by the title, not in a chip: a preview only
              ever starts from the tap that picks that sound, so it's always
              the selected one. */}
          <h3 className="settings-section-title settings-section-title--with-icon">
            Click Sound
            {preview.playing?.kind === 'kit' && <PreviewPlayingIcon />}
          </h3>
          <ChipRow label="Click Sound" chips={kitChips} selected={clickConfig.clickKit} onSelect={selectKit} columns={2} />
        </div>
        <div className="sound-sheet__mode" inert={soundMode !== 'drums'} data-shown={soundMode === 'drums'}>
          {/* Bars by the title, as for Click Sound. */}
          <h3 className="settings-section-title settings-section-title--with-icon">
            Groove
            {preview.playing?.kind === 'groove' && <PreviewPlayingIcon />}
          </h3>
          <ChipRow
            label="Groove"
            chips={grooveChips}
            selected={drumGrooveKey}
            onSelect={selectGroove}
            pendingValue={pending.grooveKey}
            columns={2}
          />
        </div>
      </div>
    </SettingsPageShell>
  );
}
