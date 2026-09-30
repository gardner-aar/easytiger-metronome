import { useEffect, useRef } from 'react';
import type { ClickKitKey, ClickRoleGainsDb } from '../audio/clickKits';
import { DRUM_GROOVES, DRUM_GROOVE_ORDER, type DrumGrooveKey } from '../audio/drumGrooves';
import { DARKEN_MAX, DARKEN_MIN } from '../audio/outputBus';
import type { CountValue, SoundMode } from '../audio/scheduler';
import { useClickPreview } from '../audio/useClickPreview';
import { CLICK_KIT_OPTIONS, COUNT_VALUES, SUBDIVISION_OPTIONS, subdivisionLabel } from '../clickConfig/options';
import type { ClickConfig } from '../clickConfig/types';
import { CheckIcon } from '../components/icons';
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
  // The Filter (-3 darkest .. 0 off): softens everything the metronome plays
  // -- see outputBus.ts.
  darken: number;
  onDarkenChange: (darken: number) => void;
}

const DARKEN_STEP = 0.25;

const modeChips: readonly Chip<SoundMode>[] = [
  { value: 'click', label: 'Click' },
  { value: 'drums', label: 'Drums' },
];
const countChips: readonly Chip<CountValue>[] = COUNT_VALUES.map((value) =>
  value === null ? { value, label: '–', ariaLabel: 'Count off' } : { value, label: String(value) },
);
// Keyed by the option's label ("@2s"), since Sub and Swing are one choice.
const subChips: readonly Chip<string>[] = SUBDIVISION_OPTIONS.map(({ label, subdivision, swing }) => ({
  value: label,
  label: subdivision === null ? '–' : `${subdivision}${swing ? 's' : ''}`,
  ariaLabel: subdivision === null ? 'Subdivision off' : `Subdivision ${subdivision}${swing ? ' swing' : ''}`,
}));

// 'Off' at exactly 0 so the neutral position is unmistakable; otherwise the
// (negative) amount.
function formatDarken(darken: number): string {
  return darken === 0 ? 'Off' : darken.toFixed(2);
}

// The Sound pill's sheet (BpmSoundRow.tsx; 2026-09-30, replacing the
// Click/Count/Sub row and Settings > Click Sound): the sound mode, the click
// pattern and Click Sound (or the drum groove), and the Filter. Changes made
// while playing are queued to land on the beat (docs/spec-transitions.md); the
// waiting choice pulses. The same settings as the D / C / S / G / W keys.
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
  darken,
  onDarkenChange,
}: SoundSheetProps) {
  useSettingsKeyboardNav({ isOpen, page: 'sound', headerSlot, onClose });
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

  // Releasing the Filter slider re-plays the preview so the change can be
  // judged by ear -- on the native `change` event (once on release, or per
  // keyboard step), not React's onChange, which fires all through a drag.
  // While playing there's no preview: the change is audible live. The
  // listener reads the latest handler through a ref.
  const onFilterReleaseRef = useRef<() => void>(() => {});
  useEffect(() => {
    onFilterReleaseRef.current = () => {
      if (!isPlaying) void preview.start(clickConfig.clickKit);
    };
  });
  const filterSliderRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    const slider = filterSliderRef.current;
    if (!slider) return;
    const onRelease = () => onFilterReleaseRef.current();
    slider.addEventListener('change', onRelease);
    return () => slider.removeEventListener('change', onRelease);
  }, []);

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
          <h3 className="settings-section-title">Sub</h3>
          <ChipRow
            label="Subdivision"
            chips={subChips}
            selected={subdivisionLabel(clickConfig.subdivision, clickConfig.swing)}
            onSelect={selectSub}
            pendingValue={pending.subdivisionLabel}
          />
          <p className="picker-note">s = swing.</p>
          <h3 className="settings-section-title">Click Sound</h3>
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

      {/* Its own section: the Filter applies to everything the metronome
          plays (clicks and drum grooves), not just the Click Sound. */}
      <h3 className="settings-section-title">Filter</h3>
      <div className="settings-slider-row">
        <div className="settings-slider-row__header">
          <span>Darken</span>
          <span className="settings-slider-row__value">{formatDarken(darken)}</span>
        </div>
        <div className="settings-slider-row__scale">
          <span>Darker</span>
          <span>Off</span>
        </div>
        <input
          ref={filterSliderRef}
          type="range"
          min={DARKEN_MIN}
          max={DARKEN_MAX}
          step={DARKEN_STEP}
          value={darken}
          onChange={(e) => onDarkenChange(Number(e.target.value))}
          className="settings-slider"
          aria-label="Filter: darken the high end"
        />
      </div>
      <p className="picker-note">
        Softens the high end of everything the metronome plays, if the sound is a little harsh on your speaker, room or
        headphones.
      </p>
    </SettingsPageShell>
  );
}
