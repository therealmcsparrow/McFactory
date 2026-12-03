// Passing rain: now and then a shower sweeps over the town from west to east (rain-plan.ts, the pure part: the timing, the band,
// the wetness). Under the band thin streaks fall (only round where the camera looks: off-screen there is nothing to move), the
// walkers in it (the dog walkers, the lunch customers: whoever OS.feet lists) pop open umbrellas, and the streets get a wet
// sheen (the road mesh's material goes glossier and darker while it is wet) that dries again a while after the rain has gone.
// The first shower comes 2..4 minutes after the view opens, then one every 7..12 minutes. Scenery only: it shows no data.
// Setting 'passingRain' (window.CWFun) off: the rain, the umbrellas and the sheen go at once and none comes. Reduced motion:
// none (no rain falls: no streaks, no umbrellas, the streets stay dry).
import * as THREE from 'three';
import { reduced } from '../common/dom.js';
import type { OfficeState } from './state.js';
import { band, raining, wet, umbrella, firstRain, nextRain, SWEEP, TOTAL } from './rain-plan.js';

export interface PassingRain {
  frame: (dt: number) => void;
  /** Start a shower now; false when one is on, the setting is off, or reduced motion. */
  start: () => boolean;
  stats: () => { on: boolean; st: string; t: number; wet: number; umbrellas: number; next: number; showers: number };
  dispose: () => void;
}

const fun = (k: string) => { try { return window.CWFun ? window.CWFun.get(k) !== false : true; } catch (e) { return true; } };
const STREAKS = 1400, TOP = 24, FALL = 30, LEN = 1.1, UMBRELLAS = 20;

export function makePassingRain(OS: OfficeState): PassingRain {
  const { VC, bx, cy, merge, mesh } = OS, { scene, camera, controls } = OS.ctx;
  let on_ = fun('passingRain'), t = -1, nextT = firstRain(Math.random()), showers = 0, shown = 0;

  // the streaks: one line segment each, in one buffer
  const pos = new Float32Array(STREAKS * 6), geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.LineBasicMaterial({ color: '#b4cdee', transparent: true, opacity: .4, depthWrite: false, fog: false });
  const lines = new THREE.LineSegments(geo, mat); lines.frustumCulled = false; lines.visible = false; lines.renderOrder = 5; scene.add(lines);
  const sx = new Float32Array(STREAKS), sz = new Float32Array(STREAKS), sy = new Float32Array(STREAKS);
  for (let i = 0; i < STREAKS; i++) sy[i] = -1; // -1: needs a place

  // umbrellas: a canopy and a pole, one mesh each, over a walker
  const ug = merge([cy(.015, .75, 0, 0, 0, '#3a3a3a', 6), cy(.01, .02, 0, .4, 0, '#3a3a3a', 6)]);
  const cg = new THREE.ConeGeometry(.62, .28, 10); cg.translate(0, .6, 0);
  const cols = ['#d8382c', '#2f6fb0', '#e0b020', '#3a9a5c', '#8a4fb0', '#e07a1f'];
  const bumps: THREE.Mesh[] = [], ks: number[] = [];
  for (let i = 0; i < UMBRELLAS; i++) {
    const g = new THREE.Mesh(cg, new THREE.MeshStandardMaterial({ color: cols[i % cols.length], roughness: .7, side: THREE.DoubleSide })), p = mesh(ug, VC); g.add(p); g.visible = false; g.castShadow = false; scene.add(g); bumps.push(g); ks.push(0);
  }
  void bx;

  // the sheen: the road mesh's own material while it is wet (the shared one goes back when it is dry)
  const wetMat = VC.clone(); let road: THREE.Mesh | null = null;
  const setWet = (w: number) => {
    const m = OS.roadMesh ? OS.roadMesh() : null;
    if (road && road !== m) road.material = VC;
    road = m; if (!m) return;
    if (w <= 0) { if (m.material !== VC) m.material = VC; return; }
    wetMat.roughness = .8 - .55 * w; wetMat.metalness = .05 + .3 * w; wetMat.color.setScalar(1 - .3 * w); if (m.material !== wetMat) m.material = wetMat;
  };

  const range = () => { // the town's x extent
    let a = Infinity, b = -Infinity; for (const F of OS.bldgs.values()) { a = Math.min(a, F.ox); b = Math.max(b, F.ox); }
    if (!Number.isFinite(a)) { a = -60; b = 60; } return [a - 40, b + 40] as const;
  };
  let x0 = -60, x1 = 60;
  function start(): boolean { if (t >= 0 || !on_ || reduced) return false; [x0, x1] = range(); t = 0; showers++; return true; }
  function stop() { t = -1; lines.visible = false; setWet(0); for (let i = 0; i < UMBRELLAS; i++) { bumps[i].visible = false; ks[i] = 0; } shown = 0; for (let i = 0; i < STREAKS; i++) sy[i] = -1; }

  function frame(dt: number) {
    dt = Math.min(dt, .1);
    if (!on_ || reduced) { if (t >= 0) stop(); return; }
    if (t < 0) { if ((nextT -= dt) <= 0 && !start()) nextT = 15; return; }
    t += dt; if (t >= TOTAL) { stop(); nextT = nextRain(Math.random()); return; }
    setWet(wet(t));
    const raining_ = t <= SWEEP, b = band(t, x0, x1), c = controls.target, zoom = camera.zoom || 1;
    const ext = Math.max(40, Math.min(150, (((camera as THREE.OrthographicCamera).right - (camera as THREE.OrthographicCamera).left) || 120) / zoom * .75));
    // the streaks live in the band, round where the camera looks
    const lo = Math.max(b.lo, c.x - ext), hi = Math.min(b.hi, c.x + ext), z0 = c.z - ext, z1 = c.z + ext, ok = raining_ && hi > lo;
    lines.visible = ok;
    if (ok) {
      for (let i = 0; i < STREAKS; i++) {
        let y = sy[i] - FALL * dt;
        if (sy[i] < 0 || y < 0 || sx[i] < lo || sx[i] > hi || sz[i] < z0 || sz[i] > z1) { sx[i] = lo + Math.random() * (hi - lo); sz[i] = z0 + Math.random() * (z1 - z0); y = Math.random() * TOP; }
        sy[i] = y; const o = i * 6; pos[o] = sx[i]; pos[o + 1] = y + LEN; pos[o + 2] = sz[i]; pos[o + 3] = sx[i] - .12; pos[o + 4] = y; pos[o + 5] = sz[i];
      }
      geo.attributes.position.needsUpdate = true;
    }
    // the umbrellas: over the walkers the band is on (a slot keeps its openness; no walker in it: shut)
    const F = OS.walkers ? OS.walkers() : []; let n = 0;
    for (let i = 0; i < UMBRELLAS; i++) {
      const wx = F[i * 2], wz = F[i * 2 + 1], has = wx !== undefined && raining_ && raining(wx, t, x0, x1);
      ks[i] = umbrella(ks[i], has ? 1 : 0, dt); const u = bumps[i]; u.visible = ks[i] > .01;
      if (has) { u.position.set(wx, 1.75, wz); n++; }
      if (u.visible) { u.scale.setScalar(Math.max(.01, ks[i] * (1 + .15 * Math.sin(ks[i] * Math.PI)))); }
    }
    shown = n;
  }

  const off = window.CWFun ? window.CWFun.on((k, v) => { if (k === 'passingRain') { on_ = v !== false; if (!on_) { stop(); } else nextT = firstRain(Math.random()); } }) : null;
  return {
    frame, start,
    stats: () => ({ on: on_ && !reduced, st: t < 0 ? 'none' : t <= SWEEP ? 'rain' : 'drying', t: +Math.max(0, t).toFixed(1), wet: +wet(t).toFixed(2), umbrellas: shown, at: bumps.filter((u, i) => u.visible && ks[i] > .5).map(u => [+u.position.x.toFixed(2), +u.position.z.toFixed(2)]), next: +Math.max(0, nextT).toFixed(0), showers }),
    dispose() { if (off) off(); stop(); scene.remove(lines); geo.dispose(); mat.dispose(); for (const u of bumps) { scene.remove(u); (u.material as THREE.Material).dispose(); } cg.dispose(); ug.dispose(); wetMat.dispose(); },
  };
}
