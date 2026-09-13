import { ChevronRightIcon } from '../components/icons';
import { InlinePicker } from '../components/InlinePicker';
import { QueuedBadge } from '../components/QueuedBadge';
import '../components/pendingPulse.css';
import { SelectList } from '../components/SelectList';
import { COUNT_VALUES, displayCount, SUBDIVISION_OPTIONS, subdivisionLabel } from '../clickConfig/options';
import type { ClickConfig } from '../clickConfig/types';
import { DRUM_GROOVES, DRUM_GROOVE_ORDER, type DrumGrooveKey } from '../audio/drumGrooves';
import type { PendingTransition, SoundMode } from '../audio/scheduler';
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
}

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
}: PatternControlsRowProps) {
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
        <button
          type="button"
          className={
            (pendingMode ? 'pattern-controls__btn pattern-controls__btn--mode pending-pulse' : 'pattern-controls__btn pattern-controls__btn--mode')
          }
          onClick={() => onSoundModeChange(soundMode === 'click' ? 'drums' : 'click')}
        >
          <span className="pattern-controls__label">{soundMode === 'click' ? 'Click' : 'Drums'}</span>
          <ChevronRightIcon className="pattern-controls__mode-chevron" />
          <QueuedBadge active={!!pendingMode} />
        </button>
      </div>

      {soundMode === 'click' ? (
        <>
          <div className="pattern-controls__col">
            <InlinePicker
              triggerClassName={pendingCount !== undefined ? 'pattern-controls__btn pending-pulse' : 'pattern-controls__btn'}
              triggerContent={
                <>
                  <span className="pattern-controls__label">{displayCount(clickConfig.count)}</span>
                  <QueuedBadge active={pendingCount !== undefined} />
                </>
              }
            >
              <SelectList items={countItems} selected={clickConfig.count} onSelect={selectCount} pendingValue={pendingCount} />
            </InlinePicker>
            <span className="pattern-controls__caption">Count</span>
          </div>

          <div className="pattern-controls__col">
            <InlinePicker
              triggerClassName={
                pendingSubdivisionLabel !== undefined ? 'pattern-controls__btn pending-pulse' : 'pattern-controls__btn'
              }
              triggerContent={
                <>
                  <span className="pattern-controls__label">{currentSubdivisionLabel}</span>
                  <QueuedBadge active={pendingSubdivisionLabel !== undefined} />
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
            <span className="pattern-controls__caption">Subdiv</span>
          </div>
        </>
      ) : (
        <div className="pattern-controls__col pattern-controls__col--wide">
          <InlinePicker
            triggerClassName={pendingGrooveKey !== undefined ? 'pattern-controls__btn pending-pulse' : 'pattern-controls__btn'}
            triggerContent={
              <>
                <span className="pattern-controls__label">{DRUM_GROOVES[drumGrooveKey].label}</span>
                <QueuedBadge active={pendingGrooveKey !== undefined} />
              </>
            }
          >
            <SelectList items={grooveItems} selected={drumGrooveKey} onSelect={onDrumGrooveChange} pendingValue={pendingGrooveKey} />
          </InlinePicker>
          <span className="pattern-controls__caption">Groove</span>
        </div>
      )}
    </div>
  );
}
