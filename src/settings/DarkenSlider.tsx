import { useEffect, useRef } from 'react';
import { DARKEN_MAX, DARKEN_MIN } from '../audio/outputBus';

const DARKEN_STEP = 0.25;

// 'Off' at exactly 0 so the neutral position is unmistakable; otherwise the
// (negative) amount.
function formatDarken(darken: number): string {
  return darken === 0 ? 'Off' : darken.toFixed(2);
}

interface DarkenSliderProps {
  // -3 darkest .. 0 off: softens everything the metronome plays (outputBus.ts).
  darken: number;
  onChange: (darken: number) => void;
  // Once per release (or keyboard step), e.g. to re-play the Click Sound
  // preview so the change can be judged by ear.
  onRelease: () => void;
}

// The Filter's slider (Settings > Advanced > Audio since 2026-10-04; Settings >
// Sound & EQ from 2026-10-01, the Sound sheet before that, Settings > Click
// Sound before that). onRelease is on the native
// `change` event, not React's onChange, which fires all through a drag; the
// listener reads the latest handler through a ref.
export function DarkenSlider({ darken, onChange, onRelease }: DarkenSliderProps) {
  const onReleaseRef = useRef(onRelease);
  useEffect(() => {
    onReleaseRef.current = onRelease;
  });
  const sliderRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    const slider = sliderRef.current;
    if (!slider) return;
    const handle = () => onReleaseRef.current();
    slider.addEventListener('change', handle);
    return () => slider.removeEventListener('change', handle);
  }, []);

  return (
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
        ref={sliderRef}
        type="range"
        min={DARKEN_MIN}
        max={DARKEN_MAX}
        step={DARKEN_STEP}
        value={darken}
        onChange={(e) => onChange(Number(e.target.value))}
        className="settings-slider"
        aria-label="Filter: darken the high end"
      />
    </div>
  );
}
