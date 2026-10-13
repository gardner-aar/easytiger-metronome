import type { DrumSoundType } from './drumSounds';

export interface DrumHit {
  instrument: DrumSoundType;
  velocity: number;
}

export type DrumGrooveKey = 'popRock' | 'slowBlues' | 'shuffle' | 'jazzSwing' | 'march' | 'waltz';

export interface DrumGroove {
  key: DrumGrooveKey;
  label: string;
  count: 2 | 3 | 4;
  subdivision: 2 | 3 | 4 | null;
  swing: boolean;
  // beatIndexInMeasure and subIndex are both 0-indexed.
  hits: (beatIndexInMeasure: number, subIndex: number) => DrumHit[];
}

// Pop/Rock, Slow Blues, and Shuffle differ only in subdivision/swing per
// docs/Features.md ("Same as Pop/Rock except...") -- the actual hit pattern
// (hi-hat every subdivision, kick on 1 & 3, snare backbeat on 2 & 4) is
// identical, so they share this one function.
function backbeatHits(beatIndexInMeasure: number, subIndex: number): DrumHit[] {
  const hits: DrumHit[] = [{ instrument: 'hihat', velocity: 1 }];
  if (subIndex === 0) {
    const countPosition = beatIndexInMeasure + 1;
    if (countPosition === 1 || countPosition === 3) hits.push({ instrument: 'kick', velocity: 1 });
    if (countPosition === 2 || countPosition === 4) hits.push({ instrument: 'snare', velocity: 1 });
  }
  return hits;
}

// "Spang-spang-a-lang": ride hits on every count plus the "&" of 2 and 4
// (counts 2 and 4 were added 2026-10-12, with the snare). No kick (its 60%
// kick on 1 was removed the same day).
function jazzSwingHits(beatIndexInMeasure: number, subIndex: number): DrumHit[] {
  const hits: DrumHit[] = [];
  const isRideBeat = subIndex === 0 || beatIndexInMeasure % 2 === 1;
  if (isRideBeat) hits.push({ instrument: 'ride', velocity: 1 });

  if (subIndex === 0) {
    const countPosition = beatIndexInMeasure + 1;
    if (countPosition === 2 || countPosition === 4) hits.push({ instrument: 'snare', velocity: 0.75 });
  }
  return hits;
}

function marchHits(_beatIndexInMeasure: number, subIndex: number): DrumHit[] {
  const hits: DrumHit[] = [{ instrument: 'hihat', velocity: 1 }];
  if (subIndex === 1) hits.push({ instrument: 'snare', velocity: 1 }); // the "and" of each beat
  if (subIndex === 0) hits.push({ instrument: 'kick', velocity: 1 });
  return hits;
}

// Kick on 1 only, snare on 2 and 3 (the kick was on every count until 2026-10-12).
function waltzHits(beatIndexInMeasure: number): DrumHit[] {
  const hits: DrumHit[] = [{ instrument: 'hihat', velocity: 1 }];
  const countPosition = beatIndexInMeasure + 1;
  if (countPosition === 1) hits.push({ instrument: 'kick', velocity: 1 });
  if (countPosition === 2 || countPosition === 3) hits.push({ instrument: 'snare', velocity: 1 });
  return hits;
}

export const DRUM_GROOVES: Record<DrumGrooveKey, DrumGroove> = {
  popRock: { key: 'popRock', label: 'Pop/Rock', count: 4, subdivision: 2, swing: false, hits: backbeatHits },
  slowBlues: { key: 'slowBlues', label: 'Blues/Triplets', count: 4, subdivision: 3, swing: false, hits: backbeatHits },
  shuffle: { key: 'shuffle', label: 'Shuffle', count: 4, subdivision: 2, swing: true, hits: backbeatHits },
  jazzSwing: { key: 'jazzSwing', label: 'Jazz Swing', count: 4, subdivision: 2, swing: true, hits: jazzSwingHits },
  march: { key: 'march', label: 'March', count: 2, subdivision: 2, swing: false, hits: marchHits },
  waltz: { key: 'waltz', label: 'Waltz', count: 3, subdivision: null, swing: false, hits: waltzHits },
};

export const DRUM_GROOVE_ORDER: readonly DrumGrooveKey[] = [
  'popRock',
  'slowBlues',
  'shuffle',
  'jazzSwing',
  'march',
  'waltz',
];
