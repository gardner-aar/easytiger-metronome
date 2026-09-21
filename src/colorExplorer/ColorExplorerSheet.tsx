import { useState } from 'react';
import { CheckIcon } from '../components/icons';
import { SettingsPageShell } from '../settings/SettingsSheet';
import { ALL_KEYS, ALL_PALETTES, paletteLabel, type PaletteKey } from '../settings/explorerPalettes';
import type { Theme } from '../settings/theme';
import { effectivePool, progress } from './deck';
import { comboKey, MATCHED_PER_MODE, type DeckKind, type DeckPool } from './explorerState';
import { VOTE_EMOJI } from './voteEmoji';
import type { ColorExplorer } from './useColorExplorer';
import './ColorExplorer.css';

interface SegmentedProps<T extends string> {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
  disabled?: boolean;
}

function Segmented<T extends string>({ label, value, options, onChange, disabled }: SegmentedProps<T>) {
  return (
    <div className="cx-field">
      <span className="cx-field__label">{label}</span>
      <div className="cx-seg" role="group" aria-label={label}>
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            className={o.value === value ? 'cx-seg__btn cx-seg__btn--on' : 'cx-seg__btn'}
            onClick={() => onChange(o.value)}
            aria-pressed={o.value === value}
            disabled={disabled}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

const THEME_CHOICES: readonly { value: Theme; label: string }[] = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'System' },
];
const KIND_CHOICES: readonly { value: DeckKind; label: string }[] = [
  { value: 'matched', label: 'Same on both' },
  { value: 'mixed', label: 'Different on each' },
];
const POOL_CHOICES: readonly { value: DeckPool; label: string }[] = [
  { value: 'all', label: 'All colors' },
  { value: 'liked', label: 'My 👍 and 😐' },
];

type Status = 'shared' | 'copied' | 'failed' | null;

interface SheetProps {
  explorer: ColorExplorer;
  headerSlot: HTMLDivElement | null;
  // The Color settings the tester is actually running (not the preview), as
  // `main|animation|Theme`: sent with the votes, since what they keep is the
  // strongest signal.
  using: string;
  onUse: () => void;
  onExit: () => void;
  onClose: () => void;
}

export function ColorExplorerSheet({ explorer, headerSlot, using, onUse, onExit, onClose }: SheetProps) {
  const { state, mode, current } = explorer;
  const [openList, setOpenList] = useState<'main' | 'anim' | null>(null);
  const [status, setStatus] = useState<Status>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  if (!current) return null;

  const stats = progress(state, mode);
  const likedActive = effectivePool(state, mode).length < ALL_KEYS.length;
  const noLikedYet = state.pool === 'liked' && !likedActive;
  const anyLock = state.lockMain || state.lockAnim;

  async function copyText(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setStatus('copied');
    } catch {
      setStatus('failed');
    }
  }

  // Built and handed to the share sheet inside the tap itself: iOS only allows
  // navigator.share() from a user gesture.
  async function handleShare() {
    const text = explorer.exportText({ build: __BUILD_SHA__, userAgent: navigator.userAgent, using });
    if (typeof navigator.share !== 'function') {
      await copyText(text);
      return;
    }
    try {
      await navigator.share({ title: 'Metronome color votes', text });
      setStatus('shared');
    } catch (err) {
      // Dismissing the share sheet is not an error.
      if (err instanceof DOMException && err.name === 'AbortError') return;
      await copyText(text);
    }
  }

  function handleCopy() {
    void copyText(explorer.exportText({ build: __BUILD_SHA__, userAgent: navigator.userAgent, using }));
  }

  function handleReset() {
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    explorer.resetVotes();
    setConfirmReset(false);
  }

  function renderList(which: 'main' | 'anim') {
    const selected = which === 'main' ? current!.main : current!.anim;
    const pick = which === 'main' ? explorer.setMain : explorer.setAnim;
    return (
      <ul className="settings-list cx-list">
        {which === 'anim' && (
          <li>
            <button type="button" className="settings-row" onClick={explorer.matchAnimToMain}>
              <span>Same as Main</span>
              {current!.anim === current!.main && <CheckIcon className="settings-row__check" />}
            </button>
          </li>
        )}
        {ALL_KEYS.map((key: PaletteKey) => {
          // The verdict on this palette shown on BOTH areas, in this mode.
          const v = state.votes[comboKey({ main: key, anim: key }, mode)];
          return (
            <li key={key}>
              <button type="button" className="settings-row" onClick={() => pick(key)}>
                <span className="settings-row__leading">
                  <span
                    className="settings-row__swatch"
                    style={{ background: ALL_PALETTES[key].highlight }}
                    aria-hidden="true"
                  />
                  {paletteLabel(key)}
                </span>
                <span className="settings-row__trailing">
                  {v && <span aria-label={`voted ${v} when on both areas`}>{VOTE_EMOJI[v]}</span>}
                  {selected === key && <CheckIcon className="settings-row__check" />}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <SettingsPageShell title="Color Explorer" onDone={onClose} headerSlot={headerSlot}>
      <p className="settings-hint">
        Votes are for exactly what's on screen: Main + Animation palette, in Light or Dark. Every combination shown
        passes the app's readability rules (text 4.5:1, icons 3:1) in both Light and Dark.
      </p>

      <Segmented label="Light or Dark" value={explorer.themePick} options={THEME_CHOICES} onChange={explorer.setThemePick} />
      <Segmented label="Show" value={state.kind} options={KIND_CHOICES} onChange={explorer.setKind} disabled={anyLock} />
      <Segmented label="Draw from" value={state.pool} options={POOL_CHOICES} onChange={explorer.setPool} />
      {(anyLock || noLikedYet) && (
        <p className="settings-hint">
          {anyLock && 'A locked side stays put while the other one shuffles. '}
          {noLikedYet && 'Give at least two palettes a 👍 or 😐 (Show: Same on both) to draw from them; until then it uses all colors.'}
        </p>
      )}

      <div className="settings-toggle-row">
        <span className="settings-toggle-row__label">Next after voting</span>
        <button
          type="button"
          className={state.autoAdvance ? 'settings-toggle-pill settings-toggle-pill--on' : 'settings-toggle-pill'}
          onClick={() => explorer.setAutoAdvance(!state.autoAdvance)}
          aria-pressed={state.autoAdvance}
          aria-label="Move to the next combination after voting"
        >
          <span className="settings-toggle-knob" />
        </button>
      </div>

      <p className="settings-hint">
        {stats.voted} vote{stats.voted === 1 ? '' : 's'} so far ({VOTE_EMOJI.up} {stats.up} · {VOTE_EMOJI.meh} {stats.meh} · {VOTE_EMOJI.down}{' '}
        {stats.down}). Same-on-both in {mode === 'light' ? 'Light' : 'Dark'}: {stats.matchedInMode} of {MATCHED_PER_MODE}.
      </p>

      <div className="cx-actions">
        <button type="button" className="cx-primary" onClick={onUse}>
          Use this combination
        </button>
        <p className="settings-hint">Keeps {paletteLabel(current.main)} + {paletteLabel(current.anim)} as your Color and Animation Color.</p>
      </div>

      <div className="cx-field">
        <button type="button" className="cx-disclose" onClick={() => setOpenList(openList === 'main' ? null : 'main')} aria-expanded={openList === 'main'}>
          <span>Main area: {paletteLabel(current.main)}</span>
          <span>{openList === 'main' ? '▾' : '▸'}</span>
        </button>
        {openList === 'main' && renderList('main')}
      </div>
      <div className="cx-field">
        <button type="button" className="cx-disclose" onClick={() => setOpenList(openList === 'anim' ? null : 'anim')} aria-expanded={openList === 'anim'}>
          <span>Animation area: {paletteLabel(current.anim)}</span>
          <span>{openList === 'anim' ? '▾' : '▸'}</span>
        </button>
        {openList === 'anim' && renderList('anim')}
      </div>

      <div className="settings-restore">
        <button type="button" className="settings-restore__btn" onClick={handleShare}>
          Share votes…
        </button>
        <button type="button" className="settings-restore__btn" onClick={handleCopy}>
          Copy votes
        </button>
        {status && (
          <span className="settings-restore__status">
            {status === 'shared' && 'Shared'}
            {status === 'copied' && 'Copied to clipboard'}
            {status === 'failed' && 'Could not share or copy'}
          </span>
        )}
        <button type="button" className="settings-restore__btn" onClick={handleReset} disabled={stats.voted === 0 && !confirmReset}>
          {confirmReset ? `Tap again to erase ${stats.voted} vote${stats.voted === 1 ? '' : 's'}` : 'Reset votes'}
        </button>
        <button type="button" className="settings-restore__btn" onClick={onExit}>
          Close explorer (back to my colors)
        </button>
      </div>
    </SettingsPageShell>
  );
}
