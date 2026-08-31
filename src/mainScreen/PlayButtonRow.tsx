import type { PointerEvent as ReactPointerEvent } from 'react';
import { clampBpm } from '../bpm/constants';
import './PlayButtonRow.css';

interface PlayButtonRowProps {
  bpm: number;
  onOpenKeypad: () => void;
  onChange: (bpm: number) => void;
  isHidden?: boolean;
}

export function PlayButtonRow({ bpm, onOpenKeypad, onChange, isHidden = false }: PlayButtonRowProps) {
  // Fires on pointerdown (not click, which only resolves on pointerup) so
  // rapid repeated taps register immediately instead of each one waiting
  // for a full press-release cycle -- same pattern as BPMKeypadSheet.
  const onStepPointerDown = (e: ReactPointerEvent<HTMLButtonElement>, direction: 1 | -1) => {
    e.preventDefault();
    onChange(clampBpm(bpm + direction));
  };

  return (
    <div className={isHidden ? 'play-row play-row--hidden' : 'play-row'} aria-hidden={isHidden}>
      <button type="button" className="play-row__bpm-display" onClick={onOpenKeypad} aria-label="Enter BPM">
        <span className="play-row__bpm-value">{bpm}</span>
        <span className="play-row__bpm-unit">BPM</span>
      </button>

      <div className="play-row__steppers">
        <button
          type="button"
          className="play-row__step-btn play-row__step-btn--minus"
          onPointerDown={(e) => onStepPointerDown(e, -1)}
          aria-label="Decrease tempo"
        >
          &minus;
        </button>
        <button
          type="button"
          className="play-row__step-btn play-row__step-btn--plus"
          onPointerDown={(e) => onStepPointerDown(e, 1)}
          aria-label="Increase tempo"
        >
          +
        </button>
      </div>
    </div>
  );
}
