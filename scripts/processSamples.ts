// Turns raw Click-Kit files (samples-src/, sources in its SOURCES.md)
// into the WAVs the app ships (src/audio/samples/).
//
//   npm run samples                 process every kit
//   npm run samples -- wood         process just the "wood" kit
//   npm run samples -- --dry-run    print the report, write nothing
//
// Naming: <kit>-act.wav (accent), <kit>-main.wav (beat), <kit>-sub.wav (sub).
// Raw files are never modified, so re-running with different settings is safe.
//
// Why this exists: a click that starts a few ms into its file plays a few ms
// late against the scheduled time (and the animation), and accent/beat/sub
// files with different lead-ins are late by different amounts. So the script
// makes every file start at its transient, all the same way. It also fades each
// tail to exactly zero, and sets the peak level. See the header of
// src/audio/clickKits.ts for the full authoring spec these files follow.
//
// Tails are NOT shortened to fit a tempo. A click cut off while still audible
// is the one thing this must never do (it's fatiguing over a long session), so
// the end is chosen where the decay has fallen below audibility and the fade
// only smooths that already-inaudible ending. The script can't restore a tail
// the export already cut -- it flags those files instead.
//
// Levels: every file is peak-normalized to the same target on purpose. Role
// balance and kit-to-kit loudness are then set by ear in the app (per-role
// gains / each kit's trimDb) without regenerating any WAV.

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SRC_DIR = join(ROOT, 'samples-src');
const OUT_DIR = join(ROOT, 'src/audio/samples');
const SAMPLE_RATE = 48000;

interface Options {
  // Output peak level, dBFS. Not 0: ringing tails overlap the next clicks at
  // fast tempos. Over every tempo, Subdivision, Count and Swing, the worst
  // overlap measured 1.2dB above a single click (Cowbell, 239 BPM), so -1.3 is
  // about as loud as the kits go without clipping. Re-measure for a new sample.
  peakDb: number;
  // The click starts at the first sample this far below the file's own peak...
  onsetDb: number;
  // ...minus this much lead-in, so a soft leading edge isn't clipped. Identical
  // for every file, so the roles of a kit stay aligned with each other.
  preRollMs: number;
  // The tail ends where its 5ms RMS level stays below this, relative to peak.
  // -60 dB is far below anything audible under a click, so cutting here (then
  // fading) can't be heard as a cutoff.
  tailFloorDb: number;
  // Cosine fade to exactly zero, taken from material below the floor.
  fadeMs: number;
  // Safety cap on total length. Deliberately far above any real tail; a file
  // that hits it is reported as CAPPED.
  maxLengthMs: number;
}

const DEFAULTS: Options = {
  peakDb: -1.3,
  onsetDb: -40,
  preRollMs: 0.25,
  tailFloorDb: -60,
  fadeMs: 30,
  maxLengthMs: 1000,
};

// Per-kit overrides, keyed by kit name, e.g. { metal: { tailFloorDb: -50 } }.
const KIT_OVERRIDES: Record<string, Partial<Options>> = {
  // Cowbell sounds louder than Woodblock and the synths at the same peak:
  // 4dB lower, by ear on a phone (2026-12-28).
  metal: { peakDb: -5.3 },
};

const ROLES = ['act', 'main', 'sub'] as const;
type Role = (typeof ROLES)[number];
const ROLE_NAME: Record<Role, string> = { act: 'accent', main: 'beat', sub: 'sub' };

interface Audio {
  samples: Float64Array; // mono, -1..1
  sampleRate: number;
  channels: number; // as stored in the file
  bits: number;
}

const toDb = (x: number): number => (x > 0 ? 20 * Math.log10(x) : -Infinity);
const fromDb = (d: number): number => 10 ** (d / 20);
const fmt = (n: number, digits = 1): string => (Number.isFinite(n) ? n.toFixed(digits) : '-inf');

function readWav(path: string): Audio {
  const buf = readFileSync(path);
  if (buf.length < 12 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('not a RIFF/WAVE file');
  }
  let format: { tag: number; channels: number; rate: number; bits: number } | null = null;
  let data: Buffer | null = null;
  // Walk the chunks rather than assuming a 44-byte header: DAWs add LIST/iXML/
  // etc. chunks (metadata) that are skipped here and dropped from the output.
  let pos = 12;
  while (pos + 8 <= buf.length) {
    const id = buf.toString('ascii', pos, pos + 4);
    const size = buf.readUInt32LE(pos + 4);
    const body = pos + 8;
    if (id === 'fmt ') {
      let tag = buf.readUInt16LE(body);
      if (tag === 0xfffe) tag = buf.readUInt16LE(body + 24); // WAVE_FORMAT_EXTENSIBLE sub-format
      format = { tag, channels: buf.readUInt16LE(body + 2), rate: buf.readUInt32LE(body + 4), bits: buf.readUInt16LE(body + 14) };
    } else if (id === 'data') {
      data = buf.subarray(body, Math.min(body + size, buf.length));
    }
    pos = body + size + (size & 1);
  }
  if (!format || !data) throw new Error('missing fmt or data chunk');

  const { tag, channels, rate, bits } = format;
  const bytes = bits / 8;
  if (!((tag === 1 && (bits === 16 || bits === 24)) || (tag === 3 && bits === 32))) {
    throw new Error(`unsupported format (tag ${tag}, ${bits}-bit); use 16/24-bit PCM or 32-bit float`);
  }
  if (channels < 1 || channels > 2) throw new Error(`unsupported channel count ${channels}`);

  const frames = Math.floor(data.length / (bytes * channels));
  const samples = new Float64Array(frames);
  for (let i = 0; i < frames; i++) {
    let sum = 0;
    for (let c = 0; c < channels; c++) {
      const off = (i * channels + c) * bytes;
      sum += tag === 3 ? data.readFloatLE(off) : bits === 16 ? data.readInt16LE(off) / 32768 : data.readIntLE(off, 3) / 8388608;
    }
    samples[i] = sum / channels; // stereo is folded to mono
  }
  return { samples, sampleRate: rate, channels, bits };
}

function encodeWav(samples: Float64Array): Buffer {
  // Plain 44-byte header, 16-bit mono, no metadata. Rounded once here, no dither.
  const dataBytes = samples.length * 2;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8, 'ascii');
  buf.write('fmt ', 12, 'ascii');
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(SAMPLE_RATE, 24);
  buf.writeUInt32LE(SAMPLE_RATE * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36, 'ascii');
  buf.writeUInt32LE(dataBytes, 40);
  for (let i = 0; i < samples.length; i++) {
    buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32768))), 44 + i * 2);
  }
  return buf;
}

function peakOf(s: Float64Array): number {
  let p = 0;
  for (let i = 0; i < s.length; i++) p = Math.max(p, Math.abs(s[i]));
  return p;
}

function rmsOf(s: Float64Array, from: number, len: number): number {
  const to = Math.min(s.length, from + len);
  let sum = 0;
  for (let i = from; i < to; i++) sum += s[i] * s[i];
  return Math.sqrt(sum / Math.max(1, to - from));
}

function firstAbove(s: Float64Array, threshold: number): number {
  for (let i = 0; i < s.length; i++) if (Math.abs(s[i]) >= threshold) return i;
  return -1;
}

interface Result {
  out: Float64Array;
  leadRemovedMs: number;
  rawMs: number;
  outMs: number;
  tailEndMs: number; // where the decay drops below the floor, measured from the output start
  rawPeakDb: number;
  gainDb: number;
  rawEndRelDb: number; // level of the raw file's last 5ms, re its own peak
  rawTailCut: boolean;
  capped: boolean;
}

function processAudio(raw: Audio, o: Options): Result {
  const rate = raw.sampleRate;
  const ms = (m: number): number => Math.round((m * rate) / 1000);

  let mean = 0;
  for (const x of raw.samples) mean += x;
  mean /= raw.samples.length;
  const s = raw.samples.map((x) => x - mean);

  const rawPeak = peakOf(s);
  const onset = firstAbove(s, rawPeak * fromDb(o.onsetDb));
  if (onset < 0) throw new Error('no signal found');
  const start = Math.max(0, onset - ms(o.preRollMs));

  const win = ms(5);
  const hop = ms(1);
  const floor = rawPeak * fromDb(o.tailFloorDb);
  let end = s.length;
  for (let w = s.length - win; w >= start; w -= hop) {
    if (rmsOf(s, w, win) > floor) {
      end = w + win;
      break;
    }
  }
  end = Math.min(end, s.length);

  const fade = ms(o.fadeMs);
  let outEnd = Math.min(s.length, end + fade);
  const cap = start + ms(o.maxLengthMs);
  const capped = outEnd > cap;
  if (capped) outEnd = cap;
  const fadeStart = Math.max(start, outEnd - fade);

  const out = s.slice(start, outEnd);
  const fadeLen = outEnd - fadeStart;
  for (let i = fadeStart; i < outEnd; i++) {
    const t = (i - fadeStart + 1) / fadeLen; // reaches exactly 1 on the last sample
    out[i - start] *= 0.5 * (1 + Math.cos(Math.PI * t));
  }
  out[out.length - 1] = 0;

  const gain = fromDb(o.peakDb) / peakOf(out);
  for (let i = 0; i < out.length; i++) out[i] *= gain;

  return {
    out,
    leadRemovedMs: (start / rate) * 1000,
    rawMs: (s.length / rate) * 1000,
    outMs: (out.length / rate) * 1000,
    tailEndMs: ((end - start) / rate) * 1000,
    rawPeakDb: toDb(rawPeak),
    gainDb: toDb(gain),
    rawEndRelDb: toDb(rmsOf(s, Math.max(0, s.length - win), win) / rawPeak),
    rawTailCut: end === s.length,
    capped,
  };
}

// Re-reads what was written and checks it against the spec, so a bad export
// or a bad setting fails loudly here instead of as a subtle timing/level bug.
function verify(path: string, o: Options): string[] {
  const problems: string[] = [];
  const w = readWav(path);
  if (w.sampleRate !== SAMPLE_RATE || w.channels !== 1 || w.bits !== 16) {
    problems.push(`format is ${w.sampleRate}Hz/${w.channels}ch/${w.bits}-bit, want ${SAMPLE_RATE}Hz/1ch/16-bit`);
  }
  const peak = peakOf(w.samples);
  if (Math.abs(toDb(peak) - o.peakDb) > 0.05) problems.push(`peak ${fmt(toDb(peak), 2)} dBFS, want ${o.peakDb}`);
  const onset = firstAbove(w.samples, peak * fromDb(o.onsetDb));
  const maxOnset = Math.round((o.preRollMs * SAMPLE_RATE) / 1000) + 2;
  if (onset < 0 || onset > maxOnset) problems.push(`click starts at frame ${onset}, want <= ${maxOnset}`);
  if (w.samples[w.samples.length - 1] !== 0) problems.push('last sample is not 0');
  return problems;
}

function main(): void {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const kitFilter = args.filter((a) => !a.startsWith('--'));

  if (!existsSync(SRC_DIR)) throw new Error(`missing ${SRC_DIR}`);
  const kits = new Map<string, Partial<Record<Role, string>>>();
  for (const file of readdirSync(SRC_DIR).sort()) {
    const m = /^(.+)-(act|main|sub)\.wav$/i.exec(file);
    if (!m) continue;
    const kit = m[1];
    if (kitFilter.length && !kitFilter.includes(kit)) continue;
    const files = kits.get(kit) ?? {};
    files[m[2].toLowerCase() as Role] = file;
    kits.set(kit, files);
  }
  if (kits.size === 0) throw new Error(`no <kit>-act|main|sub.wav files found in ${SRC_DIR}`);

  if (!dryRun) mkdirSync(OUT_DIR, { recursive: true });
  let failed = false;

  for (const [kit, files] of kits) {
    const o: Options = { ...DEFAULTS, ...KIT_OVERRIDES[kit] };
    console.log(`\n${kit}  (peak ${o.peakDb} dBFS, tail floor ${o.tailFloorDb} dB, fade ${o.fadeMs}ms)`);
    const rows: Record<string, string>[] = [];
    for (const role of ROLES) {
      const file = files[role];
      if (!file) {
        console.log(`  note: no ${kit}-${role}.wav -- the app will derive the ${ROLE_NAME[role]} from the beat`);
        continue;
      }
      const label = `${kit}-${role}`;
      try {
        const raw = readWav(join(SRC_DIR, file));
        if (raw.sampleRate !== SAMPLE_RATE) throw new Error(`${raw.sampleRate}Hz, want ${SAMPLE_RATE}Hz (export at 48kHz)`);
        const r = processAudio(raw, o);
        const flags: string[] = [];
        if (r.rawTailCut) flags.push(`RAW TAIL CUT at ${fmt(r.rawEndRelDb)} dB re peak -- re-export with a longer tail`);
        if (r.capped) flags.push(`CAPPED at ${o.maxLengthMs}ms`);

        let status = dryRun ? 'dry-run' : 'ok';
        if (!dryRun) {
          const outPath = join(OUT_DIR, file);
          writeFileSync(outPath, encodeWav(r.out));
          const problems = verify(outPath, o);
          if (problems.length) {
            status = 'FAILED';
            failed = true;
            flags.push(...problems);
          }
        }
        rows.push({
          file: label,
          'lead-in cut (ms)': fmt(r.leadRemovedMs, 2),
          'raw (ms)': fmt(r.rawMs),
          'out (ms)': fmt(r.outMs),
          'decay < floor at (ms)': fmt(r.tailEndMs),
          'raw peak (dBFS)': fmt(r.rawPeakDb, 2),
          'gain (dB)': fmt(r.gainDb, 2),
          status,
          notes: flags.join('; '),
        });
      } catch (err) {
        failed = true;
        rows.push({ file: label, status: 'FAILED', notes: err instanceof Error ? err.message : String(err) });
      }
    }
    console.table(rows);
  }

  if (dryRun) console.log('\nDry run: nothing written.');
  if (failed) process.exitCode = 1;
}

main();
