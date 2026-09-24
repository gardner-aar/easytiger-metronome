import { ChevronDownIcon } from '../components/icons';
import { InlinePicker } from '../components/InlinePicker';
import { QueuedFill } from '../components/QueuedFill';
import { SelectList } from '../components/SelectList';
import { COUNT_VALUES, displayCount, SUBDIVISION_OPTIONS, subdivisionLabel } from '../clickConfig/options';
import type { ClickConfig } from '../clickConfig/types';
import { DRUM_GROOVES, DRUM_GROOVE_ORDER, type DrumGrooveKey } from '../audio/drumGrooves';
import type { MetronomeScheduler, PendingTransition, SoundMode } from '../audio/scheduler';
import { useShortcutTitle } from '../keyboard/shortcutHints';
import './PatternControlsRow.css';

interface PatternControlsRowProps {
  soundMode: SoundMode;
  onSoundModeChange: (mode: SoundMode) => void;
  clickConfig: ClickConfig;
  onClickConfigChange: (config: ClickConfig) => void;
  drumGrooveKey: DrumGrooveKey;
  onDrumGrooveChange: (key: DrumGrooveKey) => void;
  // The scheduler's current queued change, if any -- see
  // usePendingTransition.ts. Same shape/derivations the old SoundConfigSheet/
  // ClickConfigSheet/DrumsConfigSheet used, ported here since those are gone.
  pending: PendingTransition | null;
  // For QueuedFill's own eta polling (getPendingEta) -- see its comment.
  getScheduler: () => MetronomeScheduler;
  // A brief message above the Click/Drums button -- the Click Sound shortcut's
  // feedback, since the sound has no other trace on the main screen. A new
  // id replays it.
  modeToast?: { id: number; text: string } | null;
}

// Only 2 entries today, but this uses the same InlinePicker+SelectList
// pattern as Count/Subdivision/Groove below rather than a direct toggle --
// a plain onClick toggle here (the previous behavior) read as inconsistent
// with the rest of this row during testing, since every other button in it
// opens a list instead of immediately applying a change on tap.
const modeItems: { value: SoundMode; label: string }[] = [
  { value: 'click', label: 'Click' },
  { value: 'drums', label: 'Drums' },
];

const countItems = COUNT_VALUES.map((value) => ({ value, label: displayCount(value) }));
const subdivisionItems = SUBDIVISION_OPTIONS.map((o) => ({ value: o.label, label: o.label }));
const grooveItems = DRUM_GROOVE_ORDER.map((key) => ({ value: key, label: DRUM_GROOVES[key].label }));

export function PatternControlsRow({
  soundMode,
  onSoundModeChange,
  clickConfig,
  onClickConfigChange,
  drumGrooveKey,
  onDrumGrooveChange,
  pending,
  getScheduler,
  modeToast,
}: PatternControlsRowProps) {
  const modeTitle = useShortcutTitle('Click / Drums', 'soundMode');
  const countTitle = useShortcutTitle('Count', 'countNext', 'countPrev');
  const subTitle = useShortcutTitle('Subdivision', 'subNext', 'subPrev');
  const grooveTitle = useShortcutTitle('Groove', 'grooveNext', 'groovePrev');

  const pendingMode = pending && pending.from.soundMode !== pending.to.soundMode ? pending.to.soundMode : null;

  const pendingClick = pending && pending.to.soundMode === 'click' ? pending : null;
  const pendingCount =
    pendingClick && pendingClick.from.pattern.count !== pendingClick.to.pattern.count
      ? pendingClick.to.pattern.count
      : undefined;
  const pendingSubdivisionLabel =
    pendingClick &&
    (pendingClick.from.pattern.subdivision !== pendingClick.to.pattern.subdivision ||
      pendingClick.from.pattern.swing !== pendingClick.to.pattern.swing)
      ? subdivisionLabel(pendingClick.to.pattern.subdivision, pendingClick.to.pattern.swing)
      : undefined;

  const pendingGroove = pending && pending.to.soundMode === 'drums' ? pending : null;
  const pendingGrooveKey =
    pendingGroove && pendingGroove.from.grooveKey !== pendingGroove.to.grooveKey ? pendingGroove.to.grooveKey : undefined;

  function selectCount(count: (typeof COUNT_VALUES)[number]) {
    onClickConfigChange({ ...clickConfig, count });
  }

  function selectSubdivision(label: string) {
    const option = SUBDIVISION_OPTIONS.find((o) => o.label === label);
    if (!option) return;
    onClickConfigChange({ ...clickConfig, subdivision: option.subdivision, swing: option.swing });
  }

  const currentSubdivisionLabel = subdivisionLabel(clickConfig.subdivision, clickConfig.swing);

  return (
    <div className="pattern-controls">
      <div className="pattern-controls__col pattern-controls__col--mode">
        <InlinePicker
          triggerClassName="pattern-controls__btn"
          triggerTitle={modeTitle}
          panelClassName="pattern-controls__mode-panel"
          triggerContent={
            <>
              <QueuedFill active={!!pendingMode} getScheduler={getScheduler} />
              <span className="pattern-controls__label">{soundMode === 'click' ? 'Click' : 'Drums'}</span>
              <ChevronDownIcon className="pattern-controls__chevron" />
            </>
          }
        >
          <SelectList items={modeItems} selected={soundMode} onSelect={onSoundModeChange} pendingValue={pendingMode ?? undefined} />
        </InlinePicker>
        {modeToast && (
          <div key={modeToast.id} className="pattern-controls__toast" role="status">
            {modeToast.text}
          </div>
        )}
      </div>

      {soundMode === 'click' ? (
        <>
          <div className="pattern-controls__col">
            <InlinePicker
              triggerClassName="pattern-controls__btn"
              triggerTitle={countTitle}
              triggerContent={
                <>
                  <QueuedFill active={pendingCount !== undefined} getScheduler={getScheduler} />
                  {/* "Count" prefix on the button only -- the dropdown's own
                      entries (countItems below) stay unprefixed. Same
                      drop-the-prefix backstop as Sub below. */}
                  <span className="pattern-controls__label pattern-controls__label--split">
                    <span className="pattern-controls__label-value">{displayCount(clickConfig.count)}</span>
                    <span className="pattern-controls__label-prefix">Count</span>
                  </span>
                  <ChevronDownIcon className="pattern-controls__chevron" />
                </>
              }
            >
              <SelectList items={countItems} selected={clickConfig.count} onSelect={selectCount} pendingValue={pendingCount} />
            </InlinePicker>
          </div>

          <div className="pattern-controls__col">
            <InlinePicker
              triggerClassName="pattern-controls__btn"
              triggerTitle={subTitle}
              panelClassName="pattern-controls__sub-panel"
              triggerContent={
                <>
                  <QueuedFill active={pendingSubdivisionLabel !== undefined} getScheduler={getScheduler} />
                  {/* "Sub" prefix on the button only -- the dropdown's own
                      entries (subdivisionItems below) stay unprefixed. Value
                      first in the DOM on purpose: if both don't fit, the
                      prefix is what drops out (see .pattern-controls__label--split). */}
                  <span className="pattern-controls__label pattern-controls__label--split">
                    <span className="pattern-controls__label-value">{currentSubdivisionLabel}</span>
                    <span className="pattern-controls__label-prefix">Sub</span>
                  </span>
                  <ChevronDownIcon className="pattern-controls__chevron" />
                </>
              }
            >
              <SelectList
                items={subdivisionItems}
                selected={currentSubdivisionLabel}
                onSelect={selectSubdivision}
                pendingValue={pendingSubdivisionLabel}
              />
            </InlinePicker>
          </div>
        </>
      ) : (
        <div className="pattern-controls__col pattern-controls__col--wide">
          <InlinePicker
            triggerClassName="pattern-controls__btn"
            triggerTitle={grooveTitle}
            triggerContent={
              <>
                <QueuedFill active={pendingGrooveKey !== undefined} getScheduler={getScheduler} />
                <span className="pattern-controls__label">{DRUM_GROOVES[drumGrooveKey].label}</span>
                <ChevronDownIcon className="pattern-controls__chevron" />
              </>
            }
          >
            <SelectList items={grooveItems} selected={drumGrooveKey} onSelect={onDrumGrooveChange} pendingValue={pendingGrooveKey} />
          </InlinePicker>
        </div>
      )}
    </div>
  );
}
