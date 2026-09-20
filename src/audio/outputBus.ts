// The shared output chain every click and drum sound passes through on its way
// to the speakers, so a listener-facing Tone control (Settings > Click Sound)
// colors the whole metronome at once:
//
//   sound -> input -> low shelf -> high shelf -> makeup gain -> destination
//
// Not for Tap Tempo's ping, which deliberately bypasses this (it has to stay
// piercing and independent of everything else -- see playTapClick).
//
// Timing: this sits strictly downstream of each source's start(time), so the
// scheduler's sample-accurate timing is untouched. A feed-forward chain of
// biquads adds no render-quantum delay -- only its phase response shifts the
// waveform by well under a millisecond, identically for every click. That is
// exactly why nothing with lookahead or a delay line (DynamicsCompressor,
// convolver, oversampled WaveShaper, DelayNode) may go in this chain.
//
// The nodes are built once per AudioContext and their parameters are only ever
// nudged, never rebuilt, so moving the slider costs a few AudioParam updates.

// -1 = darkest, 0 = flat (the sound exactly as authored), +1 = brightest.
export const TONE_MIN = -1;
export const TONE_MAX = 1;
export const DEFAULT_TONE = 0;

// A tilt around ~1.5kHz: brighter turns the highs up and the lows down, darker
// the reverse. Phone speakers barely reproduce anything below ~400Hz, so the
// low shelf mostly matters on headphones/speakers, and the high shelf is where
// the audible change happens on a phone.
const HIGH_SHELF_HZ = 3000;
const LOW_SHELF_HZ = 600;
const HIGH_SHELF_MAX_DB = 6;
const LOW_SHELF_MAX_DB = 3;

// Makeup gain at both ends of the range (dB, scaled linearly by |tone|), so a
// shelf boost can't push anything into the DAC's hard clip. Measured by
// rendering every kit/role and drum hit at both extremes: with no makeup the
// kick peaks 3dB higher at Dark (it starts at only -1.1dBFS) and the hi-hat
// ~2dB higher at Bright; -2.5dB keeps every one of them at or below -0.5dBFS.
// The cost is a slightly quieter click at the extremes, which is what a
// loudness-compensated tone control does anyway. Re-measure if a shelf range,
// a sound's level, or the drum levels change.
const MAKEUP_AT_BRIGHT_DB = -2.5;
const MAKEUP_AT_DARK_DB = -2.5;

// AudioParam smoothing time constant while the context is running, so a
// dragged slider doesn't produce zipper noise.
const SMOOTHING_SEC = 0.02;

interface OutputBus {
  input: GainNode;
  low: BiquadFilterNode;
  high: BiquadFilterNode;
  makeup: GainNode;
}

const buses = new WeakMap<AudioContext, OutputBus>();
// The last requested tone, so a bus created after setOutputTone() (or on a
// fresh context) starts at it.
let currentTone = DEFAULT_TONE;

const dbToGain = (db: number): number => 10 ** (db / 20);

function toneParams(tone: number): { lowDb: number; highDb: number; makeupGain: number } {
  const t = Math.max(TONE_MIN, Math.min(TONE_MAX, tone));
  const makeupDb = t >= 0 ? MAKEUP_AT_BRIGHT_DB * t : MAKEUP_AT_DARK_DB * -t;
  return { lowDb: -t * LOW_SHELF_MAX_DB, highDb: t * HIGH_SHELF_MAX_DB, makeupGain: dbToGain(makeupDb) };
}

function setParam(audioContext: AudioContext, param: AudioParam, value: number): void {
  // Smooth only while audio is actually flowing. A suspended or offline
  // context's clock is frozen (or not yet rendering), where a smoothed target
  // would just sit at its starting value.
  if (audioContext.state === 'running') {
    param.setTargetAtTime(value, audioContext.currentTime, SMOOTHING_SEC);
  } else {
    param.value = value;
  }
}

function applyTone(audioContext: AudioContext, bus: OutputBus, tone: number, smooth: boolean): void {
  const { lowDb, highDb, makeupGain } = toneParams(tone);
  if (smooth) {
    setParam(audioContext, bus.low.gain, lowDb);
    setParam(audioContext, bus.high.gain, highDb);
    setParam(audioContext, bus.makeup.gain, makeupGain);
  } else {
    bus.low.gain.value = lowDb;
    bus.high.gain.value = highDb;
    bus.makeup.gain.value = makeupGain;
  }
}

function createBus(audioContext: AudioContext): OutputBus {
  const input = audioContext.createGain();
  const low = audioContext.createBiquadFilter();
  low.type = 'lowshelf';
  low.frequency.value = LOW_SHELF_HZ;
  const high = audioContext.createBiquadFilter();
  high.type = 'highshelf';
  high.frequency.value = HIGH_SHELF_HZ;
  const makeup = audioContext.createGain();

  input.connect(low);
  low.connect(high);
  high.connect(makeup);
  makeup.connect(audioContext.destination);

  const bus = { input, low, high, makeup };
  applyTone(audioContext, bus, currentTone, false);
  return bus;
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

export function setOutputTone(audioContext: AudioContext, tone: number): void {
  currentTone = tone;
  getOutputBus(audioContext);
  applyTone(audioContext, buses.get(audioContext)!, tone, true);
}
