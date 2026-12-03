// The Dunes scenery's plans, as pure data and math (no imports, so test/ can load the built module on its own; the
// terrain's numbers are passed in or checked against in the tests). The sandstorm's clock lives here; the grazing herd's
// and the race's paths and the campfire's spot are added below as those scenes are.

const sstep = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ── the sandstorm: a wall of dust that rolls across the planet along one line, wide as the view; the sky goes orange as it
// comes (rise), stays so while it passes (rage) and clears behind it (fade). Everything is a function of the seconds since
// it began, so the sky, the wall and the folk's shelter always agree.
/** speed: the wall's pace (m/s); from: where its front starts along its line (the town is at 0); depth: how far the dust trails behind the front. */
export const STORM = { speed: 9, from: -170, depth: 70, rise: 14, rage: 14, fade: 14, total: 42 };
/** How orange the sky is, 0 (clear) to 1 (full storm). */
export function stormK(t: number): number {
  if (t <= 0 || t >= STORM.total) return 0;
  return t < STORM.rise ? sstep(0, STORM.rise, t) : t < STORM.rise + STORM.rage ? 1 : 1 - sstep(STORM.rise + STORM.rage, STORM.total, t);
}
/** Where the wall's front is along its line, t seconds in. */
export const stormFront = (t: number) => STORM.from + STORM.speed * t;
/** Folk are indoors from soon after the wall comes in sight until the dust has thinned behind it. */
export const shelterAt = (t: number) => t >= 5 && t < STORM.rise + STORM.rage + 6;
