import { useEffect, useState } from 'react';
import type { ClickKitKey, ClickRoleGainsDb } from '../audio/clickKits';
import { DRUM_GROOVE_ORDER, type DrumGrooveKey } from '../audio/drumGrooves';
import type { CountValue, SoundMode } from '../audio/scheduler';
import { sameTarget, useSoundPreview } from '../audio/useSoundPreview';
import { CLICK_KIT_OPTIONS, COUNT_VALUES, SUBDIVISION_OPTIONS, subdivisionLabel } from '../clickConfig/options';
import type { ClickConfig } from '../clickConfig/types';
import { CheckIcon, ChevronRightIcon } from '../components/icons';
import { useSettingsKeyboardNav } from '../keyboard/useSettingsKeyboardNav';
import { SettingsPageShell } from '../settings/settingsParts';
import { ChipRow, type Chip } from './ChipRow';
import { drumGroovePillParts, spokenPart } from './pillLabels';
import { PillParts } from './PillParts';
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
  // Stops with the sheet closing or the metronome starting (useSoundPreview),
  // and below on leaving the page or switching Click/Drums.
  const preview = useSoundPreview(volume, clickRoleGainsDb, isOpen && !isPlaying);
  const stopPreview = preview.stop;
  useEffect(() => stopPreview(), [page, soundMode, stopPreview]);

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

  if (page === 'soundKit') {
    return (
      <SettingsPageShell title="Click Sound" onBack={() => setPage('sound')} onDone={onClose} headerSlot={headerSlot}>
        <ul className="settings-list">
          {CLICK_KIT_OPTIONS.map(({ key, label }) => (
            <li key={key}>
              <button type="button" className="settings-row" onClick={() => selectKit(key)}>
                <span className="settings-row__label-with-icon">
                  {label}
                  {sameTarget(preview.playing, { kind: 'kit', key }) && <PreviewPlayingIcon />}
                </span>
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
            {DRUM_GROOVE_ORDER.map((key) => {
              // "Pop/Rock · 4 | 2", as the Sound pill shows it.
              const parts = drumGroovePillParts(key);
              const previewing = sameTarget(preview.playing, { kind: 'groove', key });
              return (
                <li key={key}>
                  <button
                    type="button"
                    className={pending.grooveKey === key ? 'settings-row pending-pulse' : 'settings-row'}
                    onClick={() => selectGroove(key)}
                    aria-label={`${parts.map(spokenPart).join(', ')}${previewing ? ', playing' : ''}`}
                  >
                    <span className="settings-row__label-with-icon">
                      <PillParts parts={parts} className="settings-row__groove" />
                      {previewing && <PreviewPlayingIcon />}
                    </span>
                    {drumGrooveKey === key && <CheckIcon className="settings-row__check" />}
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </SettingsPageShell>
  );
}
