import { getAudioContext } from '../audio/audioEngine';
import { scheduleAmbientAfterSound } from '../audio/audioSession';
import { info } from './log';

// TEMPORARY (2026-10-17): the Dynamic Island investigation's Session Lab
// (the Debug Overlay's Session page). Not saved: a reload goes back to off.
// docs/dynamic-island-investigation.md, "Next step".

// Tap ping through output chain (2026-10-24): does Tap Tempo's ping bring
// up the Now Playing entry more often because it goes straight to the
// destination, while the metronome's clicks go through outputBus.ts? On, the
// ping takes the clicks' path (so Treble Reduction applies to it too).
let tapViaOutputBus = false;

export function isTapViaOutputBusEnabled(): boolean {
  return tapViaOutputBus;
}

export function setTapViaOutputBusEnabled(next: boolean): void {
  info(`[sessionLab] Tap ping through output chain -> ${next ? 'on' : 'off'}`);
  tapViaOutputBus = next;
}

// When the metronome last stopped (performance.now()), for the page's
// "since Stop" counter: the entry seemed to come back only on a Play within
// ~15s of the last sound.
let lastStopAt: number | null = null;

export function getLastStopAt(): number | null {
  return lastStopAt;
}

// Suspend after Stop: with it on, the context is suspended this long after
// each Stop, so every Play has to resume it (under ambient, with Resume under
// ambient on). Long enough for the last click's tail to ring out -- a playing
// sample is never stopped (CLAUDE.md, Click-Kits).
const SUSPEND_AFTER_STOP_MS = 1500;
let suspendAfterStop = false;
let suspendTimer: number | null = null;

export function isSuspendAfterStopEnabled(): boolean {
  return suspendAfterStop;
}

export function setSuspendAfterStopEnabled(next: boolean): void {
  info(`[sessionLab] Suspend after Stop -> ${next ? 'on' : 'off'}`);
  suspendAfterStop = next;
  if (!next) cancelSuspendAfterStop();
}

// useMetronomeEngine's stop().
export function noteMetronomeStopped(): void {
  lastStopAt = performance.now();
  scheduleAmbientAfterSound();
  if (!suspendAfterStop) return;
  cancelSuspendAfterStop();
  suspendTimer = window.setTimeout(() => {
    suspendTimer = null;
    const ctx = getAudioContext();
    if (ctx.state !== 'running') return;
    info(`[sessionLab] suspending ${SUSPEND_AFTER_STOP_MS}ms after Stop`);
    void ctx.suspend();
  }, SUSPEND_AFTER_STOP_MS);
}

// useMetronomeEngine's play(), first thing: a Play inside the wait keeps the
// context running.
export function cancelSuspendAfterStop(): void {
  if (suspendTimer === null) return;
  window.clearTimeout(suspendTimer);
  suspendTimer = null;
}
