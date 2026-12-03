// The pizza scooter, pure (no imports, so a test can load it): who gets the pizza and where the scooter stops. Scenery that reads
// only data the view already has (the sessions' start times and status in the dashboard state); nothing is added to the data.
// The office whose session has been running longest gets it ("they have been at it for hours"); when there is no such signal
// (nothing running, no state yet, bad times) a random office does. Everything in world metres; offices stand at (ox, oz).
export const STZ = 18.6, LO = 2.85, AISLE = 7.6, SIDEWALK = STZ - 3.8 - .7;

/** The part of the dashboard state it reads (structurally a DashState's projects). */
export interface Signal { now: number; projects: { id: string; tasks: { status: string; startedAt: number; agents?: { status: string; startedAt: number }[] }[] }[] }

/** How long a project's oldest running session has run, in the state's own time unit (null: nothing running or no usable time). */
export function runningFor(p: Signal['projects'][number], now: number): number | null {
  let best: number | null = null;
  const see = (t: number) => { const d = now - t; if (Number.isFinite(d) && (best === null || d > best)) best = d; };
  for (const t of p.tasks) {
    if (t.status === 'running') see(t.startedAt);
    for (const a of t.agents || []) if (a.status === 'running') see(a.startedAt);
  }
  return best;
}
/** The office id to deliver to: the one (among `offices`, the ids in town) with the longest-running session; the first in the list on a tie. No signal: offices[floor(rnd() * n)]. None in town: null. */
export function pickTarget(st: Signal | null | undefined, offices: string[], rnd: () => number): string | null {
  if (!offices.length) return null;
  let id: string | null = null, top = -Infinity;
  if (st && Number.isFinite(st.now)) {
    const rank = new Map<string, number>(); // (a project that is listed twice keeps its longest)
    for (const p of st.projects) { const d = runningFor(p, st.now); if (d !== null && d > (rank.get(p.id) ?? -Infinity)) rank.set(p.id, d); }
    for (const o of offices) { const d = rank.get(o); if (d !== undefined && d > top) { top = d; id = o; } }
  }
  return id ?? offices[Math.min(offices.length - 1, Math.floor(rnd() * offices.length))];
}

export interface Stop { i: number; x: number; z: number; rot: number; door: [number, number] }
/** Where on a path (points [x, z], driven in order) the scooter stops for the office at (ox, oz): on a straight westbound stretch of the
 *  outer lane (the one on the office's side of its street) in front of the building. i: the point before the stop (x between path[i] and
 *  path[i + 1]), rot the heading (atan2 of dx, dz), door: where the courier walks to on the sidewalk, in front of the building's door. */
export function pickStop(path: [number, number][] | number[][], ox: number, oz: number): Stop | null {
  const lz = oz + STZ - LO;
  for (let i = 0; i + 1 < path.length; i++) {
    const a = path[i], b = path[i + 1];
    if (Math.abs(a[1] - lz) > .05 || Math.abs(b[1] - lz) > .05 || a[0] <= b[0]) continue; // westbound on the outer lane only
    if (!(a[0] >= ox + 1 && b[0] <= ox - 1)) continue;                                     // the stretch runs past the middle of the front
    return { i, x: ox, z: lz, rot: Math.atan2(-1, 0), door: [ox + AISLE, oz + SIDEWALK] };
  }
  return null;
}
/** Seconds until the first order after the view opens, between orders, and the courier's wait at the door (r: 0..1). */
export const firstOrder = (r: number) => 90 + r * 90;
export const nextOrder = (r: number) => 300 + r * 240;
export const waitAtDoor = (r: number) => 4 + r * 4;
