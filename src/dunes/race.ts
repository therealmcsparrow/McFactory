// Now and then a few hover-bikes line up at a start line on the outer ring and race laps round the planet, each in its
// own lane, with a surge here and there; when the last has finished they are gone. The ring (scenery-plan.ts) is outside
// the town, the farms and the warden and crawler rings, with no rocks in it. Scenery: it shows no data. Off with the
// "Hover-bike race" setting, and with reduced motion; the Race button starts one now and the camera
// rides along with the leader (until the race is over or the user moves the camera).
import * as THREE from 'three';
import type { SceneCtx } from '../common/types.js';
import { heightAt } from './terrain.js';
import { RACE, RACE_LANES, RACE_N, raceAt, raceDist, racePack, raceTime } from './scenery-plan.js';
import { hoverBike, type BikeParts } from './bike.js';

const PAINT = ['#c24a2b', '#2f7fb5', '#d6a82b', '#5b9a4a'], RIDER = ['#2a2a2e', '#e8e2d4', '#7a4a5e', '#46525e'];

export function makeRace(ctx: SceneCtx, on: () => boolean) {
  const { scene, camera, reduced } = ctx;
  const root = new THREE.Group(); root.visible = false; scene.add(root);
  const bikes: BikeParts[] = Array.from({ length: RACE_N }, (_, i) => { const b = hoverBike(PAINT[i], RIDER[i], PAINT[(i + 2) % 4]); root.add(b.g); return b; });
  const total = RACE.laps * 2 * Math.PI * RACE.r, T = raceTime(); // the distance of the race; its length in seconds
  let t = -1, wait = 90 + Math.random() * 120, a0 = 0; // seconds into the race (-1: none); until the next; the start line's angle
  const v = new THREE.Vector3();
  const inView = (x: number, z: number) => { v.set(x, 1, z).project(camera); return Math.abs(v.x) < 1.3 && Math.abs(v.y) < 1.3; };

  function start(force: boolean) {
    a0 = Math.random() * Math.PI * 2; t = 0;
    if (!force) return; // the Race button: fly to the grid, then ride along with the leader until the race is over (or the user takes the camera)
    const [x, z] = racePack(a0, 0); ctx.flyTo(new THREE.Vector3(x, 0, z), { zoom: 1.1 });
    const p = new THREE.Vector3(); ctx.follow(() => { if (t < 0) return null; const [px, pz] = racePack(a0, t); return p.set(px, 0, pz); });
  }
  function frame(dt: number, tm: number) {
    if (t < 0) { root.visible = false; if (reduced || !on()) return; wait -= dt; if (wait <= 0) start(false); return; }
    t += dt;
    // over, or switched off mid-race: the bikes go, and the Race button's ride-along ends with it (follow sees t < 0)
    if (t >= T || !on()) { t = -1; wait = 180 + Math.random() * 180; root.visible = false; return; }
    let seen = false;
    for (let i = 0; i < RACE_N; i++) {
      const s = raceDist(i, t), [x, z, yaw] = raceAt(a0, RACE_LANES[i], s), B = bikes[i];
      const gone = Math.max(0, Math.min(1, (s - total) / 25)); // past the finish line it slows out of the picture
      B.g.visible = gone < 1; if (!B.g.visible) continue;
      if (inView(x, z)) seen = true;
      B.g.position.set(x, heightAt(x, z) + .4 + Math.sin(tm * 6 + i) * .05, z); B.g.rotation.y = yaw; B.g.scale.setScalar(1 - gone * .98);
      B.lean.rotation.z = .12 + Math.sin(tm * 2 + i * 1.7) * .03; B.pad.emissiveIntensity = 1.1 + Math.sin(tm * 14 + i) * .3;
    }
    root.visible = seen; // none in the picture: nothing to draw
  }
  /** Start a race now (the Race button), unless one is on or this is off. */
  const force = () => { if (t >= 0 || reduced || !on()) return false; start(true); return true; };
  /** 'idle', or the race's step for the button */
  const phase = () => t < 0 ? 'idle' : t < 4 ? 'grid' : t < T - 8 ? 'racing' : 'finish';
  const stats = () => ({ race: t >= 0, raceT: +t.toFixed(1) });
  return { frame, stats, force, phase };
}
