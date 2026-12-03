// The window cleaners' gondola, pure (no imports, so a test can load it): where it hangs on an office's front face and how
// it slides down and up. Scenery only: it shows no data. Everything is in the office's own frame (x along the front,
// z out from the middle of the building, y up), mirroring props.ts's shell (walls BW x BD x BH, windows in three rows).
export const BW = 18, BD = 13, BH = 9.2;
/** Where the gondola hangs: x along the front (west half, clear of the door at x 7.6 and its awning), z off the wall by half a
 *  platform depth plus a gap, w its width, hand: from the platform floor up to the middle of the window the worker is cleaning. */
export const GONDOLA = { x: -3.6, z: BD / 2 + .85, w: 3, d: .8, hand: 1.0 };
const TOP = BH + .45, ROWS = [6.5, 4.1, 1.55]; // the platform floor when stowed on the roof edge; the window rows, top to bottom
const APPEAR = 2, DROP = 6, CLEAN = 7, STEP = 4, RISE = 14, GONE = 2;
/** One round, in seconds: out over the roof edge, down the face stopping at each row to wipe it, back up, away. */
export const DURATION = APPEAR + DROP + CLEAN + STEP + CLEAN + STEP + CLEAN + RISE + GONE;
const ease = (u: number) => u * u * (3 - 2 * u);
const lerp = (a: number, b: number, u: number) => a + (b - a) * ease(Math.max(0, Math.min(1, u)));

export interface Pose { y: number; k: number; stop: boolean; swing: number }
/** The gondola t seconds into a round: floor height y, size k (0..1: it comes out over the roof edge and goes back), stop: wiping a row, swing: the wiping arm's phase (rad). */
export function at(t: number): Pose {
  const F = ROWS.map(r => r - GONDOLA.hand); let u = t;
  const P = (y: number, stop = false, k = 1): Pose => ({ y, k, stop, swing: stop ? t * 5 : 0 });
  if (u < APPEAR) return P(TOP, false, ease(u / APPEAR)); u -= APPEAR;
  if (u < DROP) return P(lerp(TOP, F[0], u / DROP)); u -= DROP;
  if (u < CLEAN) return P(F[0], true); u -= CLEAN;
  if (u < STEP) return P(lerp(F[0], F[1], u / STEP)); u -= STEP;
  if (u < CLEAN) return P(F[1], true); u -= CLEAN;
  if (u < STEP) return P(lerp(F[1], F[2], u / STEP)); u -= STEP;
  if (u < CLEAN) return P(F[2], true); u -= CLEAN;
  if (u < RISE) return P(lerp(F[2], TOP, u / RISE)); u -= RISE;
  return P(TOP, false, 1 - ease(Math.min(1, u / GONE)));
}
/** Seconds until the first round after the view opens, and between rounds (r: 0..1). */
export const firstRound = (r: number) => 60 + r * 90;
export const nextRound = (r: number) => 180 + r * 180;
