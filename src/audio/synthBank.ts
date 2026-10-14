import { error, info } from '../debug/log';
import { scheduleClick } from './clickSound';
import { CLICK_KIT_KEYS, CLICK_KITS, type ClickKitKey, type ClickRole } from './clickKits';

// The synth Click-Kits, pre-rendered once into AudioBuffers so each click
// plays exactly like a sample kit's: AudioBufferSourceNode.start(time) into a
// constant gain, with no envelope automation per click.
//
// Why (2026-10-14): on a real iPhone, Synth 2's sub clicks came out in two
// versions, normal and ~5dB louder, in a pattern that followed where each
// click started inside Web Audio's 128-frame render quantum -- at 144 BPM
// Sub 2 a slice is exactly 10000 frames, which steps 16 frames through the
// quantum and repeats every 8 slices, and one loud sub came every 4 beats.
// Chrome's offline render was flat, and the sample kits (no envelope)
// weren't reported. A pre-rendered click is the same samples every time,
// wherever it lands.
//
// Rendered by the same engine with the same presets (scheduleClick into an
// OfflineAudioContext, at time 0), so it's the same sound. Until it's ready
// -- a few ms after startup -- clickKit.ts plays the live synth, so nothing
// waits on this.

type RoleBuffers = Record<ClickRole, AudioBuffer>;

const ROLES: ClickRole[] = ['accent', 'beat', 'sub'];
// Past the oscillators' own stop (duration + 20ms, clickSound.ts).
const TAIL_SEC = 0.025;

const rendered = new Map<ClickKitKey, RoleBuffers>();
let renderedRate: number | null = null;
let rendering: Promise<void> | null = null;

// Sync lookup for the scheduler's hot path: null until rendered, or if the
// context runs at a different rate than the one rendered for.
export function getSynthBuffer(audioContext: BaseAudioContext, kit: ClickKitKey, role: ClickRole): AudioBuffer | null {
  if (renderedRate !== audioContext.sampleRate) return null;
  return rendered.get(kit)?.[role] ?? null;
}

async function renderClick(sampleRate: number, kit: ClickKitKey, role: ClickRole): Promise<AudioBuffer> {
  const def = CLICK_KITS[kit];
  if (def.kind !== 'synth') throw new Error(`${kit} is not a synth kit`);
  const preset = def.presets[role];
  const oc = new OfflineAudioContext(1, Math.ceil((preset.duration + TAIL_SEC) * sampleRate), sampleRate);
  // Straight to the destination: the Filter (outputBus.ts) is applied live,
  // downstream of the buffer, like every other click.
  scheduleClick(oc as unknown as AudioContext, 0, preset, 1, oc.destination);
  return oc.startRendering();
}

// Renders every synth kit's three roles. Idempotent; never throws (a failure
// just leaves the live synth playing).
export function renderSynthKits(audioContext: BaseAudioContext): Promise<void> {
  if (rendering) return rendering;
  const sampleRate = audioContext.sampleRate;
  rendering = (async () => {
    try {
      for (const kit of CLICK_KIT_KEYS) {
        if (CLICK_KITS[kit].kind !== 'synth') continue;
        const buffers = {} as RoleBuffers;
        for (const role of ROLES) buffers[role] = await renderClick(sampleRate, kit, role);
        rendered.set(kit, buffers);
      }
      renderedRate = sampleRate;
      info(`[synthBank] synth kits rendered, sampleRate=${sampleRate}`);
    } catch (err) {
      error('[synthBank] render failed -- playing the live synth', err);
    }
  })();
  return rendering;
}
