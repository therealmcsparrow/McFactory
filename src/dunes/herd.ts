// Now and then a herd of long-legged beasts crosses the dunes beyond the farms, a herder on a hover-bike riding beside
// them; they come out of the haze at one end of their lane and are gone at the other. The lane (scenery-plan.ts) is
// outside the town, the farms, the warden and crawler rings, with no rocks in it. Scenery: it shows no data. Off with the
// "Grazing herd" setting; with reduced motion the herd just stands grazing where it is.
import * as THREE from 'three';
import type { SceneCtx } from '../common/types.js';
import { G, mat, part } from './models.js';
import { heightAt } from './terrain.js';
import { HERD, herdAt } from './scenery-plan.js';
import { hoverBike } from './bike.js';

const HIDE = ['#b08a5a', '#9c7a52', '#c4a273', '#8a6a48'];
interface Beast { g: THREE.Group; legs: THREE.Group[]; neck: THREE.Group; off: number; lag: number; ph: number; yaw: number; s: number }

/** A long-legged grazer facing +z: a barrel body on four stilts, a long neck and a small head. */
function beast(hide: string): Beast {
  const g = new THREE.Group(), m = mat(hide, { roughness: .95 }), dark = mat('#5a4630', { roughness: .95 });
  g.add(part(G.sph, m, .55, .5, 1.0, 0, 1.75, 0));
  const legs: THREE.Group[] = [];
  for (const [x, z] of [[-.28, .6], [.28, .6], [-.28, -.6], [.28, -.6]]) {
    const L = new THREE.Group(); L.position.set(x, 1.7, z); L.add(part(G.box, dark, .1, 1.7, .1, 0, -.85, 0)); g.add(L); legs.push(L);
  }
  const neck = new THREE.Group(); neck.position.set(0, 2.05, .8); g.add(neck);
  const n = part(G.box, m, .18, 1.1, .2, 0, .5, .12); n.rotation.x = .45; neck.add(n);
  neck.add(part(G.sph, m, .16, .15, .26, 0, 1.02, .38));
  neck.add(part(G.box, dark, .05, .12, .05, -.09, 1.18, .3, false), part(G.box, dark, .05, .12, .05, .09, 1.18, .3, false));
  const tail = part(G.box, dark, .06, .6, .06, 0, 1.65, -1.05, false); tail.rotation.x = -.5; g.add(tail);
  return { g, legs, neck, off: 0, lag: 0, ph: Math.random() * 6, yaw: 0, s: 1 };
}

export function makeHerd(ctx: SceneCtx, on: () => boolean) {
  const { scene, camera, reduced } = ctx;
  const root = new THREE.Group(); root.visible = false; scene.add(root);
  const beasts: Beast[] = Array.from({ length: 7 }, (_, i) => {
    const b = beast(HIDE[i % HIDE.length]); b.off = ((i * 7) % 5 - 2) * .9; b.lag = (i % 4) * .012 + Math.random() * .006; b.s = .85 + Math.random() * .3; b.g.scale.setScalar(b.s); root.add(b.g); return b;
  });
  const herder = hoverBike('#7a8a52', '#8a6d4c'); root.add(herder.g); // beside them on the inside of the lane
  let k = -1, a0 = 0, dir = 1, wait = 40 + Math.random() * 80, was = false; // along the lane (-1: none); the wait for the next
  const v = new THREE.Vector3();
  const inView = (x: number, z: number) => { v.set(x, 1, z).project(camera); return Math.abs(v.x) < 1.3 && Math.abs(v.y) < 1.3; };
  const smooth = (x: number) => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };

  function place(b: Beast, kk: number, off: number, t: number, stand: boolean) {
    const [x, z] = herdAt(a0, dir, kk, off), [x2, z2] = herdAt(a0, dir, kk + .004, off);
    b.yaw = stand ? b.yaw || Math.atan2(x2 - x, z2 - z) : Math.atan2(x2 - x, z2 - z);
    b.g.position.set(x, heightAt(x, z), z); b.g.rotation.y = b.yaw;
    const s = stand ? 0 : Math.sin(t * 2.2 + b.ph) * .35;
    b.legs.forEach((L, i) => { L.rotation.x = (i === 0 || i === 3 ? s : -s); });
    b.neck.rotation.x = Math.max(0, Math.sin(t * .5 + b.ph * 1.7)) * .9; // now and then the head goes down to graze
  }
  function frame(dt: number, t: number) {
    if (!on()) { if (was) { root.visible = false; was = false; if (!reduced) { k = -1; wait = 40 + Math.random() * 60; } } return; }
    if (reduced) { // still: the herd stands grazing on the lane
      if (!was) { a0 = Math.random() * Math.PI * 2; dir = 1; k = .5; was = true; for (const b of beasts) b.yaw = 0; }
    } else if (k < 0) {
      if (was) { root.visible = false; was = false; }
      wait -= dt; if (wait > 0) return;
      a0 = Math.random() * Math.PI * 2; dir = Math.random() < .5 ? -1 : 1; k = 0; was = true;
    } else {
      k += HERD.speed / (HERD.r * HERD.sweep) * dt;
      if (k > 1.08) { k = -1; wait = 90 + Math.random() * 120; root.visible = false; was = false; return; }
    }
    // off-screen herds do no posing
    const [cx, cz] = herdAt(a0, dir, Math.max(0, Math.min(1, k)), 0);
    if (!inView(cx, cz)) { root.visible = false; return; }
    root.visible = true;
    for (const b of beasts) { const kk = k - b.lag, vis = reduced ? 1 : smooth(kk / .03) * smooth((1.04 - kk) / .03); b.g.visible = vis > .02; b.g.scale.setScalar(b.s * Math.max(.02, vis)); place(b, kk, b.off, t, reduced); }
    // the herder rides a little ahead on the inside of the lane
    const hk = k + .02, [hx, hz] = herdAt(a0, dir, hk, -HERD.half), [hx2, hz2] = herdAt(a0, dir, hk + .004, -HERD.half);
    herder.g.visible = reduced || (hk > .01 && hk < 1.02);
    herder.g.position.set(hx, heightAt(hx, hz) + .45 + Math.sin(t * 3) * .04, hz); herder.g.rotation.y = reduced ? Math.PI / 2 : Math.atan2(hx2 - hx, hz2 - hz);
    herder.lean.rotation.z = reduced ? 0 : Math.sin(t * .7) * .04;
  }
  /** Send a herd across now (probes), unless one is out. */
  const force = () => { if (!on() || reduced || k >= 0) return false; wait = 0; return true; };
  const stats = () => ({ herd: was && root.visible, herdK: +k.toFixed(2), herdAt: k < 0 ? null : herdAt(a0, dir, Math.max(0, Math.min(1, k)), 0).map(v => +v.toFixed(1)) });
  return { frame, stats, force };
}
