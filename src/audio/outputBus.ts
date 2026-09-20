// The shared output chain every click and drum sound passes through on its way
// to the speakers, so a listener-facing Filter control (Settings > Click Sound)
// darkens the whole metronome at once:
//
//   sound -> input -> high shelf (cut only) -> destination
//
// The click sounds themselves are authored bright and clear; this exists for a
// speaker, room or pair of headphones where that is a little too harsh. It
// only ever cuts, never boosts, so it can't push a sound past what it peaks at
// unfiltered (measured -- see the note on DB_PER_UNIT).
//
// Not for Tap Tempo's ping, which deliberately bypasses this (it has to stay
// piercing and independent of everything else -- see playTapClick).
//
// Timing: this sits strictly downstream of each source's start(time), so the
// scheduler's sample-accurate timing is untouched. A feed-forward biquad adds
// no render-quantum delay -- only its phase response shifts the waveform by
// well under a millisecond, identically for every click. That is exactly why
// nothing with lookahead or a delay line (DynamicsCompressor, convolver,
// oversampled WaveShaper, DelayNode) may go in this chain.
//
// The nodes are built once per AudioContext and their parameters are only ever
// nudged, never rebuilt, so moving the slider costs one AudioParam update.

// The slider's value: 0 = off (the sound exactly as authored), down to -3 =
// the most darkening. Each unit is DB_PER_UNIT of high-frequency cut, so the
// slider bottoms out at -3 * 4 = -12dB above the corner.
export const DARKEN_MIN = -3;
export const DARKEN_MAX = 0;
export const DEFAULT_DARKEN = 0;
const DB_PER_UNIT = 4;

// Where the shelf starts to take effect. Phone speakers reproduce this region
// well, and it's where a click's "bite" lives, so a cut here reads as softer
// rather than muffled.
const HIGH_SHELF_HZ = 3000;

// AudioParam smoothing time constant while the context is running, so a
// dragged slider doesn't produce zipper noise.
const SMOOTHING_SEC = 0.02;

interface OutputBus {
  input: GainNode;
  high: BiquadFilterNode;
}

const buses = new WeakMap<AudioContext, OutputBus>();
// The last requested value, so a bus created after setOutputDarken() (or on a
// fresh context) starts at it.
let currentDarken = DEFAULT_DARKEN;

function shelfGainDb(darken: number): number {
  return Math.max(DARKEN_MIN, Math.min(DARKEN_MAX, darken)) * DB_PER_UNIT;
}

function createBus(audioContext: AudioContext): OutputBus {
  const input = audioContext.createGain();
  const high = audioContext.createBiquadFilter();
  high.type = 'highshelf';
  high.frequency.value = HIGH_SHELF_HZ;
  high.gain.value = shelfGainDb(currentDarken);

  input.connect(high);
  high.connect(audioContext.destination);
  return { input, high };
}

// Where a click or drum hit should connect() its last node. Cheap after the
// first call (a WeakMap lookup), and audioEngine creates it up front with the
// context so the scheduler's hot path never has to build anything.
export function getOutputBus(audioContext: AudioContext): AudioNode {
  let bus = buses.get(audioContext);
  if (!bus) {
    bus = createBus(audioContext);
    buses.set(audioContext, bus);
  }
  return bus.input;
}

export function setOutputDarken(audioContext: AudioContext, darken: number): void {
  currentDarken = darken;
  getOutputBus(audioContext);
  const param = buses.get(audioContext)!.high.gain;
  const gainDb = shelfGainDb(darken);
  // Smooth only while audio is actually flowing. A suspended or offline
  // context's clock is frozen (or not yet rendering), where a smoothed target
  // would just sit at its starting value.
  if (audioContext.state === 'running') {
    param.setTargetAtTime(gainDb, audioContext.currentTime, SMOOTHING_SEC);
  } else {
    param.value = gainDb;
  }
}
