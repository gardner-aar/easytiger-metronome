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
