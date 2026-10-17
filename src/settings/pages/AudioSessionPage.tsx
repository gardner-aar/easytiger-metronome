import { useState } from 'react';
import { CheckIcon } from '../../components/icons';
import {
  AUDIO_SESSION_TYPES,
  getAudioSessionType,
  isAmbientResumeEnabled,
  isAudioSessionSupported,
  setAmbientResumeEnabled,
  setAudioSessionType,
} from '../../audio/audioSession';
import {
  getNotchResetMode,
  getNowPlayingMode,
  MEDIA_SESSION_ENABLED,
  NOTCH_RESET_MODES,
  NOW_PLAYING_MODES,
  setNotchResetMode,
  setNowPlayingMode,
  type NotchResetMode,
  type NowPlayingMode,
} from '../../pwa/mediaSession';
import { SettingsPageShell } from '../settingsParts';
import type { PageProps } from './types';

const NOW_PLAYING_LABELS: Record<NowPlayingMode, string> = {
  on: 'On (tiger + BPM)',
  stopped: 'Only while playing',
  off: 'Off (none set)',
};

const NOTCH_RESET_LABELS: Record<NotchResetMode, string> = {
  none: 'None',
  afterStart: '1s after Play starts',
  onStop: 'On Stop',
};

// Device test (2026-10-15): which navigator.audioSession.type lets the click
// play through the silent switch, and which still mixes with Spotify? Not
// saved -- a reload goes back to the app's default (DEFAULT_AUDIO_SESSION_TYPE).
// Each change is in Info Logs ([audioSession]).
export function AudioSessionPage({ headerSlot, onBack, onDone }: PageProps) {
  const supported = isAudioSessionSupported();
  const [current, setCurrent] = useState(getAudioSessionType);
  const [nowPlaying, setNowPlaying] = useState(getNowPlayingMode);
  const [notchReset, setNotchReset] = useState(getNotchResetMode);
  const [ambientResume, setAmbientResume] = useState(isAmbientResumeEnabled);

  function chooseAmbientResume(next: boolean) {
    setAmbientResumeEnabled(next);
    setAmbientResume(next);
  }

  function chooseNotchReset(mode: NotchResetMode) {
    setNotchResetMode(mode);
    setNotchReset(mode);
  }

  function chooseNowPlaying(mode: NowPlayingMode) {
    setNowPlayingMode(mode);
    setNowPlaying(mode);
  }

  return (
    <SettingsPageShell title="Audio Session" advanced onBack={onBack} onDone={onDone} headerSlot={headerSlot}>
      {supported ? (
        <ul className="settings-list">
          {AUDIO_SESSION_TYPES.map((type) => (
            <li key={type}>
              <button type="button" className="settings-row" onClick={() => setCurrent(setAudioSessionType(type))}>
                <span>{type}</span>
                {current === type && <CheckIcon className="settings-row__check" />}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="settings-hint">This browser has no navigator.audioSession (Safari 17+ only).</p>
      )}
      <p className="settings-hint">
        Test only, not saved: a reload goes back to playback (the default). playback: plays with the silent switch on,
        but stops (or is stopped by) Spotify. auto / ambient: mixes with other apps, silent switch mutes. Current type:{' '}
        {current ?? 'n/a'}.
      </p>

      <h3 className="settings-section-title">Resume under ambient</h3>
      <ul className="settings-list">
        {[false, true].map((on) => (
          <li key={String(on)}>
            <button type="button" className="settings-row" onClick={() => chooseAmbientResume(on)}>
              <span>{on ? 'On' : 'Off'}</span>
              {ambientResume === on && <CheckIcon className="settings-row__check" />}
            </button>
          </li>
        ))}
      </ul>
      <p className="settings-hint">
        Test only, not saved (a reload goes back to Off): each resume of the audio starts under ambient, then switches
        to playback once it's running. Does the tiger stay away, and is the first click heard in Silent mode?
      </p>

      <h3 className="settings-section-title">Now Playing Info</h3>
      {MEDIA_SESSION_ENABLED ? (
        <>
      <ul className="settings-list">
        {NOW_PLAYING_MODES.map((mode) => (
          <li key={mode}>
            <button type="button" className="settings-row" onClick={() => chooseNowPlaying(mode)}>
              <span>{NOW_PLAYING_LABELS[mode]}</span>
              {nowPlaying === mode && <CheckIcon className="settings-row__check" />}
            </button>
          </li>
        ))}
      </ul>
      <p className="settings-hint">
        Test only, not saved: what the Notch / Lock Screen shows. A reload goes back to Off. Change it while stopped, then press Play. Each change
        is in Info Logs ([mediaSession]).
      </p>
        </>
      ) : (
        <p className="settings-hint">Media Session turned off for debugging (MEDIA_SESSION_ENABLED in mediaSession.ts).</p>
      )}

      <h3 className="settings-section-title">Notch Reset</h3>
      <ul className="settings-list">
        {NOTCH_RESET_MODES.map((mode) => (
          <li key={mode}>
            <button type="button" className="settings-row" onClick={() => chooseNotchReset(mode)}>
              <span>{NOTCH_RESET_LABELS[mode]}</span>
              {notchReset === mode && <CheckIcon className="settings-row__check" />}
            </button>
          </li>
        ))}
      </ul>
      <p className="settings-hint">
        Test only, not saved (a reload goes back to None): switches to ambient, then back to playback 1s later, by
        itself. While it's ambient, Silent mode mutes the click.
      </p>
    </SettingsPageShell>
  );
}
