import type { Theme } from '../settings/theme';
import { ALL_PALETTES, paletteLabel, type PaletteKey } from '../settings/explorerPalettes';
import { ChevronLeftIcon, ChevronRightIcon } from '../components/icons';
import type { ColorExplorer } from './useColorExplorer';
import type { Vote } from './explorerState';
import { VOTE_EMOJI } from './voteEmoji';
import './ColorExplorer.css';

const VOTES: readonly { vote: Vote; label: string }[] = [
  { vote: 'down', label: 'Dislike' },
  { vote: 'meh', label: 'Neutral' },
  { vote: 'up', label: 'Like' },
];

// Cycles System -> Light -> Dark. System shows which one it resolves to.
const NEXT_THEME: Record<Theme, Theme> = { system: 'light', light: 'dark', dark: 'system' };

function themeButtonLabel(themePick: Theme, resolved: 'light' | 'dark'): string {
  if (themePick === 'light') return '☀ Light';
  if (themePick === 'dark') return '☾ Dark';
  return `Auto ${resolved === 'dark' ? '☾' : '☀'}`;
}

interface ChipProps {
  area: string;
  palette: PaletteKey;
  locked: boolean;
  onLockChange: (locked: boolean) => void;
  onOpen: () => void;
}

function Chip({ area, palette, locked, onLockChange, onOpen }: ChipProps) {
  return (
    <div className={locked ? 'cx-chip cx-chip--locked' : 'cx-chip'}>
      <button type="button" className="cx-chip__body" onClick={onOpen} aria-label={`${area}: ${paletteLabel(palette)}. Choose`}>
        <span className="cx-chip__swatch" style={{ background: ALL_PALETTES[palette].highlight }} aria-hidden="true" />
        <span className="cx-chip__text">
          <span className="cx-chip__area">{area}</span>
          <span className="cx-chip__name">{paletteLabel(palette)}</span>
        </span>
      </button>
      <button
        type="button"
        className="cx-chip__lock"
        onClick={() => onLockChange(!locked)}
        aria-pressed={locked}
        aria-label={`Lock ${area} palette while shuffling`}
      >
        {locked ? '🔒' : '🔓'}
      </button>
    </div>
  );
}

interface StripProps {
  explorer: ColorExplorer;
  onOpenSheet: () => void;
}

// The Color Explorer's always-on controls, laid over the bottom of the live app
// so the palette under test stays visible while the metronome runs. Coloured
// with the inverse tokens (as the toasts are) so it is readable in whichever
// palette is being previewed, without being judged as part of it.
export function ColorExplorerStrip({ explorer, onOpenSheet }: StripProps) {
  const { current, state, mode, themePick, currentVote, exhausted } = explorer;
  if (!current) return null;

  return (
    <div className="cx-strip" role="region" aria-label="Color Explorer">
      <div className="cx-strip__chips">
        <Chip area="Main" palette={current.main} locked={state.lockMain} onLockChange={explorer.setLockMain} onOpen={onOpenSheet} />
        <Chip area="Animation" palette={current.anim} locked={state.lockAnim} onLockChange={explorer.setLockAnim} onOpen={onOpenSheet} />
        <button type="button" className="cx-strip__btn cx-strip__more" onClick={onOpenSheet} aria-label="Color Explorer options">
          ⋯
        </button>
      </div>

      {exhausted && (
        <p className="cx-strip__note">
          Nothing left to show with these settings. Unlock a side, change what to show, or open ⋯.
        </p>
      )}

      <div className="cx-strip__actions">
        <button
          type="button"
          className="cx-strip__btn"
          onClick={explorer.back}
          disabled={!explorer.canBack}
          aria-label="Previous"
        >
          <ChevronLeftIcon className="cx-strip__icon" />
        </button>
        {VOTES.map(({ vote, label }) => (
          <button
            key={vote}
            type="button"
            className={currentVote === vote ? 'cx-strip__btn cx-strip__vote cx-strip__btn--on' : 'cx-strip__btn cx-strip__vote'}
            onClick={() => explorer.vote(vote)}
            aria-pressed={currentVote === vote}
            aria-label={label}
          >
            {VOTE_EMOJI[vote]}
          </button>
        ))}
        <button type="button" className="cx-strip__btn" onClick={explorer.next} aria-label="Next">
          <ChevronRightIcon className="cx-strip__icon" />
        </button>
        <button
          type="button"
          className="cx-strip__btn cx-strip__theme"
          onClick={() => explorer.setThemePick(NEXT_THEME[themePick])}
          aria-label="Light, Dark or Auto"
        >
          {themeButtonLabel(themePick, mode)}
        </button>
      </div>
    </div>
  );
}
