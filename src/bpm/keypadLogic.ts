const MAX_DIGITS = 3;

// How an empty digit slot is drawn in the keypad's display. A test setting
// (Settings > Advanced > BPM Dial & Tap > Keypad Placeholder, 2026-09-22):
// the original underscores read as heavy on-device, so the alternatives
// are compared on a real phone before settling on one.
export const KEYPAD_PLACEHOLDERS = ['line', 'dot', 'box', 'underscore'] as const;
export type KeypadPlaceholder = (typeof KEYPAD_PLACEHOLDERS)[number];
export const KEYPAD_PLACEHOLDER_OPTIONS: readonly { key: KeypadPlaceholder; label: string }[] = [
  { key: 'line', label: 'Thin line' },
  { key: 'dot', label: 'Dot' },
  { key: 'box', label: 'Box around each digit' },
  { key: 'underscore', label: 'Underscore (original)' },
];

// Rolling 3-digit buffer: a new digit always appends, and once at 3 digits
// the oldest falls off the left (typing 1,2,0,5 leaves "205"). No leading
// -zero special-casing -- keypadStatus/evaluateKeypadCommit judge the value.
export function appendDigit(digits: string, digit: string): string {
  return (digits + digit).slice(-MAX_DIGITS);
}

// The keypad's delete key: drops the most recently typed digit.
export function backspaceDigit(digits: string): string {
  return digits.slice(0, -1);
}

// "___" empty, digits fill the rightmost blanks first like a calculator
// ("12" -> "_", "1", "2"). Returned as 3 fixed cells so the display can
// give each one the same width -- otherwise the blanks shift sideways as
// digits replace them (an underscore and a digit are different widths in
// most fonts).
export function formatKeypadDisplay(digits: string): { char: string; typed: boolean }[] {
  const blanks = MAX_DIGITS - digits.length;
  return Array.from({ length: MAX_DIGITS }, (_, i) =>
    i < blanks ? { char: '_', typed: false } : { char: digits[i - blanks], typed: true },
  );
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

// Live validation for the display and the check keys, so the user sees
// whether the number is usable while typing instead of only after pressing
// check. 'valid' is exactly what evaluateKeypadCommit accepts, so the two
// can't disagree. 'partial' = not valid yet, but typing more digits (up to
// 3 total) can still reach the range ("2" -> 200-240); 'invalid' = no
// continuation can ("25", "300"). A single digit is never 'invalid', even
// "3" (30-39 and 300+ are both out): warning after one digit felt jarring
// on-device and made the user do the math, while two digits are easy to
// reason about. Invalid is still recoverable -- the rolling buffer lets the
// next digits push the old ones out.
export type KeypadStatus = 'empty' | 'partial' | 'valid' | 'invalid';

export function keypadStatus(digits: string, minBpm: number, maxBpm: number): KeypadStatus {
  const result = evaluateKeypadCommit(digits, minBpm, maxBpm);
  if (result.kind === 'cancel') return 'empty';
  if (result.kind === 'accept') return 'valid';
  if (digits.length === 1) return 'partial';
  const value = parseInt(digits, 10);
  for (let extra = 1; digits.length + extra <= MAX_DIGITS; extra++) {
    const scale = 10 ** extra;
    const lo = value * scale;
    const hi = lo + scale - 1;
    if (lo <= maxBpm && hi >= minBpm) return 'partial';
  }
  return 'invalid';
}
