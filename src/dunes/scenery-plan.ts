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
// ── the lanes outside the farms: the crawlers plod r=134 and the mesas start about r=156, so the herd keeps to r=144 and the
// race to r=152, each a few metres wide, with no rocks laid in them (world.ts). The town, the farms (the outer ring reaches
// about r=129 with its bare ground) and the warden ring (r=84) are all well inside.
/** r: the lane's middle radius; half: how far a beast, herder or bike may stray from it (m). */
export const HERD = { r: 144, half: 3, sweep: 1.1, speed: 1.5 };
export const RACE = { r: 152, half: 2.5, laps: 2, speed: 20 };
/** Whether a rock at radius r would lie in a lane (world.ts leaves those out). */
export const inLane = (r: number) => r > HERD.r - HERD.half - 2 && r < RACE.r + RACE.half + 2;
/** A point of the herd's crossing: it starts at angle a0 and sweeps HERD.sweep radians the way dir (1 or -1); k 0..1 is how far; off is the sideways offset in the lane (-half..half). A slow wander keeps the way from being a ruled arc. */
export function herdAt(a0: number, dir: number, k: number, off: number): [number, number] {
  const a = a0 + dir * HERD.sweep * k, r = HERD.r + Math.max(-HERD.half, Math.min(HERD.half, off + Math.sin(k * 9) * .4));
  return [Math.cos(a) * r, Math.sin(a) * r];
}
/** Bike i's place on the race line, s metres round from its start (the same ring for all; lane offset in -half..half); [x, z, heading angle in the walking direction]. */
export function raceAt(a0: number, lane: number, s: number): [number, number, number] {
  const r = RACE.r + Math.max(-RACE.half, Math.min(RACE.half, lane)), a = a0 + s / RACE.r;
  return [Math.cos(a) * r, Math.sin(a) * r, Math.atan2(-Math.sin(a), Math.cos(a))];
}

/** The racers: one lane each (spaced wider than a bike), so they pass without touching. */
export const RACE_LANES = [-1.9, -.65, .65, 1.9], RACE_N = RACE_LANES.length;
const PACE = [1.03, .98, 1.05, 1];
/** How far round bike i has come t seconds after the start (m; negative on the grid behind the line, 5 m a row), at its own pace with a surge now and then. */
export const raceDist = (i: number, t: number) => RACE.speed * PACE[i] * t + 6 * (Math.sin(t * .4 + i * 2) - Math.sin(i * 2)) - i * 5;
/** Where the camera looks when the Race button is pressed, t seconds in: on the middle of the ring a little behind the
 *  leader, so the leader and whoever is on its tail are in the picture; once the leader is through, it waits at the finish
 *  line for the rest. The leader's distance is the most of all the bikes', so the point glides and never jumps. */
export function racePack(a0: number, t: number): [number, number] {
  const total = RACE.laps * 2 * Math.PI * RACE.r, lead = Math.max(...RACE_LANES.map((_, i) => raceDist(i, t)));
  const [x, z] = raceAt(a0, 0, Math.min(lead - 6, total)); return [x, z];
}
/** Seconds until the last bike has finished its laps. */
export function raceTime(): number {
  const total = RACE.laps * 2 * Math.PI * RACE.r; let t = 0;
  while (RACE_LANES.some((_, i) => raceDist(i, t) < total) && t < 600) t += .5;
  return t;
}

// ── the campfire outside the cantina: on open ground near its door, clear of every street, pavement, building, pad and
// ministory (the caller says what is blocked), with room for its logs and the folk round it. The folk's walks, the guards'
// beats and the stories all treat it as one obstacle of radius CAMP.r.
/** r: the fire's obstacle (logs, the folk sitting round it); seat: how far from the fire they sit. */
export const CAMP = { r: 2.2, seat: 1.5 };
/** What is in the way of the fire, from the town's data: obs (every building, pad, road obstacle and ministory), the park's posts, and the roadway and pavement tests. */
export interface CampDeps { obs: unknown[]; inside(o: never, x: number, z: number, m: number): boolean; park: [number, number][]; onRoad(x: number, z: number, m: number): boolean }
export const campBlocked = (D: CampDeps) => (x: number, z: number, m: number) =>
  D.obs.some(o => D.inside(o as never, x, z, m)) || D.park.some(([px, pz]) => Math.hypot(px - x, pz - z) < m + 1) || D.onRoad(x, z, m) || [0, 1, 2, 3, 4, 5, 6, 7].some(i => D.onRoad(x + Math.cos(i * Math.PI / 4) * m, z + Math.sin(i * Math.PI / 4) * m, 0));
/** Whether a fire at [x, z] is out of sight from the overview, which looks down the (1, 1, 1) diagonal: solid(x, z) says
 *  whether something stands there; anything up to about 5 m tall within 6 m on the camera's side hides the flames. */
export function viewHidden(x: number, z: number, solid: (x: number, z: number) => boolean): boolean {
  for (let s = 0; s <= 6; s += .2) if (solid(x + s / Math.SQRT2, z + s / Math.SQRT2)) return true;
  return false;
}
/** The nearest free spot to the door [x, z]: blocked(x, z, m) says whether a disc of radius m there would touch anything in the way; maxR keeps it inside the town; hidden(x, z), if given, rules out spots out of sight. */
export function campfireSpot(door: [number, number], maxR: number, blocked: (x: number, z: number, m: number) => boolean, hidden?: (x: number, z: number) => boolean): [number, number] | null {
  const c: [number, number, number][] = [];
  for (let x = door[0] - 14; x <= door[0] + 14; x += .5) for (let z = door[1] - 14; z <= door[1] + 14; z += .5) c.push([x, z, Math.hypot(x - door[0], z - door[1])]);
  c.sort((a, b) => a[2] - b[2]);
  for (const [x, z] of c) {
    if (Math.hypot(x, z) > maxR || blocked(x, z, CAMP.r) || hidden?.(x, z)) continue;
    let ok = true; for (let k = 0; k < 5 && ok; k++) { const a = k / 5 * Math.PI * 2 + .3; ok = !blocked(x + Math.cos(a) * CAMP.seat, z + Math.sin(a) * CAMP.seat, .4); }
    if (ok) return [x, z];
  }
  return null;
}
/** Folk are indoors from soon after the wall comes in sight until the dust has thinned behind it. */
export const shelterAt = (t: number) => t >= 5 && t < STORM.rise + STORM.rage + 6;
