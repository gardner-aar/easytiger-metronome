// BPM entry validation (BpmKeypadRow.tsx) -- pure so it's usable both for
// the live Done-disabled check (called on every keystroke) and the actual
// commit path, guaranteeing the two can never disagree about what counts as
// valid. Used to also back BPMKeypadSheet's rolling-digit-buffer grid
// (removed once BPM entry moved to a real native-keyboard input); the
// function itself needed no change for that move -- it only ever cared
// about the final digit string, never how it was typed.
export type KeypadCommitResult =
  | { kind: 'cancel' }
  | { kind: 'accept'; bpm: number }
  | { kind: 'invalid' };

export function evaluateKeypadCommit(digits: string, minBpm: number, maxBpm: number): KeypadCommitResult {
  if (digits === '') return { kind: 'cancel' };
  const value = parseInt(digits, 10);
  if (value >= minBpm && value <= maxBpm) {
    return { kind: 'accept', bpm: value };
  }
  return { kind: 'invalid' };
}
