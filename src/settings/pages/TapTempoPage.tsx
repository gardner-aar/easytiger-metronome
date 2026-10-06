import { TAP_EMA_ALPHA_RANGE } from '../../persistence/appState';
import { TAP_MIN_TAPS } from '../../bpm/tapTempo';
import { LookSlider, SettingsPageShell } from '../settingsParts';
import type { PageProps } from './types';

interface TapTempoPageProps extends PageProps {
  // The weight of each new gap (tapTempo.ts).
  tapEmaAlpha: number;
  onTapEmaAlphaChange: (alpha: number) => void;
}

export function TapTempoPage({ headerSlot, onBack, onDone, tapEmaAlpha, onTapEmaAlphaChange }: TapTempoPageProps) {
  return (
    <SettingsPageShell title="Tap Tempo" advanced onBack={onBack} onDone={onDone} headerSlot={headerSlot}>
      <p className="settings-hint">
        From the {TAP_MIN_TAPS}th tap, every tap sets the BPM from the gaps between your taps. A session ends when you
        stop tapping or press anything else.
      </p>
      <LookSlider
        label="EMA Alpha"
        value={tapEmaAlpha}
        display={tapEmaAlpha.toFixed(2)}
        range={TAP_EMA_ALPHA_RANGE}
        onChange={onTapEmaAlphaChange}
      />
      <p className="settings-hint">
        The BPM follows an exponential moving average of every gap in the session: each new gap counts for this much,
        older ones fade out. Low is steadier; high follows each new tap more.
      </p>
    </SettingsPageShell>
  );
}
