import type { CSSProperties } from 'react';
import { ANIMATION_OPTIONS, animationLabel } from '../animation/animationList';
import { DOWNBEAT_FLASH_OPTIONS, type DownbeatFlash } from '../animation/downbeatFlash';
import { ChevronDownIcon, FlashIcon } from '../components/icons';
import { InlinePicker } from '../components/InlinePicker';
import { SelectList } from '../components/SelectList';
import { useShortcutTitle } from '../keyboard/shortcutHints';
import type { AnimationKey } from '../persistence/appState';
import type { HueTheme } from '../settings/theme';
import type { AnimRowLook } from './animRowLook';

interface AnimControlsRowProps {
  // The animation area's own Color, or undefined when it runs the page's.
  animHue: HueTheme | undefined;
  look: AnimRowLook;
  animationKey: AnimationKey;
  onAnimationChange: (key: AnimationKey) => void;
  downbeatFlash: DownbeatFlash;
  onDownbeatFlashChange: (style: DownbeatFlash) => void;
  beatCounter: boolean;
  onBeatCounterChange: (on: boolean) => void;
  // False on Karaoke, which shows the whole bar itself: the button is dimmed
  // and says why when tapped, and the saved setting is kept for the others.
  beatCounterAvailable: boolean;
  onBeatCounterUnavailable: () => void;
}

const animationItems = ANIMATION_OPTIONS.map(({ key, label }) => ({ value: key, label }));
const flashItems = DOWNBEAT_FLASH_OPTIONS.map(({ key, label }) => ({ value: key, label }));
const onOffItems = [
  { value: true, label: 'On' },
  { value: false, label: 'Off' },
];

function flashLabel(style: DownbeatFlash): string {
  return DOWNBEAT_FLASH_OPTIONS.find((o) => o.key === style)?.label ?? 'Off';
}

// The Animation Row (2026-09-29, replacing the animation area's corner
// buttons, chevron and page dots): Animation, Flash Downbeat and Beat Counter
// pickers directly above Click/Count/Sub, on the same 3-column grid and with
// the same button look (PatternControlsRow.css), in the animation area's
// Color (data-anim-hue; the generated palette scopes --accent-muted for it).
// The lists open downward, for a thumb. They read and write the same state
// as Settings > Animation and the V/F/A keys. The divider under the row is the
// page's, like the header line.
export function AnimControlsRow({
  animHue,
  look,
  animationKey,
  onAnimationChange,
  downbeatFlash,
  onDownbeatFlashChange,
  beatCounter,
  onBeatCounterChange,
  beatCounterAvailable,
  onBeatCounterUnavailable,
}: AnimControlsRowProps) {
  const animTitle = useShortcutTitle('Animation', 'animNext', 'animPrev');
  const flashTitle = useShortcutTitle('Flash Downbeat', 'flashNext');
  const counterTitle = useShortcutTitle('Beat Counter', 'beatCounter');

  const style = {
    '--anim-row-height': `${look.height}px`,
    '--anim-row-padding': `${look.padding}px`,
    '--anim-row-divider-spacing': `${look.dividerSpacing}px`,
  } as CSSProperties;

  const counterFace = (
    <>
      <span className="pattern-controls__label">
        <span className="anim-controls__counter-mark">#s</span> {beatCounter ? 'On' : 'Off'}
      </span>
      <ChevronDownIcon className="pattern-controls__chevron" />
    </>
  );

  return (
    <div className="anim-controls" style={style} data-divider={look.divider || undefined}>
      <div className="pattern-controls anim-controls__row" data-anim-hue={animHue}>
        <div className="pattern-controls__col">
          <InlinePicker
            openDown
            triggerClassName="pattern-controls__btn"
            triggerTitle={animTitle}
            triggerContent={
              <>
                <span className="pattern-controls__label">{animationLabel(animationKey)}</span>
                <ChevronDownIcon className="pattern-controls__chevron" />
              </>
            }
          >
            <SelectList items={animationItems} selected={animationKey} onSelect={onAnimationChange} />
          </InlinePicker>
        </div>

        <div className="pattern-controls__col">
          <InlinePicker
            openDown
            triggerClassName="pattern-controls__btn"
            triggerTitle={flashTitle}
            triggerContent={
              <>
                <FlashIcon className="anim-controls__flash-icon" off={downbeatFlash === 'off'} />
                <span className="pattern-controls__label">{flashLabel(downbeatFlash)}</span>
                <ChevronDownIcon className="pattern-controls__chevron" />
              </>
            }
          >
            <SelectList items={flashItems} selected={downbeatFlash} onSelect={onDownbeatFlashChange} />
          </InlinePicker>
        </div>

        <div className="pattern-controls__col">
          {beatCounterAvailable ? (
            <InlinePicker
              openDown
              triggerClassName="pattern-controls__btn"
              triggerTitle={counterTitle}
              triggerContent={counterFace}
            >
              <SelectList items={onOffItems} selected={beatCounter} onSelect={onBeatCounterChange} />
            </InlinePicker>
          ) : (
            <button
              type="button"
              className="pattern-controls__btn anim-controls__btn--unavailable"
              onClick={onBeatCounterUnavailable}
              aria-disabled="true"
              aria-label="Beat Counter (Karaoke already shows the count)"
              title={counterTitle}
            >
              {counterFace}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
