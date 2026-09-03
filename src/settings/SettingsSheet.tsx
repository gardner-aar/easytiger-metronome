import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { BackArrowIcon, ChevronRightIcon, CheckIcon, SpeakerIcon, SpeakerMutedIcon } from '../components/icons';
import { checkForUpdate } from '../pwa/checkForUpdate';
import {
  DEAD_ZONE_RADIUS_MAX,
  DEAD_ZONE_RADIUS_MIN,
  DIAL_CUTOUT_MAX,
  DIAL_CUTOUT_MIN,
  TAP_REJECT_RADIUS_MAX,
  TAP_REJECT_RADIUS_MIN,
} from '../persistence/appState';
import type { Theme } from './theme';
import './SettingsSheet.css';

const TAP_TEMPO_ALPHA_MIN = 0.1;
const TAP_TEMPO_ALPHA_MAX = 0.9;
const TAP_TEMPO_ALPHA_STEP = 0.05;

const SPACING_MIN = 0;
const SPACING_MAX = 1;
const SPACING_STEP = 0.01;

const CUTOUT_STEP = 0.01;

const DEAD_ZONE_RADIUS_STEP = 1;
const TAP_REJECT_RADIUS_STEP = 1;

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

type SettingsPage = 'root' | 'theme' | 'advanced';

interface SettingsSheetProps {
  volume: number;
  onVolumeChange: (volume: number) => void;
  theme: Theme;
  onThemeChange: (theme: Theme) => void;
  dialTapSnapsToMM: boolean;
  onDialTapSnapsToMMChange: (enabled: boolean) => void;
  tapTempoAlpha: number;
  onTapTempoAlphaChange: (alpha: number) => void;
  dialTickSpacing: number;
  onDialTickSpacingChange: (spacing: number) => void;
  mmLabelSpacing: number;
  onMmLabelSpacingChange: (spacing: number) => void;
  dialCutoutPercent: number;
  onDialCutoutPercentChange: (percent: number) => void;
  deadZoneRadius: number;
  onDeadZoneRadiusChange: (radius: number) => void;
  tapRejectRadius: number;
  onTapRejectRadiusChange: (radius: number) => void;
  dialDebugOverlay: boolean;
  onDialDebugOverlayChange: (enabled: boolean) => void;
  showPendulumArc: boolean;
  onShowPendulumArcChange: (enabled: boolean) => void;
  pendulumArcWidth: number;
  onPendulumArcWidthChange: (width: number) => void;
  pendulumStopFallbackThreshold: number;
  onPendulumStopFallbackThresholdChange: (threshold: number) => void;
  onRestoreAdvancedDefaults: () => void;
}

function themeLabel(theme: Theme): string {
  return THEME_OPTIONS.find((o) => o.key === theme)?.label ?? 'System';
}

export function SettingsSheet({
  volume,
  onVolumeChange,
  theme,
  onThemeChange,
  dialTapSnapsToMM,
  onDialTapSnapsToMMChange,
  tapTempoAlpha,
  onTapTempoAlphaChange,
  dialTickSpacing,
  onDialTickSpacingChange,
  mmLabelSpacing,
  onMmLabelSpacingChange,
  dialCutoutPercent,
  onDialCutoutPercentChange,
  deadZoneRadius,
  onDeadZoneRadiusChange,
  tapRejectRadius,
  onTapRejectRadiusChange,
  dialDebugOverlay,
  onDialDebugOverlayChange,
  showPendulumArc,
  onShowPendulumArcChange,
  pendulumArcWidth,
  onPendulumArcWidthChange,
  pendulumStopFallbackThreshold,
  onPendulumStopFallbackThresholdChange,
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

        <div className="settings-slider-row">
          <div className="settings-slider-row__header">
            <span>Center Dead Zone</span>
            <span className="settings-slider-row__value">{deadZoneRadius}px</span>
          </div>
          <div className="settings-slider-row__scale">
            <span>Off</span>
            <span>Larger</span>
          </div>
          <input
            type="range"
            min={DEAD_ZONE_RADIUS_MIN}
            max={DEAD_ZONE_RADIUS_MAX}
            step={DEAD_ZONE_RADIUS_STEP}
            value={deadZoneRadius}
            onChange={(e) => onDeadZoneRadiusChange(Number(e.target.value))}
            className="settings-slider"
            aria-label="Center dead zone radius"
          />
        </div>

        <div className="settings-slider-row">
          <div className="settings-slider-row__header">
            <span>Tap Reject Radius</span>
            <span className="settings-slider-row__value">{tapRejectRadius}px</span>
          </div>
          <div className="settings-slider-row__scale">
            <span>Off</span>
            <span>Larger</span>
          </div>
          <input
            type="range"
            min={TAP_REJECT_RADIUS_MIN}
            max={TAP_REJECT_RADIUS_MAX}
            step={TAP_REJECT_RADIUS_STEP}
            value={tapRejectRadius}
            onChange={(e) => onTapRejectRadiusChange(Number(e.target.value))}
            className="settings-slider"
            aria-label="Tap reject radius"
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
        <li className="settings-row settings-row--volume">
          {volume === 0 ? (
            <SpeakerMutedIcon className="settings-row__speaker-icon" />
          ) : (
            <SpeakerIcon className="settings-row__speaker-icon" />
          )}
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={volume}
            onChange={(e) => onVolumeChange(Number(e.target.value))}
            className="settings-slider"
            aria-label="App volume"
          />
        </li>
        <li className="settings-row">
          <span>Dial tap-to-set snaps to MM</span>
          <button
            type="button"
            className={
              dialTapSnapsToMM ? 'settings-toggle-pill settings-toggle-pill--on' : 'settings-toggle-pill'
            }
            onClick={() => onDialTapSnapsToMMChange(!dialTapSnapsToMM)}
            aria-pressed={dialTapSnapsToMM}
            aria-label="Toggle dial tap-to-set snaps to MM"
          >
            <span className="settings-toggle-knob" />
          </button>
        </li>
        <li className="settings-row">
          <span>Show Pendulum Arc &amp; Ticks</span>
          <button
            type="button"
            className={
              showPendulumArc ? 'settings-toggle-pill settings-toggle-pill--on' : 'settings-toggle-pill'
            }
            onClick={() => onShowPendulumArcChange(!showPendulumArc)}
            aria-pressed={showPendulumArc}
            aria-label="Toggle pendulum arc and tick marks"
          >
            <span className="settings-toggle-knob" />
          </button>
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
