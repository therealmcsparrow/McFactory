// Passing rain, pure (no imports, so a test can load it): the shower's timing, where its front is, how wet the streets are, how
// fast an umbrella opens. Scenery only: it shows no data. A shower is a band of rain WIDTH metres wide that sweeps over the town
// from west to east in SWEEP seconds; the streets get a wet sheen as it arrives and dry for a while after it has gone.
export const WIDTH = 70, SWEEP = 70, RAMP = 10, DRY = 50, POP = .45;
/** The whole round, in seconds from its start: the sweep and then the drying. */
export const TOTAL = SWEEP + DRY;
const ease = (u: number) => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); };
/** Where the band is t seconds in: it starts with its east edge on x0 (west of the town) and ends with its west edge on x1. */
export function band(t: number, x0: number, x1: number): { lo: number; hi: number } {
  const lo = (x0 - WIDTH) + (x1 - x0 + WIDTH) * Math.max(0, Math.min(1, t / SWEEP));
  return { lo, hi: lo + WIDTH };
}
/** Is it raining at x t seconds in? (Only during the sweep.) */
export function raining(x: number, t: number, x0: number, x1: number): boolean {
  if (t < 0 || t > SWEEP) return false;
  const b = band(t, x0, x1); return x >= b.lo && x <= b.hi;
}
/** How wet the streets are, 0..1: up over RAMP seconds from the start, held while it rains, dry again DRY seconds after the sweep. */
export function wet(t: number): number {
  if (t <= 0 || t >= TOTAL) return 0;
  return Math.min(ease(t / RAMP), 1 - ease((t - SWEEP) / DRY));
}
/** An umbrella's openness k (0 shut, 1 open) moved dt seconds towards the target (0 or 1): it pops open in POP seconds. */
export function umbrella(k: number, target: number, dt: number): number {
  const s = dt / POP; return target > k ? Math.min(target, k + s) : Math.max(target, k - s);
}
/** Seconds until the first shower after the view opens, and between showers (r: 0..1). */
export const firstRain = (r: number) => 120 + r * 120;
export const nextRain = (r: number) => 420 + r * 300;
