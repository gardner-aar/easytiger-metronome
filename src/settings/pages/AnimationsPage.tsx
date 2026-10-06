import { KARAOKE_ITEM_GAP_RANGE, KARAOKE_WRAP_THRESHOLD_RANGE, type KaraokeLook } from '../../animation/karaokeLook';
import { LookSlider, SettingsPageShell } from '../settingsParts';
import type { PageProps } from './types';

interface AnimationsPageProps extends PageProps {
  // The Bounce animation's tuning (stored as Karaoke, karaokeLook.ts).
  karaokeLook: KaraokeLook;
  onKaraokeLookChange: (look: KaraokeLook) => void;
}

export function AnimationsPage({ headerSlot, onBack, onDone, karaokeLook, onKaraokeLookChange }: AnimationsPageProps) {
  const { itemGap, wrapThreshold } = karaokeLook;
  return (
    <SettingsPageShell title="Animations" advanced onBack={onBack} onDone={onDone} headerSlot={headerSlot}>
      <h3 className="settings-section-title">Bounce</h3>
      <LookSlider
        label="Item Gap"
        value={itemGap}
        display={String(itemGap)}
        range={KARAOKE_ITEM_GAP_RANGE}
        scale={['Tighter', 'Looser']}
        onChange={(v) => onKaraokeLookChange({ ...karaokeLook, itemGap: v })}
      />
      <p className="settings-hint">
        The space between neighbouring boxes and syllables. Syllables are evenly spaced by the widest one the Sub has,
        so &ldquo;le li&rdquo; packs tighter than &ldquo;e &amp; ah&rdquo;. Tighter can fit more beats on a row; the
        rows are always whatever makes everything biggest.
      </p>
      <LookSlider
        label="Wrap-Around Distance"
        value={wrapThreshold}
        display={
          wrapThreshold === KARAOKE_WRAP_THRESHOLD_RANGE.max
            ? 'Never'
            : wrapThreshold === KARAOKE_WRAP_THRESHOLD_RANGE.min
              ? 'Always'
              : `${wrapThreshold}px`
        }
        range={KARAOKE_WRAP_THRESHOLD_RANGE}
        scale={['Always wrap', 'Always hop back']}
        onChange={(v) => onKaraokeLookChange({ ...karaokeLook, wrapThreshold: v })}
      />
      <p className="settings-hint">
        When the ball would have to hop back left farther than this, it keeps going right instead, off the edge, and
        comes in from the left onto its next spot, as if the screen wrapped round.
      </p>
    </SettingsPageShell>
  );
}
