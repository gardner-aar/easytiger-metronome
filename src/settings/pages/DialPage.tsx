import {
  DIAL_OUTER_START_RADIUS_MAX,
  DIAL_OUTER_START_RADIUS_MIN,
  NO_START_RADIUS_MAX,
  NO_START_RADIUS_MIN,
} from '../../persistence/appState';
import { LookSlider, SettingsPageShell } from '../settingsParts';
import type { PageProps } from './types';

interface DialPageProps extends PageProps {
  noStartRadius: number;
  onNoStartRadiusChange: (radius: number) => void;
  dialOuterStartRadius: number;
  onDialOuterStartRadiusChange: (radius: number) => void;
}

// Settings > Advanced > BPM Dial: the two touch radii (BPMDial.tsx). The rest
// of the dial's tuning was locked 2026-10-06 (relativeDrag.ts).
export function DialPage({
  headerSlot,
  onBack,
  onDone,
  noStartRadius,
  onNoStartRadiusChange,
  dialOuterStartRadius,
  onDialOuterStartRadiusChange,
}: DialPageProps) {
  return (
    <SettingsPageShell title="BPM Dial" advanced onBack={onBack} onDone={onDone} headerSlot={headerSlot}>
      <p className="settings-hint">
        Touching the dial never changes the BPM by itself: dragging anywhere on it turns the thumb by as much as your
        finger turns, and a double-tap jumps to the nearest M.M. tick -- hold the second tap and drag to keep steering
        from there.
      </p>

      <LookSlider
        label="No-Start Radius"
        value={noStartRadius}
        display={`${noStartRadius}px`}
        range={{ min: NO_START_RADIUS_MIN, max: NO_START_RADIUS_MAX, step: 1 }}
        scale={['Off', 'Larger']}
        onChange={onNoStartRadiusChange}
      />
      <p className="settings-hint">
        A double-tap whose second tap lands inside this circle (around Start/Stop) doesn't set the BPM, so a near-miss
        on Start/Stop can't change the tempo. A plain touch or drag starts anywhere.
      </p>

      <LookSlider
        label="Outer Start Radius"
        value={dialOuterStartRadius}
        display={`${dialOuterStartRadius}px`}
        range={{ min: DIAL_OUTER_START_RADIUS_MIN, max: DIAL_OUTER_START_RADIUS_MAX, step: 2 }}
        scale={['Ring only', 'Wider']}
        onChange={onDialOuterStartRadiusChange}
      />
      <p className="settings-hint">
        How far from the dial's center a touch can start steering it (the yellow dotted circle in Debug Drag Overlay).
        Start/Stop, - and +, the BPM number, the Sound pill, Tap and volume always win over a drag that starts under
        them.
      </p>
    </SettingsPageShell>
  );
}
