import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { BackArrowIcon, ChevronRightIcon, CheckIcon } from '../components/icons';
import type { ClickSoundType } from '../audio/clickSound';
import { CLICK_SOUND_TYPES } from '../clickConfig/options';
import { checkForUpdate } from '../pwa/checkForUpdate';
import {
  BEAT_BOX_SCALE_MAX,
  BEAT_BOX_SCALE_MIN,
  BPM_DIAL_FONT_SIZE_MAX,
  BPM_DIAL_FONT_SIZE_MIN,
  DIAL_CUTOUT_MAX,
  DIAL_CUTOUT_MIN,
  NO_START_RADIUS_MAX,
  NO_START_RADIUS_MIN,
  type StartStopSide,
} from '../persistence/appState';
import { HUE_OPTIONS, type HueTheme, type Theme } from './theme';
import { TEST_FONT_OPTIONS, testFontByKey } from './testFonts';
import './SettingsSheet.css';

const TAP_TEMPO_ALPHA_MIN = 0.1;
const TAP_TEMPO_ALPHA_MAX = 0.9;
const TAP_TEMPO_ALPHA_STEP = 0.05;

const SPACING_MIN = 0;
const SPACING_MAX = 1;
const SPACING_STEP = 0.01;

const CUTOUT_STEP = 0.01;

const NO_START_RADIUS_STEP = 1;

const BEAT_BOX_SCALE_STEP = 0.1;

const BPM_DIAL_FONT_SIZE_STEP = 1;

function formatPercent(fraction: number): string {
  return `${Math.round(fraction * 100)}%`;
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

// Left first, right second -- matches physical left-to-right reading order
// (and the pills' own screen position), not the setting's default value.
const START_STOP_SIDE_OPTIONS: readonly { key: StartStopSide; label: string }[] = [
  { key: 'left', label: 'Left' },
  { key: 'right', label: 'Right' },
];

type SettingsPage = 'root' | 'theme' | 'color' | 'advanced' | 'bpmFont';

interface SettingsSheetProps {
  clickSoundType: ClickSoundType;
  onClickSoundTypeChange: (soundType: ClickSoundType) => void;
  theme: Theme;
  onThemeChange: (theme: Theme) => void;
  hueTheme: HueTheme;
  onHueThemeChange: (hue: HueTheme) => void;
  tapTempoAlpha: number;
  onTapTempoAlphaChange: (alpha: number) => void;
  dialTickSpacing: number;
  onDialTickSpacingChange: (spacing: number) => void;
  mmLabelSpacing: number;
  onMmLabelSpacingChange: (spacing: number) => void;
  mmLabelOverride: string;
  onMmLabelOverrideChange: (value: string) => void;
  bpmSubticksEnabled: boolean;
  onBpmSubticksEnabledChange: (enabled: boolean) => void;
  dialCutoutPercent: number;
  onDialCutoutPercentChange: (percent: number) => void;
  noStartRadius: number;
  onNoStartRadiusChange: (radius: number) => void;
  dialDebugOverlay: boolean;
  onDialDebugOverlayChange: (enabled: boolean) => void;
  queueDebugOverlay: boolean;
  onQueueDebugOverlayChange: (enabled: boolean) => void;
  pendulumArcWidth: number;
  onPendulumArcWidthChange: (width: number) => void;
  pendulumStopFallbackThreshold: number;
  onPendulumStopFallbackThresholdChange: (threshold: number) => void;
  beatBoxScale: number;
  onBeatBoxScaleChange: (scale: number) => void;
  tapClickEnabled: boolean;
  onTapClickEnabledChange: (enabled: boolean) => void;
  startStopSide: StartStopSide;
  onStartStopSideChange: (side: StartStopSide) => void;
  bpmFontKey: string;
  onBpmFontKeyChange: (key: string) => void;
  bpmDialFontSize: number;
  onBpmDialFontSizeChange: (size: number) => void;
  onRestoreAdvancedDefaults: () => void;
}

function themeLabel(theme: Theme): string {
  return THEME_OPTIONS.find((o) => o.key === theme)?.label ?? 'System';
}

function hueLabel(hue: HueTheme): string {
  return HUE_OPTIONS.find((o) => o.key === hue)?.label ?? 'Apricot';
}

export function SettingsSheet({
  clickSoundType,
  onClickSoundTypeChange,
  theme,
  onThemeChange,
  hueTheme,
  onHueThemeChange,
  tapTempoAlpha,
  onTapTempoAlphaChange,
  dialTickSpacing,
  onDialTickSpacingChange,
  mmLabelSpacing,
  onMmLabelSpacingChange,
  mmLabelOverride,
  onMmLabelOverrideChange,
  bpmSubticksEnabled,
  onBpmSubticksEnabledChange,
  dialCutoutPercent,
  onDialCutoutPercentChange,
  noStartRadius,
  onNoStartRadiusChange,
  dialDebugOverlay,
  onDialDebugOverlayChange,
  queueDebugOverlay,
  onQueueDebugOverlayChange,
  pendulumArcWidth,
  onPendulumArcWidthChange,
  pendulumStopFallbackThreshold,
  onPendulumStopFallbackThresholdChange,
  beatBoxScale,
  onBeatBoxScaleChange,
  tapClickEnabled,
  onTapClickEnabledChange,
  startStopSide,
  onStartStopSideChange,
  bpmFontKey,
  onBpmFontKeyChange,
  bpmDialFontSize,
  onBpmDialFontSizeChange,
  onRestoreAdvancedDefaults,
}: SettingsSheetProps) {
  const [page, setPage] = useState<SettingsPage>('root');
  const [updateCheckStatus, setUpdateCheckStatus] = useState<UpdateCheckStatus>('idle');
  const [restoredJustNow, setRestoredJustNow] = useState(false);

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

  function handleRestoreDefaults() {
    onRestoreAdvancedDefaults();
    setRestoredJustNow(true);
  }

  if (page === 'theme') {
    return (
      <SettingsPageShell title="Theme" onBack={() => setPage('root')}>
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
    return (
      <SettingsPageShell title="Color" onBack={() => setPage('root')}>
        <ul className="settings-list">
          {HUE_OPTIONS.map(({ key, label, swatch }) => (
            <li key={key}>
              <button type="button" className="settings-row" onClick={() => onHueThemeChange(key)}>
                <span className="settings-row__leading">
                  <span className="settings-row__swatch" style={{ background: swatch }} aria-hidden="true" />
                  {label}
                </span>
                {hueTheme === key && <CheckIcon className="settings-row__check" />}
              </button>
            </li>
          ))}
        </ul>
      </SettingsPageShell>
    );
  }

  if (page === 'bpmFont') {
    return (
      <SettingsPageShell title="BPM Font" onBack={() => setPage('advanced')}>
        <ul className="settings-list">
          {TEST_FONT_OPTIONS.map(({ key, label, cssFamily }) => (
            <li key={key}>
              <button
                type="button"
                className="settings-row"
                style={{ fontFamily: cssFamily }}
                onClick={() => onBpmFontKeyChange(key)}
              >
                <span>{label}</span>
                {bpmFontKey === key && <CheckIcon className="settings-row__check" />}
              </button>
            </li>
          ))}
        </ul>
      </SettingsPageShell>
    );
  }

  if (page === 'advanced') {
    return (
      <SettingsPageShell title="Advanced" onBack={() => setPage('root')}>
        <div className="settings-slider-row">
          <div className="settings-slider-row__header">
            <span>Tap Tempo Alpha</span>
            <span className="settings-slider-row__value">{tapTempoAlpha.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={TAP_TEMPO_ALPHA_MIN}
            max={TAP_TEMPO_ALPHA_MAX}
            step={TAP_TEMPO_ALPHA_STEP}
            value={tapTempoAlpha}
            onChange={(e) => onTapTempoAlphaChange(Number(e.target.value))}
            className="settings-slider"
          />
        </div>

        <div className="settings-slider-row">
          <div className="settings-slider-row__header">
            <span>Dial Cutout</span>
            <span className="settings-slider-row__value">{formatPercent(dialCutoutPercent)}</span>
          </div>
          <div className="settings-slider-row__scale">
            <span>Full Circle</span>
            <span>Half Circle</span>
          </div>
          <input
            type="range"
            min={DIAL_CUTOUT_MIN}
            max={DIAL_CUTOUT_MAX}
            step={CUTOUT_STEP}
            value={dialCutoutPercent}
            onChange={(e) => onDialCutoutPercentChange(Number(e.target.value))}
            className="settings-slider"
            aria-label="Dial cutout size"
          />
        </div>

        <div className="settings-slider-row">
          <div className="settings-slider-row__header">
            <span>Dial Tick Spacing</span>
            <span className="settings-slider-row__value">{dialTickSpacing.toFixed(2)}</span>
          </div>
          <div className="settings-slider-row__scale">
            <span>Even BPM</span>
            <span>Even MM</span>
          </div>
          <input
            type="range"
            min={SPACING_MIN}
            max={SPACING_MAX}
            step={SPACING_STEP}
            value={dialTickSpacing}
            onChange={(e) => onDialTickSpacingChange(Number(e.target.value))}
            className="settings-slider"
            aria-label="Dial tick spacing"
          />
        </div>

        <div className="settings-toggle-row">
          <span className="settings-toggle-row__label">BPM Subticks (76-240)</span>
          <button
            type="button"
            className={
              bpmSubticksEnabled ? 'settings-toggle-pill settings-toggle-pill--on' : 'settings-toggle-pill'
            }
            onClick={() => onBpmSubticksEnabledChange(!bpmSubticksEnabled)}
            aria-pressed={bpmSubticksEnabled}
            aria-label="Toggle BPM subticks"
          >
            <span className="settings-toggle-knob" />
          </button>
        </div>

        <div className="settings-slider-row">
          <div className="settings-slider-row__header">
            <span>MM Label Spacing</span>
            <span className="settings-slider-row__value">{mmLabelSpacing.toFixed(2)}</span>
          </div>
          <div className="settings-slider-row__scale">
            <span>Even BPM</span>
            <span>Even MM</span>
          </div>
          <input
            type="range"
            min={SPACING_MIN}
            max={SPACING_MAX}
            step={SPACING_STEP}
            value={mmLabelSpacing}
            onChange={(e) => onMmLabelSpacingChange(Number(e.target.value))}
            className="settings-slider"
            aria-label="MM label spacing"
          />
        </div>

        <div className="settings-text-row">
          <span className="settings-text-row__label">MM Label Override</span>
          <input
            type="text"
            inputMode="numeric"
            placeholder="e.g. 60, 90, 120"
            value={mmLabelOverride}
            onChange={(e) => onMmLabelOverrideChange(e.target.value)}
            className="settings-text-input"
            aria-label="MM label override, comma-separated MM values"
          />
          <div className="settings-slider-row__scale">
            <span>Empty uses MM Label Spacing above</span>
          </div>
        </div>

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

        <div className="settings-slider-row">
          <div className="settings-slider-row__header">
            <span>Pendulum Arc Width</span>
            <span className="settings-slider-row__value">{formatPercent(pendulumArcWidth)}</span>
          </div>
          <div className="settings-slider-row__scale">
            <span>Narrow</span>
            <span>Wide</span>
          </div>
          <input
            type="range"
            min={SPACING_MIN}
            max={SPACING_MAX}
            step={SPACING_STEP}
            value={pendulumArcWidth}
            onChange={(e) => onPendulumArcWidthChange(Number(e.target.value))}
            className="settings-slider"
            aria-label="Pendulum arc width"
          />
        </div>

        <div className="settings-slider-row">
          <div className="settings-slider-row__header">
            <span>Stop Fall-Back Threshold</span>
            <span className="settings-slider-row__value">{formatPercent(pendulumStopFallbackThreshold)}</span>
          </div>
          <div className="settings-slider-row__scale">
            <span>Always Finish Swing</span>
            <span>Always Fall Back</span>
          </div>
          <input
            type="range"
            min={SPACING_MIN}
            max={SPACING_MAX}
            step={SPACING_STEP}
            value={pendulumStopFallbackThreshold}
            onChange={(e) => onPendulumStopFallbackThresholdChange(Number(e.target.value))}
            className="settings-slider"
            aria-label="Pendulum stop fall-back threshold"
          />
        </div>

        <div className="settings-slider-row">
          <div className="settings-slider-row__header">
            <span>Beat Box Scale</span>
            <span className="settings-slider-row__value">{beatBoxScale.toFixed(1)}</span>
          </div>
          <div className="settings-slider-row__scale">
            <span>Off (Count=4 size always)</span>
            <span>Larger per step down</span>
          </div>
          <input
            type="range"
            min={BEAT_BOX_SCALE_MIN}
            max={BEAT_BOX_SCALE_MAX}
            step={BEAT_BOX_SCALE_STEP}
            value={beatBoxScale}
            onChange={(e) => onBeatBoxScaleChange(Number(e.target.value))}
            className="settings-slider"
            aria-label="Box-Dots beat box scale"
          />
        </div>

        {/* Font-testing tool -- see testFonts.ts's own comment on why this
            row (and the whole picker) is meant to go away once a final
            font is chosen. */}
        <ul className="settings-list">
          <li>
            <button type="button" className="settings-row" onClick={() => setPage('bpmFont')}>
              <span>BPM Font</span>
              <span className="settings-row__trailing">
                <span className="settings-row__value">{testFontByKey(bpmFontKey).label}</span>
                <ChevronRightIcon className="settings-row__chevron" />
              </span>
            </button>
          </li>
        </ul>

        <div className="settings-slider-row">
          <div className="settings-slider-row__header">
            <span>BPM Dial Font Size</span>
            <span className="settings-slider-row__value">{bpmDialFontSize}px</span>
          </div>
          <input
            type="range"
            min={BPM_DIAL_FONT_SIZE_MIN}
            max={BPM_DIAL_FONT_SIZE_MAX}
            step={BPM_DIAL_FONT_SIZE_STEP}
            value={bpmDialFontSize}
            onChange={(e) => onBpmDialFontSizeChange(Number(e.target.value))}
            className="settings-slider"
            aria-label="BPM dial tick label font size"
          />
        </div>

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
    <div className="settings-page">
      <ul className="settings-list">
        <li className="settings-row settings-row--sound">
          <span className="settings-row__sound-label">Click Sound</span>
          <div className="settings-sound-row">
            {CLICK_SOUND_TYPES.map(({ key, label }) => (
              <button
                key={key}
                type="button"
                className={
                  clickSoundType === key ? 'settings-sound-pill settings-sound-pill--active' : 'settings-sound-pill'
                }
                onClick={() => onClickSoundTypeChange(key)}
              >
                {label}
              </button>
            ))}
          </div>
        </li>
        <li className="settings-row">
          <span>Tap Click</span>
          <button
            type="button"
            className={
              tapClickEnabled ? 'settings-toggle-pill settings-toggle-pill--on' : 'settings-toggle-pill'
            }
            onClick={() => onTapClickEnabledChange(!tapClickEnabled)}
            aria-pressed={tapClickEnabled}
            aria-label="Toggle tap tempo click sound"
          >
            <span className="settings-toggle-knob" />
          </button>
        </li>
        <li className="settings-row settings-row--sound">
          <span className="settings-row__sound-label">Start/Stop Location</span>
          <div className="settings-sound-row">
            {START_STOP_SIDE_OPTIONS.map(({ key, label }) => (
              <button
                key={key}
                type="button"
                className={
                  startStopSide === key ? 'settings-sound-pill settings-sound-pill--active' : 'settings-sound-pill'
                }
                onClick={() => onStartStopSideChange(key)}
              >
                {label}
              </button>
            ))}
          </div>
        </li>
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
              <span className="settings-row__value">{hueLabel(hueTheme)}</span>
              <ChevronRightIcon className="settings-row__chevron" />
            </span>
          </button>
        </li>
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
        >
          {updateCheckStatus === 'checking' ? 'Checking…' : 'Check for Updates'}
        </button>
        {updateCheckStatus === 'checked' && (
          <span className="settings-update__status">Checked -- new version will appear above if found</span>
        )}
        {updateCheckStatus === 'error' && <span className="settings-update__status">Couldn't check -- try again</span>}
      </div>

      <p className="settings-version">Build {__BUILD_SHA__}</p>
    </div>
  );
}

interface SettingsPageShellProps {
  title: string;
  onBack: () => void;
  children: ReactNode;
}

function SettingsPageShell({ title, onBack, children }: SettingsPageShellProps) {
  return (
    <div className="settings-page">
      <div className="settings-page__header">
        <button type="button" className="settings-page__back" onClick={onBack} aria-label="Back">
          <BackArrowIcon className="settings-page__back-icon" />
        </button>
        <span className="settings-page__title">{title}</span>
      </div>
      {children}
    </div>
  );
}
