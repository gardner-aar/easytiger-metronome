// Rolling 3-digit buffer: a new digit always appends, and once at 3 digits
// the oldest falls off the left (typing 1,2,0,5 leaves "205"). No leading
// -zero special-casing -- validation happens only at commit.
export function appendDigit(digits: string, digit: string): string {
  return (digits + digit).slice(-3);
}

// "___" empty, digits fill the rightmost blanks first (padStart naturally
// gives this: "12" -> "_12", "120" -> "120").
export function formatKeypadDisplay(digits: string): string {
  return digits.padStart(3, '_');
}

// BPM entry validation (BPMKeypadSheet.tsx) -- pure so it's usable both for
// the live commit-disabled check and the actual commit path, guaranteeing
// the two can never disagree about what counts as valid. Also backed two
// short-lived native-keyboard redesigns of this feature (2026-09-21,
// BpmKeypadRow.tsx then BpmKeypadModal.tsx -- both reverted: a real numeric
// keyboard has no built-in commit key, so wherever the commit button ended
// up, it was a reach away from the keyboard itself, unlike this grid's own
// checkmark key, which sits right where the thumb already is). The function
// itself needed no change across any of that -- it only ever cared about
// the final digit string, never how it was typed.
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
