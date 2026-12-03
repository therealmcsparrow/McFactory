// Garrison guards on the town beat: a few guards (sand tunics, red sashes, halberds; not the white wardens) step out of the garrison door, walk a beat through the
// streets (round every building, counter and bay, on the open ground), stand a while at each stop, pause at the plaza
// round the depot hall and walk back; then they go in, wait, and come out again for the next round. How many with the
// "Guards" setting (0 = none). Scenery: no data. With reduced motion they stand still at the plaza.
import type { SceneCtx } from '../common/types.js';
import { guard, type FigureParts } from './models.js';
import { makeNav, inside, TOWN_OBS, TOWN_SPOTS, GARRISON, GARRISON_DOOR } from './terrain.js';
import { planBeats, beatPath, clearOfStories } from './plan.js';
import { townStoryObs } from './stories.js';
import { campfireObs } from './campfire-spot.js';

type P2 = [number, number];
export const MAXG = 8;
interface Guard { P: FigureParts; i: number; path: P2[]; stopIdx: number[]; waits: number[]; k: number; x: number; z: number; yaw: number; ph: number; wait: number; mode: 'in' | 'walk' | 'stand'; moving: boolean }

export function makeGuards(ctx: SceneCtx, count: () => number) {
  const { scene, reduced } = ctx;
  // round the ministories too, and never sent to stand on one
  const sobs = [...townStoryObs(), ...campfireObs()], nav = makeNav([...TOWN_OBS, ...sobs], .5), beats = planBeats(clearOfStories(TOWN_SPOTS, sobs, inside), GARRISON_DOOR, GARRISON.a, MAXG);
  const walks = beats.map(b => ({ ...beatPath(nav.route, GARRISON_DOOR, b), waits: b.stops.map(s => s.wait) }));
  const guards: Guard[] = [];
  function make(i: number): Guard {
    const P = guard(i === 0); scene.add(P.g); P.g.visible = false;
    const w = walks[i], plaza = beats[i].stops.findIndex(s => Math.hypot(s.x, s.z) < 10.5), at = reduced && plaza >= 0 ? beats[i].stops[plaza] : null;
    const G0: Guard = { P, i, path: w.path, stopIdx: w.stopIdx, waits: w.waits, k: 1, x: GARRISON_DOOR[0], z: GARRISON_DOOR[1], yaw: 0, ph: Math.random() * 6, wait: 3 + i * 5 + Math.random() * 4, mode: 'in', moving: false };
    if (at) { G0.x = at.x; G0.z = at.z; G0.mode = 'stand'; G0.wait = 1e9; P.g.visible = true; }
    return G0;
  }
  function frame(dt: number) {
    const n = Math.max(0, Math.min(MAXG, Math.round(count())));
    while (guards.length < n) guards.push(make(guards.length));
    for (let i = 0; i < guards.length; i++) {
      const G0 = guards[i], g = G0.P.g;
      if (i >= n) { g.visible = false; continue; } // switched off: they stay indoors (and resume when raised again)
      if (!reduced) {
        if (G0.mode === 'in') { g.visible = false; G0.wait -= dt; if (G0.wait <= 0) { G0.mode = 'walk'; G0.k = 1; G0.x = GARRISON_DOOR[0]; G0.z = GARRISON_DOOR[1]; g.visible = true; } }
        else if (G0.mode === 'stand') { G0.wait -= dt; G0.moving = false; if (G0.wait <= 0) { G0.mode = 'walk'; G0.k++; } }
        else {
          const [tx, tz] = G0.path[G0.k], dx = tx - G0.x, dz = tz - G0.z, d = Math.hypot(dx, dz);
          if (d < .08) {
            const si = G0.stopIdx.indexOf(G0.k);
            if (G0.k >= G0.path.length - 1) { G0.mode = 'in'; G0.k = 1; G0.wait = 14 + Math.random() * 14; G0.moving = false; g.visible = false; continue; }
            if (si >= 0) { G0.mode = 'stand'; G0.wait = G0.waits[si] * (.8 + Math.random() * .4); G0.moving = false; G0.yaw = Math.atan2(-G0.x, -G0.z); } else G0.k++;
          } else { const s = Math.min(d, 1.3 * dt); G0.x += dx / d * s; G0.z += dz / d * s; G0.yaw = Math.atan2(dx, dz); G0.moving = true; G0.ph += dt * 6.5; }
        }
      }
      g.position.set(G0.x, .13, G0.z); g.rotation.y = G0.yaw;
      const sw = G0.moving ? Math.sin(G0.ph) * .5 : 0; G0.P.legL.rotation.x = sw; G0.P.legR.rotation.x = -sw; G0.P.body.position.y = G0.moving ? Math.abs(Math.cos(G0.ph)) * .03 : 0;
    }
  }
  const stats = () => ({ guards: guards.filter(g => g.P.g.visible).length, guardsBeat: guards.map(g => g.mode), guardAt: guards.map(g => [g.x, g.z] as P2) });
  return { frame, stats };
}
