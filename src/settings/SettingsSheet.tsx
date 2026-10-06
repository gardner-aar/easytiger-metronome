import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import { ChevronRightIcon, CheckIcon } from '../components/icons';
import {
  CLICK_ROLE_GAIN_MAX_DB,
  CLICK_ROLE_GAIN_MIN_DB,
  type ClickKitKey,
  type ClickRole,
  type ClickRoleGainsDb,
} from '../audio/clickKits';
import { useClickPreview } from '../audio/useClickPreview';
import { useSettingsKeyboardNav } from '../keyboard/useSettingsKeyboardNav';
import { checkForUpdate } from '../pwa/checkForUpdate';
import {
  DIAL_OUTER_START_RADIUS_MAX,
  DIAL_OUTER_START_RADIUS_MIN,
  NO_START_RADIUS_MAX,
  NO_START_RADIUS_MIN,
  TAP_EMA_ALPHA_RANGE,
} from '../persistence/appState';
import { LookSlider, LookToggle, SettingsPageShell } from './settingsParts';
import type { PersistedAppState } from '../persistence/appState';
import { BackupRestore } from './BackupRestore';
import { DarkenSlider } from './DarkenSlider';
import type { Theme } from './theme';
import {
  ALL_PALETTES,
  HUES,
  colorLabel,
  paletteKey,
  type ColorName,
  type Vividness,
} from './explorerPalettes';
import { clearLogBuffer, formatLogBufferForExport } from '../debug/log';
import { useLogBuffer } from '../mainScreen/useLogBuffer';
import { useShortcutTitle } from '../keyboard/shortcutHints';
import { KARAOKE_ITEM_GAP_RANGE, KARAOKE_WRAP_THRESHOLD_RANGE, type KaraokeLook } from '../animation/karaokeLook';
import './SettingsSheet.css';


const NO_START_RADIUS_STEP = 1;
const OUTER_START_RADIUS_STEP = 2;

const CLICK_ROLE_GAIN_STEP_DB = 0.5;

// Rows of Settings > Advanced > Audio, in playing order.
const CLICK_ROLE_ROWS: readonly { role: ClickRole; label: string }[] = [
  { role: 'accent', label: 'Accent (count 1)' },
  { role: 'beat', label: 'Beat' },
  { role: 'sub', label: 'Subdivision' },
];

function formatGainDb(db: number): string {
  return `${db > 0 ? '+' : ''}${db.toFixed(1)} dB`;
}

// How long the "Checked" confirmation stays up before the button reverts to
// its resting label -- a teacher glancing away for a phone call shouldn't
// come back to a stale "Checked just now" days later.
const UPDATE_CHECK_STATUS_DURATION_MS = 3000;

// Same idea as above, for the "Restored to defaults" confirmation.
const RESTORE_STATUS_DURATION_MS = 2000;

type UpdateCheckStatus = 'idle' | 'checking' | 'checked' | 'error';

const THEME_OPTIONS: readonly { key: Theme; label: string }[] = [
  { key: 'light', label: 'Light' },
  { key: 'dark', label: 'Dark' },
  { key: 'system', label: 'System' },
];

type SettingsPage =
  | 'root'
  | 'theme'
  | 'color'
  | 'advanced'
  // Settings > Advanced's drill-down groups, then the pages under them.
  | 'advDial'
  | 'advTap'
  | 'advAnimations'
  | 'advAudio'
  | 'advDebug'
  | 'advBackup'
  | 'keyboard'
  | 'infoLogs'
  | 'restoreDefaults';

// Settings > Advanced's drill-down groups, in display order.
const ADVANCED_GROUPS: readonly { page: SettingsPage; label: string }[] = [
  { page: 'advDial', label: 'BPM Dial' },
  { page: 'advTap', label: 'Tap Tempo' },
  { page: 'advAnimations', label: 'Animations' },
  { page: 'advAudio', label: 'Audio' },
  { page: 'advDebug', label: 'Debug' },
  { page: 'advBackup', label: 'Backup & Restore' },
];

interface SettingsSheetProps {
  onClose: () => void;
  // Sheet.tsx's header slot -- a real DOM node outside the sheet's own
  // scrollable content, that SettingsPageShell portals its header markup
  // into. See Sheet.tsx's own comment for why the header can't just live
  // in-flow (or sticky) inside the scrollable area.
  headerSlot: HTMLDivElement | null;
  // Whether the Sheet is actually open (for its keyboard navigation).
  isOpen: boolean;
  theme: Theme;
  onThemeChange: (theme: Theme) => void;
  // Settings > Color: a hue per area, and Soft or Rich for both.
  mainColor: ColorName;
  onMainColorChange: (color: ColorName) => void;
  animationColor: ColorName;
  onAnimationColorChange: (color: ColorName) => void;
  colorVividness: Vividness;
  onColorVividnessChange: (vividness: Vividness) => void;
  // Settings > Advanced > Tap Tempo > EMA Alpha (see tapTempo.ts).
  tapEmaAlpha: number;
  onTapEmaAlphaChange: (alpha: number) => void;
  noStartRadius: number;
  onNoStartRadiusChange: (radius: number) => void;
  dialOuterStartRadius: number;
  onDialOuterStartRadiusChange: (radius: number) => void;
  dialDebugOverlay: boolean;
  onDialDebugOverlayChange: (enabled: boolean) => void;
  queueDebugOverlay: boolean;
  volumeDebugOverlay: boolean;
  onVolumeDebugOverlayChange: (enabled: boolean) => void;
  onQueueDebugOverlayChange: (enabled: boolean) => void;
  karaokeLook: KaraokeLook;
  onKaraokeLookChange: (look: KaraokeLook) => void;
  // Everything persisted, for Advanced > Backup & Restore's export.
  persistedState: PersistedAppState;
  // Per-role level offsets for the sample Click Sounds (clickKits.ts) --
  // also applied to the Click Sound preview (the Sound sheet's, and the one
  // Advanced > Audio's Darken plays on release).
  clickRoleGainsDb: ClickRoleGainsDb;
  onClickRoleGainDbChange: (role: ClickRole, db: number) => void;
  // Advanced > Audio > Darken (-3 darkest .. 0 off, outputBus.ts). Releasing the
  // slider plays the current Click Sound's preview, only while stopped (while
  // playing the change is audible live).
  darken: number;
  onDarkenChange: (darken: number) => void;
  isPlaying: boolean;
  volume: number;
  clickKit: ClickKitKey;
  // Settings > Keyboard Shortcuts (docs/keyboard-shortcuts-spec.md).
  keyboardShortcuts: boolean;
  onKeyboardShortcutsChange: (on: boolean) => void;
  onOpenShortcutHelp: () => void;
  keyboardHints: boolean;
  onKeyboardHintsChange: (on: boolean) => void;
  // Settings > Advanced > Debug > "Console Debug Logging" (src/debug/log.ts) --
  // gates live console output for debug/info-level logs; info/error entries
  // are captured into the log buffer regardless of this flag (see Debug
  // Logs page below).
  consoleLoggingEnabled: boolean;
  onConsoleLoggingEnabledChange: (enabled: boolean) => void;
  onRestoreAdvancedDefaults: () => void;
  // Brings the one-time tips back (their shown-counts to 0) without touching
  // any other setting -- Advanced > Debug > Restore Tip Counters.
  onRestoreTipCounters: () => void;
}

function themeLabel(theme: Theme): string {
  return THEME_OPTIONS.find((o) => o.key === theme)?.label ?? 'System';
}

// Settings > Color's row value, in on-screen order (animation area first).
function colorSummary(main: ColorName, anim: ColorName, vividness: Vividness): string {
  const hues = main === anim ? colorLabel(main) : `${colorLabel(anim)} · ${colorLabel(main)}`;
  return `${hues}, ${vividness === 'rich' ? 'Rich' : 'Soft'}`;
}

// Settings > Color's two swatch rows, in on-screen order.
const COLOR_AREAS = [
  { key: 'anim', title: 'Animation Area' },
  { key: 'main', title: 'Main Area' },
] as const;

export function SettingsSheet({
  onClose,
  headerSlot,
  isOpen,
  theme,
  onThemeChange,
  mainColor,
  onMainColorChange,
  animationColor,
  onAnimationColorChange,
  colorVividness,
  onColorVividnessChange,
  tapEmaAlpha,
  onTapEmaAlphaChange,
  noStartRadius,
  onNoStartRadiusChange,
  dialOuterStartRadius,
  onDialOuterStartRadiusChange,
  dialDebugOverlay,
  onDialDebugOverlayChange,
  queueDebugOverlay,
  volumeDebugOverlay,
  onVolumeDebugOverlayChange,
  onQueueDebugOverlayChange,
  karaokeLook,
  onKaraokeLookChange,
  persistedState,
  clickRoleGainsDb,
  onClickRoleGainDbChange,
  darken,
  onDarkenChange,
  isPlaying,
  volume,
  clickKit,
  keyboardShortcuts,
  onKeyboardShortcutsChange,
  onOpenShortcutHelp,
  keyboardHints,
  onKeyboardHintsChange,
  consoleLoggingEnabled,
  onConsoleLoggingEnabledChange,
  onRestoreAdvancedDefaults,
  onRestoreTipCounters,
}: SettingsSheetProps) {
  const [page, setPage] = useState<SettingsPage>('root');
  useSettingsKeyboardNav({ isOpen, page, headerSlot, onClose });
  const [updateCheckStatus, setUpdateCheckStatus] = useState<UpdateCheckStatus>('idle');
  const updateCheckTitle = useShortcutTitle('Check for updates', 'appUpdate');
  const [restoredJustNow, setRestoredJustNow] = useState(false);
  const [tipsRestoredJustNow, setTipsRestoredJustNow] = useState(false);

  useEffect(() => {
    if (updateCheckStatus !== 'checked' && updateCheckStatus !== 'error') return;
    const timer = setTimeout(() => setUpdateCheckStatus('idle'), UPDATE_CHECK_STATUS_DURATION_MS);
    return () => clearTimeout(timer);
  }, [updateCheckStatus]);

  useEffect(() => {
    if (!restoredJustNow) return;
    const timer = setTimeout(() => setRestoredJustNow(false), RESTORE_STATUS_DURATION_MS);
    return () => clearTimeout(timer);
  }, [restoredJustNow]);

  async function handleCheckForUpdate() {
    setUpdateCheckStatus('checking');
    try {
      await checkForUpdate();
      setUpdateCheckStatus('checked');
    } catch {
      setUpdateCheckStatus('error');
    }
  }

  useEffect(() => {
    if (!tipsRestoredJustNow) return;
    const timer = setTimeout(() => setTipsRestoredJustNow(false), RESTORE_STATUS_DURATION_MS);
    return () => clearTimeout(timer);
  }, [tipsRestoredJustNow]);

  function handleRestoreTipCounters() {
    onRestoreTipCounters();
    setTipsRestoredJustNow(true);
  }

  function handleRestoreDefaults() {
    onRestoreAdvancedDefaults();
    setRestoredJustNow(true);
  }

  // Only polls while the Info Logs page is actually open -- same
  // enabled-gated pattern as useQueueLog.ts's Queue Debug Overlay. Named
  // "Info Logs" (not "Debug Logs") because it only ever shows info/error
  // entries -- debug-level tracing is console-only, never captured here
  // (see src/debug/log.ts).
  const logEntries = useLogBuffer(page === 'infoLogs');

  const preview = useClickPreview(volume, clickRoleGainsDb, isOpen && page === 'root');

  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'error'>('idle');

  useEffect(() => {
    if (copyStatus === 'idle') return;
    const timer = setTimeout(() => setCopyStatus('idle'), RESTORE_STATUS_DURATION_MS);
    return () => clearTimeout(timer);
  }, [copyStatus]);

  async function handleCopyLogs() {
    try {
      await navigator.clipboard.writeText(formatLogBufferForExport());
      setCopyStatus('copied');
    } catch {
      // Clipboard API can fail (permissions, insecure context) -- the
      // read-only textarea itself is still manually selectable/copyable,
      // so this isn't a dead end, just a worse one.
      setCopyStatus('error');
    }
  }

  if (page === 'theme') {
    return (
      <SettingsPageShell title="Theme" onBack={() => setPage('root')} onDone={onClose} headerSlot={headerSlot}>
        <ul className="settings-list">
          {THEME_OPTIONS.map(({ key, label }) => (
            <li key={key}>
              <button type="button" className="settings-row" onClick={() => onThemeChange(key)}>
                <span>{label}</span>
                {theme === key && <CheckIcon className="settings-row__check" />}
              </button>
            </li>
          ))}
        </ul>
      </SettingsPageShell>
    );
  }

  if (page === 'color') {
    const picks = { anim: [animationColor, onAnimationColorChange], main: [mainColor, onMainColorChange] } as const;
    return (
      <SettingsPageShell title="Color" onBack={() => setPage('root')} onDone={onClose} headerSlot={headerSlot}>
        <LookToggle
          label="Rich Colors"
          on={colorVividness === 'rich'}
          onChange={(on) => onColorVividnessChange(on ? 'rich' : 'soft')}
        />
        <p className="settings-hint">On: deeper, more colorful. Off: Soft, paler and gentler. Applies to both areas.</p>
        {COLOR_AREAS.map(({ key, title }) => {
          const [selected, onPick] = picks[key];
          return (
            <div key={key} className="settings-swatches">
              <h3 className="settings-swatches__title">
                {title}: <span className="settings-swatches__name">{colorLabel(selected)}</span>
              </h3>
              <div className="settings-swatches__grid" data-kbd-grid>
                {HUES.map(({ name, label }) => (
                  <button
                    key={name}
                    type="button"
                    className={selected === name ? 'settings-swatch settings-swatch--selected' : 'settings-swatch'}
                    style={{ '--swatch': ALL_PALETTES[paletteKey(name, colorVividness)].highlight } as CSSProperties}
                    title={label}
                    aria-label={`${title}: ${label}`}
                    aria-pressed={selected === name}
                    onClick={() => onPick(name)}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </SettingsPageShell>
    );
  }

  if (page === 'keyboard') {
    return (
      <SettingsPageShell title="Keyboard Shortcuts" onBack={() => setPage('root')} onDone={onClose} headerSlot={headerSlot}>
        <p className="settings-hint">
          For a computer or a tablet with a keyboard: Space plays and stops, the arrow keys change the tempo, and
          typing a number sets it. Press ? on the main screen to see them all.
        </p>
        <LookToggle label="Keyboard Shortcuts" on={keyboardShortcuts} onChange={onKeyboardShortcutsChange} />
        <LookToggle label="Show Hints" on={keyboardHints} onChange={onKeyboardHintsChange} />
        <p className="settings-hint">
          Hints are the &ldquo;?&rdquo; button in the main screen's top-left corner and the key names shown when you
          hover over a button. They only appear when a mouse, trackpad or keyboard has been used.
        </p>
        <ul className="settings-list">
          <li>
            <button type="button" className="settings-row" onClick={onOpenShortcutHelp}>
              <span>View Shortcuts</span>
              <ChevronRightIcon className="settings-row__chevron" />
            </button>
          </li>
        </ul>
      </SettingsPageShell>
    );
  }

  if (page === 'infoLogs') {
    return (
      <SettingsPageShell title="Info Logs" advanced onBack={() => setPage('advDebug')} onDone={onClose} headerSlot={headerSlot}>
        <p className="settings-info-logs__hint">
          Captures meaningful app events automatically, even with Console Debug Logging off. Copy and paste into an
          email or message when reporting a problem.
        </p>
        <textarea
          readOnly
          className="settings-info-logs__textarea"
          value={logEntries.length > 0 ? formatLogBufferForExport() : 'No log entries captured yet.'}
          aria-label="Captured info log entries"
        />
        <div className="settings-info-logs__actions">
          <button type="button" className="settings-restore__btn" onClick={handleCopyLogs}>
            Copy to Clipboard
          </button>
          <button type="button" className="settings-restore__btn" onClick={clearLogBuffer}>
            Clear Logs
          </button>
        </div>
        {copyStatus === 'copied' && <span className="settings-restore__status">Copied to clipboard</span>}
        {copyStatus === 'error' && (
          <span className="settings-restore__status">Couldn't copy -- select the text above manually</span>
        )}
      </SettingsPageShell>
    );
  }

  // Settings > Advanced is just a menu of groups; each group is its own
  // drill-down page below. Order here is the order shown.
  if (page === 'advanced') {
    return (
      <SettingsPageShell title="Advanced" advanced onBack={() => setPage('root')} onDone={onClose} headerSlot={headerSlot}>
        <ul className="settings-list">
          {ADVANCED_GROUPS.map(({ page: groupPage, label }) => (
            <li key={groupPage}>
              <button type="button" className="settings-row" onClick={() => setPage(groupPage)}>
                <span>{label}</span>
                <ChevronRightIcon className="settings-row__chevron" />
              </button>
            </li>
          ))}
        </ul>
      </SettingsPageShell>
    );
  }

  if (page === 'advDial') {
    return (
      <SettingsPageShell title="BPM Dial" advanced onBack={() => setPage('advanced')} onDone={onClose} headerSlot={headerSlot}>
        <p className="settings-hint">
          Touching the dial never changes the BPM by itself: dragging anywhere on it turns the thumb by as much as
          your finger turns, and a double-tap jumps to the nearest M.M. tick -- hold the second tap and drag to keep
          steering from there.
        </p>

        <div className="settings-slider-row">
          <div className="settings-slider-row__header">
            <span>No-Start Radius</span>
            <span className="settings-slider-row__value">{noStartRadius}px</span>
          </div>
          <div className="settings-slider-row__scale">
            <span>Off</span>
            <span>Larger</span>
          </div>
          <input
            type="range"
            min={NO_START_RADIUS_MIN}
            max={NO_START_RADIUS_MAX}
            step={NO_START_RADIUS_STEP}
            value={noStartRadius}
            onChange={(e) => onNoStartRadiusChange(Number(e.target.value))}
            className="settings-slider"
            aria-label="No-start radius"
          />
        </div>
        <p className="settings-hint">
          A double-tap whose second tap lands inside this circle (around Start/Stop) doesn't set the BPM, so a
          near-miss on Start/Stop can't change the tempo. A plain touch or drag starts anywhere.
        </p>

        <div className="settings-slider-row">
          <div className="settings-slider-row__header">
            <span>Outer Start Radius</span>
            <span className="settings-slider-row__value">{dialOuterStartRadius}px</span>
          </div>
          <div className="settings-slider-row__scale">
            <span>Ring only</span>
            <span>Wider</span>
          </div>
          <input
            type="range"
            min={DIAL_OUTER_START_RADIUS_MIN}
            max={DIAL_OUTER_START_RADIUS_MAX}
            step={OUTER_START_RADIUS_STEP}
            value={dialOuterStartRadius}
            onChange={(e) => onDialOuterStartRadiusChange(Number(e.target.value))}
            className="settings-slider"
            aria-label="Outer start radius"
          />
        </div>
        <p className="settings-hint">
          How far from the dial's center a touch can start steering it (the yellow dotted circle in Debug Drag Overlay).
          Start/Stop, - and +, the BPM number, the Sound pill, Tap and volume always win over a drag that starts under
          them.
        </p>
      </SettingsPageShell>
    );
  }

  if (page === 'advTap') {
    return (
      <SettingsPageShell title="Tap Tempo" advanced onBack={() => setPage('advanced')} onDone={onClose} headerSlot={headerSlot}>
        <p className="settings-hint">
          From the 4th tap, every tap sets the BPM from the gaps between your taps. A session ends when you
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
          The BPM follows an exponential moving average of every gap in the session: each new gap counts for this
          much, older ones fade out. Low is steadier; high follows each new tap more.
        </p>
      </SettingsPageShell>
    );
  }

  if (page === 'advAnimations') {
    return (
      <SettingsPageShell title="Animations" advanced onBack={() => setPage('advanced')} onDone={onClose} headerSlot={headerSlot}>
        <h3 className="settings-section-title">Bounce</h3>
        <LookSlider
          label="Item Gap"
          value={karaokeLook.itemGap}
          display={String(karaokeLook.itemGap)}
          range={KARAOKE_ITEM_GAP_RANGE}
          scale={['Tighter', 'Looser']}
          onChange={(itemGap) => onKaraokeLookChange({ ...karaokeLook, itemGap })}
        />
        <p className="settings-hint">
          The space between neighbouring boxes and syllables. Syllables are evenly spaced by the widest one the Sub
          has, so &ldquo;le li&rdquo; packs tighter than &ldquo;e &amp; ah&rdquo;. Tighter can fit more beats on a row;
          the rows are always whatever makes everything biggest.
        </p>
        <LookSlider
          label="Wrap-Around Distance"
          value={karaokeLook.wrapThreshold}
          display={
            karaokeLook.wrapThreshold === KARAOKE_WRAP_THRESHOLD_RANGE.max
              ? 'Never'
              : karaokeLook.wrapThreshold === KARAOKE_WRAP_THRESHOLD_RANGE.min
                ? 'Always'
                : `${karaokeLook.wrapThreshold}px`
          }
          range={KARAOKE_WRAP_THRESHOLD_RANGE}
          scale={['Always wrap', 'Always hop back']}
          onChange={(wrapThreshold) => onKaraokeLookChange({ ...karaokeLook, wrapThreshold })}
        />
        <p className="settings-hint">
          When the ball would have to hop back left farther than this, it keeps going right instead, off the edge, and
          comes in from the left onto its next spot, as if the screen wrapped round.
        </p>

      </SettingsPageShell>
    );
  }

  if (page === 'advBackup') {
    return (
      <SettingsPageShell title="Backup & Restore" advanced onBack={() => setPage('advanced')} onDone={onClose} headerSlot={headerSlot}>
        <BackupRestore current={persistedState} />
      </SettingsPageShell>
    );
  }

  if (page === 'advAudio') {
    return (
      <SettingsPageShell title="Audio" advanced onBack={() => setPage('advanced')} onDone={onClose} headerSlot={headerSlot}>
        {/* Tuning tool for balancing the sample Click Sounds by ear (see
            clickKits.ts). Applies live while the metronome is playing, and to
            the Click Sound picker's preview. Synth sounds are unaffected. */}
        {CLICK_ROLE_ROWS.map(({ role, label }) => (
          <div className="settings-slider-row" key={role}>
            <div className="settings-slider-row__header">
              <span>Click Level: {label}</span>
              <span className="settings-slider-row__value">{formatGainDb(clickRoleGainsDb[role])}</span>
            </div>
            <input
              type="range"
              min={CLICK_ROLE_GAIN_MIN_DB}
              max={CLICK_ROLE_GAIN_MAX_DB}
              step={CLICK_ROLE_GAIN_STEP_DB}
              value={clickRoleGainsDb[role]}
              onChange={(e) => onClickRoleGainDbChange(role, Number(e.target.value))}
              className="settings-slider"
              aria-label={`Click level, ${label}, sample Click Sounds`}
            />
          </div>
        ))}
        {/* The Filter: everything the metronome plays (clicks and drum grooves).
            In the Sound sheet until 2026-10-01, Settings' main page (Sound &
            EQ) until 2026-10-04. */}
        <DarkenSlider
          darken={darken}
          onChange={onDarkenChange}
          onRelease={() => {
            if (!isPlaying) void preview.start(clickKit);
          }}
        />
        <p className="settings-hint">
          Softens the high end of everything the metronome plays, if the sound is a little harsh on your speaker, room
          or headphones.
        </p>
      </SettingsPageShell>
    );
  }

  if (page === 'advDebug') {
    return (
      <SettingsPageShell title="Debug" advanced onBack={() => setPage('advanced')} onDone={onClose} headerSlot={headerSlot}>
        <div className="settings-toggle-row">
          <span className="settings-toggle-row__label">Debug Drag Overlay</span>
          <button
            type="button"
            className={
              dialDebugOverlay ? 'settings-toggle-pill settings-toggle-pill--on' : 'settings-toggle-pill'
            }
            onClick={() => onDialDebugOverlayChange(!dialDebugOverlay)}
            aria-pressed={dialDebugOverlay}
            aria-label="Toggle dial debug drag overlay"
          >
            <span className="settings-toggle-knob" />
          </button>
        </div>

        <div className="settings-toggle-row">
          <span className="settings-toggle-row__label">Queue Debug Overlay</span>
          <button
            type="button"
            className={
              queueDebugOverlay ? 'settings-toggle-pill settings-toggle-pill--on' : 'settings-toggle-pill'
            }
            onClick={() => onQueueDebugOverlayChange(!queueDebugOverlay)}
            aria-pressed={queueDebugOverlay}
            aria-label="Toggle transition queue debug overlay"
          >
            <span className="settings-toggle-knob" />
          </button>
        </div>

        <LookToggle label="Volume Debug Overlay" on={volumeDebugOverlay} onChange={onVolumeDebugOverlayChange} />
        <p className="settings-hint">
          Lists the volume slider&rsquo;s touch and pointer events at the top of the screen as they happen: timing,
          position along the slider, the value set, and why a double-tap did or didn&rsquo;t count.
        </p>

        <div className="settings-toggle-row">
          <span className="settings-toggle-row__label">Console Debug Logging</span>
          <button
            type="button"
            className={
              consoleLoggingEnabled ? 'settings-toggle-pill settings-toggle-pill--on' : 'settings-toggle-pill'
            }
            onClick={() => onConsoleLoggingEnabledChange(!consoleLoggingEnabled)}
            aria-pressed={consoleLoggingEnabled}
            aria-label="Toggle console debug logging"
          >
            <span className="settings-toggle-knob" />
          </button>
        </div>

        <div className="settings-restore">
          <button type="button" className="settings-restore__btn" onClick={handleRestoreTipCounters}>
            Restore Tip Counters
          </button>
          {tipsRestoredJustNow && <span className="settings-restore__status">Tips will show again</span>}
        </div>
        <p className="settings-hint">
          Shows the one-time tips again -- "Double-tap sets BPM", "Double-tap MM snap On" and the animation tap's
          "Started"/"Stopped" -- without changing any other setting.
        </p>

        <ul className="settings-list">
          <li>
            <button type="button" className="settings-row" onClick={() => setPage('infoLogs')}>
              <span>Info Logs</span>
              <ChevronRightIcon className="settings-row__chevron" />
            </button>
          </li>
          {/* One page down from here (not a button on this page) so it can't
              be hit by accident while poking at the debug toggles above. */}
          <li>
            <button type="button" className="settings-row" onClick={() => setPage('restoreDefaults')}>
              <span>Restore Defaults</span>
              <ChevronRightIcon className="settings-row__chevron" />
            </button>
          </li>
        </ul>
      </SettingsPageShell>
    );
  }

  if (page === 'restoreDefaults') {
    return (
      <SettingsPageShell title="Restore Defaults" advanced onBack={() => setPage('advDebug')} onDone={onClose} headerSlot={headerSlot}>
        <p className="settings-hint">
          Resets every Advanced setting to its default: the dial's touch radii, Tap Tempo's EMA Alpha, the Bounce
          animation's spacing, the click levels, Darken and the debug switches. Your BPM, volume, Sound and Visual choices, Keyboard Shortcuts, Theme and Color
          aren't changed.
        </p>
        <div className="settings-restore">
          <button type="button" className="settings-restore__btn" onClick={handleRestoreDefaults}>
            Restore Defaults
          </button>
          {restoredJustNow && <span className="settings-restore__status">Restored to defaults</span>}
        </div>
      </SettingsPageShell>
    );
  }

  return (
    <SettingsPageShell title="Settings" onDone={onClose} headerSlot={headerSlot}>
      <ul className="settings-list">
        <li>
          <button type="button" className="settings-row" onClick={() => setPage('theme')}>
            <span>Theme</span>
            <span className="settings-row__trailing">
              <span className="settings-row__value">{themeLabel(theme)}</span>
              <ChevronRightIcon className="settings-row__chevron" />
            </span>
          </button>
        </li>
        <li>
          <button type="button" className="settings-row" onClick={() => setPage('color')}>
            <span>Color</span>
            <span className="settings-row__trailing">
              <span className="settings-row__value">{colorSummary(mainColor, animationColor, colorVividness)}</span>
              <ChevronRightIcon className="settings-row__chevron" />
            </span>
          </button>
        </li>
        <li>
          <button type="button" className="settings-row" onClick={() => setPage('keyboard')}>
            <span>Keyboard Shortcuts</span>
            <span className="settings-row__trailing">
              <span className="settings-row__value">{keyboardShortcuts ? 'On' : 'Off'}</span>
              <ChevronRightIcon className="settings-row__chevron" />
            </span>
          </button>
        </li>
      </ul>

      <ul className="settings-list">
        <li>
          <button type="button" className="settings-row" onClick={() => setPage('advanced')}>
            <span>Advanced</span>
            <ChevronRightIcon className="settings-row__chevron" />
          </button>
        </li>
      </ul>

      <div className="settings-update">
        <button
          type="button"
          className="settings-update__btn"
          onClick={handleCheckForUpdate}
          disabled={updateCheckStatus === 'checking'}
          title={updateCheckTitle}
        >
          {updateCheckStatus === 'checking' ? 'Checking…' : 'Check for Updates'}
        </button>
        {updateCheckStatus === 'checked' && (
          <span className="settings-update__status">Checked -- new version will appear above if found</span>
        )}
        {updateCheckStatus === 'error' && <span className="settings-update__status">Couldn't check -- try again</span>}
      </div>

      <p className="settings-version">Build {__BUILD_SHA__}</p>
    </SettingsPageShell>
  );
}
