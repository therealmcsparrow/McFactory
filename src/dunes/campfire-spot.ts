// Where the cantina's campfire stands: the nearest free ground to the cantina's door that the overview can see (scenery-plan.ts's search, with this
// town's streets, pavements, buildings, pads and ministories as what is in the way). The folk and the guards walk round it
// (they add campfireObs() to their obstacles) and nightsky.ts draws it. No data.
import { BUILDINGS, ROAD_OBS, TOWN_OBS, PARK, SETTLE_R, inside, roadAt, paveAt } from './terrain.js';
import { townStoryObs } from './stories.js';
import { CAMP, campBlocked, campfireSpot, viewHidden } from './scenery-plan.js';

let SPOT: [number, number] | null | undefined;
/** [x, z] of the fire, or null when the town has no cantina or no room. */
export function campfire(): [number, number] | null {
  if (SPOT !== undefined) return SPOT;
  const b = BUILDINGS.find(q => q.k === 'cantina'); if (!b) return SPOT = null;
  const blocked = campBlocked({ obs: [...TOWN_OBS, ...ROAD_OBS, ...townStoryObs()], inside, park: PARK, onRoad: (x, z, m) => roadAt(x, z, m) || paveAt(x, z, m) });
  const solid = (x: number, z: number) => TOWN_OBS.some(o => inside(o, x, z, 0)); // in sight from the overview, not behind a roof
  return SPOT = campfireSpot([b.x + Math.sin(b.a) * (b.d / 2 + 1.1), b.z + Math.cos(b.a) * (b.d / 2 + 1.1)], SETTLE_R - 4, blocked, (x, z) => viewHidden(x, z, solid));
}
/** The fire and the folk round it as a circle obstacle for walkers (empty if there is no fire). */
export const campfireObs = (): { x: number; z: number; r: number }[] => { const c = campfire(); return c ? [{ x: c[0], z: c[1], r: CAMP.r }] : []; };
