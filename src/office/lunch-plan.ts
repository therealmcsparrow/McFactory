// The lunch food truck's plan, pure (no imports, so a test can load it): where it parks and where its queue stands, and when
// a lunch happens. Scenery only: it shows no data. The truck drives the through route west along the north (outer) lane and
// stops on the shoulder just east of the mouth of the park's spine footpath (the park stays open), serving through its rear
// hatch; the queue stands in single file on the sidewalk behind it, in front of the park's hedge.
type P2 = [number, number];
export interface Spot { i: number; x: number; z: number; rot: number; hatch: P2; queue: P2[] }

// mirrors layout.ts: the footpath's x (parkAt.paths[0]), the street centre line, the outer lane, the shoulder
const MOUTH_X = 54.5, STZ = 18.6, LO = 2.85, SH = 2.1;
const SIDEWALK = STZ - 3.8 - .7, STAND = 2.9, REAR = 1.5; // the north sidewalk's centre line (RW 3.8 + .7); the truck's centre east of the mouth; its centre to its rear (box-truck.ts)
// lane wanted east of the stop and west of it: roundabout E's exit lets out about 7 m east of the stop, so the truck's pull-over
// (its last 8 m) starts on the end of that exit curve, which already bends toward the kerb
const LANE_Z = STZ - LO, AHEAD = 6, BEHIND = 4;
const inLane = (p: P2) => Math.abs(p[1] - LANE_Z) <= .3;

/** The stop on a driving path (a polyline, world x/z): on a straight westbound stretch of the outer lane, just east of the footpath's mouth.
 *  i: the segment the stop lies on (path[i] .. path[i + 1]); x, z, rot: where and which way the truck stands (rot = atan2(dx, dz)); hatch: its
 *  serving window (the rear, which faces east); queue: where the customers stand, on the sidewalk behind it. */
export function pickSpot(path: P2[]): Spot | null {
  for (let i = 0; i + 1 < path.length; i++) {
    const [x0, z0] = path[i], [x1, z1] = path[i + 1], dx = x1 - x0, dz = z1 - z0;
    if (dx >= 0 || Math.abs(dz) > .02 * -dx || Math.abs(z0 - LANE_Z) > .3 || Math.abs(z1 - LANE_Z) > .3) continue; // westbound, straight, outer lane
    const x = MOUTH_X + STAND; // the truck's centre: its west end clear of the footpath's mouth, so the park stays open
    if (x0 <= x || x - x1 < BEHIND) continue;
    let j = i; while (j > 0 && inLane(path[j - 1]) && path[j - 1][0] >= path[j][0]) j--; // the lane run east of the stop, over however many points the road net split it into
    if (path[j][0] - x < AHEAD) continue;
    const z = z0 + dz * (x0 - x) / -dx, sz = z - SH; // sz: where it stands on the shoulder (the sidewalk side)
    const hx = x + REAR + .05, queue: P2[] = []; for (let k = 0; k < 6; k++) queue.push([hx + .9 + k * .75, SIDEWALK]); // the hatch is the rear roll-up door; the queue stands on the sidewalk behind it
    return { i, x, z, rot: Math.atan2(dx, dz), hatch: [hx, sz], queue };
  }
  return null;
}

/** Seconds until the first lunch after load, between lunches, how long the truck stays open (r: 0..1), and how many come (busy 0..1). */
export const firstLunch = (r: number) => 40 + r * 50;
export const nextLunch = (r: number) => 240 + r * 180;
export const openFor = (r: number) => 70 + r * 30;
export const crowd = (busy: number) => 3 + Math.round(Math.max(0, Math.min(1, busy)) * 5);
