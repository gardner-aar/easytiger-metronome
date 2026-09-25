// Pure math for the BPM dial's "relative" drag mode and its double-tap-to-set
// (Settings > Advanced > Dial). No React and no DOM, so it can be checked with
// plain node. BPMDial.tsx owns the pointer events and calls into this.
//
// Relative drag: touching the dial changes nothing; moving the finger turns
// the thumb by the same angle (times a gain), wherever on the dial the touch
// started. Grabbing the thumb itself at gain 1 therefore feels exactly like the
// direct (absolute) mode.
//
// The thumb's position is a FLOAT ANGLE kept between events, converted to BPM
// only at the end. An earlier version added each event's BPM delta to the
// rounded integer `bpm` prop, so every per-event delta under 0.5 BPM rounded
// away and slow drags stalled (see git show 70068ff).

export type DialDragMode = 'direct' | 'relative';
export const DIAL_DRAG_MODES: readonly DialDragMode[] = ['direct', 'relative'];

export const DIAL_DRAG_GAIN_MIN = 0.5;
export const DIAL_DRAG_GAIN_MAX = 2;
export const DIAL_DRAG_GAIN_STEP = 0.1;

// Initial values, to be calibrated on a real device with the Debug Drag
// Overlay (it shows travel and how each release was classified) rather than
// trusted -- see the dial's other touch constants in BPMDial.tsx.
//
// Below this distance from the dial's center the finger's angle is too
// unstable to steer with: a few px of movement swings it wildly, and passing
// through the middle flips it ~180 degrees in one event.
export const RELATIVE_MIN_RADIUS = 35;
// A single move event that turns the finger more than this is a
// pass-through-center flip (or a glitch), never a real drag: no finger moves
// 90 degrees around a 128px ring between two events.
export const MAX_STEP_DEG = 90;
// The finger has to travel this far (dial units, ~px) before the thumb starts
// to move, so a tap or a resting thumb's jitter never nudges the tempo. It's
// also the most travel a "tap" may have (see qualifiesAsTap).
export const DRAG_SLOP_PX = 6;

export const TAP_MAX_MS = 250;
// How long the second tap of a double-tap has to land within, after the
// first one's pointerup (Settings > Advanced > BPM Dial > Double-Tap
// Window). Configurable (200-800ms, default 450) rather than a fixed
// constant: a longer window gives the ripple -- which stays open for exactly
// this long, see BPMDial.tsx's armTimerRef -- more time to visibly sit there
// as "you can still tap again," trading double-tap reflexes for a slower,
// more deliberate arm-then-confirm feel. Was a fixed 300ms.
export const DOUBLE_TAP_GAP_MIN_MS = 200;
export const DOUBLE_TAP_GAP_MAX_MS = 800;
export const DOUBLE_TAP_MAX_DIST_PX = 30;

// The "Double-tap sets BPM" toast: how many single taps show it before it
// retires (a successful double-tap retires it at once), and how long it stays.
export const DOUBLE_TAP_HINT_MAX = 3;
export const DOUBLE_TAP_HINT_TOAST_MS = 2500;

// The "Double-tap MM snap On" toast (Double-Tap Snaps to M.M.) retires the
// same way: it shows on the first this-many snaps, then never again until
// Restore Defaults. It's feedback on what just happened, so once it's
// expected it's just noise -- and a "Got it" button would put a tap target
// right where the finger is working the dial.
export const SNAP_TOAST_MAX = 5;

// The double-tap ripple (BPMDial.tsx, "Double-Tap Toast & Ripple"): a hole-
// like circle appears at a qualifying single tap's location and sits open
// while the double-tap window (see DOUBLE_TAP_GAP_MIN_MS/MAX_MS above) is
// open, then -- if it closes with no second tap -- shrinks to nothing and fades out over
// RIPPLE_CLOSE_MS, like the window itself closing. Any other tap, double-tap
// or drag starting anywhere on the dial cluster cuts it short instead: a fast
// fade over RIPPLE_CANCEL_MS from wherever it currently is, rather than
// finishing naturally.
export const RIPPLE_CLOSE_MS = 500;
export const RIPPLE_CANCEL_MS = 120;

export interface RelativeDragState {
  // Where the finger was on the previous event (raw 0-360 pointer angle), or
  // null while it's inside RELATIVE_MIN_RADIUS or the slop hasn't been passed:
  // the next usable sample just becomes the new reference, with no movement.
  lastFingerAngle: number | null;
  // The thumb, in the dial's own angle space (startAngle..endAngle).
  thumbAngle: number;
  // Farthest the finger has been from where it went down.
  travel: number;
}

// The smallest signed difference between two angles, in (-180, 180].
export function wrap180(deltaDeg: number): number {
  let d = deltaDeg % 360;
  if (d > 180) d -= 360;
  if (d <= -180) d += 360;
  return d;
}

// The touch just went down. Nothing moves yet.
export function startRelativeDrag(thumbAngle: number): RelativeDragState {
  return { lastFingerAngle: null, thumbAngle, travel: 0 };
}

export interface RelativePointer {
  angleDeg: number;
  radius: number;
  // Distance from the touchdown point.
  distFromDown: number;
}

// Advances the drag by one pointer sample. Returns a new state; the caller
// turns `thumbAngle` into a BPM with angleToBpm().
export function advanceRelativeDrag(
  state: RelativeDragState,
  p: RelativePointer,
  gain: number,
  startAngle: number,
  endAngle: number,
): RelativeDragState {
  const travel = Math.max(state.travel, p.distFromDown);
  // Not a drag yet: still within the slop of the touchdown point.
  if (travel <= DRAG_SLOP_PX) return { ...state, travel };
  // Too near the center to read the angle: forget the reference, so the first
  // sample back out starts fresh instead of jumping by the angle it passed.
  if (p.radius < RELATIVE_MIN_RADIUS) return { ...state, lastFingerAngle: null, travel };
  // First usable sample (just past the slop, or back out of the center):
  // anchor here, so the thumb doesn't lurch by the distance already covered.
  if (state.lastFingerAngle === null) return { ...state, lastFingerAngle: p.angleDeg, travel };

  const step = wrap180(p.angleDeg - state.lastFingerAngle);
  if (Math.abs(step) > MAX_STEP_DEG) return { ...state, lastFingerAngle: p.angleDeg, travel };
  // The thumb (not the finger) is clamped, so turning back from an end
  // responds at once instead of first unwinding whatever the finger overshot.
  const thumbAngle = Math.min(endAngle, Math.max(startAngle, state.thumbAngle + step * gain));
  return { lastFingerAngle: p.angleDeg, thumbAngle, travel };
}

export interface TapRecord {
  t: number;
  x: number;
  y: number;
}

// A tap is short and barely moved: it never turned the thumb (see DRAG_SLOP_PX).
export function qualifiesAsTap(durationMs: number, travel: number): boolean {
  return durationMs <= TAP_MAX_MS && travel <= DRAG_SLOP_PX;
}

// Is a touchdown at (x, y) at time t the second tap of a double-tap? gapMs is
// the caller's current Double-Tap Window setting (DOUBLE_TAP_GAP_MIN_MS..
// DOUBLE_TAP_GAP_MAX_MS), not a fixed constant.
export function isSecondTap(prev: TapRecord | null, t: number, x: number, y: number, gapMs: number): boolean {
  if (!prev) return false;
  return t - prev.t <= gapMs && Math.hypot(x - prev.x, y - prev.y) <= DOUBLE_TAP_MAX_DIST_PX;
}
