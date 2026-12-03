import * as THREE from 'three';
import { clamp } from '../common/math.js';
import type { FactoryState } from './state.js';
import type { Hall } from './types.js';
import type { DashEvent } from '../common/types.js';

// Inspection drone (scenery; the only data it reads is what the view already gets: the event stream). Now and then a small quadcopter
// flies in over one hall, hovers above its line and sweeps it end to end and back with a scan beam (a fan of light down onto the floor), then
// flies off. It goes to a hall whose agent just failed (a 'failed' or error-level event for that project; the signal is used once, on the visit);
// with no such signal it picks a hall at random, never the same one twice in a row. It flies above the halls, in straight legs between fixed
// waypoints (droneLegs). Off (settings: 'drone') or reduced motion: nothing is built, nothing moves. Between visits the module is one
// countdown (plus the event check in sync), so it costs nothing off-screen.

/** Hover height of the sweep (m): above the closed roof (3.9) with room for the open one. */
export const DRONE_H = 6.5;
export const SWEEP_T = 9, SPD = 9, SWEEP_PASSES = 1; // seconds for the sweep out and back; cruise speed (m/s)

/** Seconds until the next visit when nothing is wrong: r in 0..1 spreads it over 30..80 s. */
export const droneDelay = (r: number) => 30 + 50 * clamp(r, 0, 1);
/** The hall to visit: one with a recent error if any (r picks among them), else any hall but the last one (unless it is the only one). */
export function pickTarget(ids: string[], errored: Set<string>, last: string | null, r: number): string | null {
  if (!ids.length) return null; const hot = ids.filter(i => errored.has(i)); const c = hot.length ? hot : ids.length > 1 ? ids.filter(i => i !== last) : ids;
  return c[Math.min(c.length - 1, Math.floor(clamp(r, 0, .9999) * c.length))];
}
/** Hall-local z of the scan beam u (0..1) into the sweep: from one end of the line to the other and back to the start. */
export const sweepZ = (u: number, D: number) => -(D / 2 - .2) * Math.cos(clamp(u, 0, 1) * Math.PI * 2 * SWEEP_PASSES);
interface Leg { x: number; y: number; z: number }
/** Hall-local waypoints of a visit to a hall of depth D: in from the front, hover over the start of the line, (the sweep), out the other way. */
export function droneLegs(d: number, D: number): Leg[] {
  const m = D / 2 + 7;
  return [{ x: 24, y: DRONE_H + 3, z: -m }, { x: 0, y: DRONE_H, z: sweepZ(0, D) }, { x: 0, y: DRONE_H, z: sweepZ(1, D) }, { x: 24, y: DRONE_H + 3, z: m }];
}

export function makeInspectionDrone(FS: FactoryState) {
  const { scene, facs, W, mat, ctx } = FS;
  let on = true; try { on = window.CWFun.get('drone') !== false; window.CWFun.on((k, v) => { if (k === 'drone') on = v !== false; }); } catch { /* no settings: on */ }
  if (ctx.reduced) return { info: () => ({ on: false, running: false }), now: () => false };

  // ── the drone: a flat body, four arms with spinning rotor discs, a belly lamp and the scan fan
  const root = new THREE.Group(), rotors: THREE.Object3D[] = [], hull = mat('#d8dde3', { roughness: .45, metalness: .3 }), dark = mat('#2a2f36', { roughness: .6 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(.34, 14, 8).scale(1, .45, 1), hull); body.castShadow = true; root.add(body);
  const lampM = new THREE.MeshBasicMaterial({ color: new THREE.Color('#5be0ff').multiplyScalar(2.2), toneMapped: false });
  root.add(new THREE.Mesh(new THREE.SphereGeometry(.09, 8, 6), lampM).translateY(-.14));
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + i * Math.PI / 2, arm = new THREE.Mesh(new THREE.BoxGeometry(.62, .035, .045), dark); arm.position.set(Math.cos(a) * .3, .02, Math.sin(a) * .3); arm.rotation.y = -a; root.add(arm);
    const rot = new THREE.Object3D(); rot.position.set(Math.cos(a) * .6, .07, Math.sin(a) * .6);
    rot.add(new THREE.Mesh(new THREE.BoxGeometry(.5, .012, .05), dark), new THREE.Mesh(new THREE.BoxGeometry(.05, .012, .5), dark)); root.add(rot); rotors.push(rot);
  }
  const beamM = new THREE.MeshBasicMaterial({ color: new THREE.Color('#5be0ff').multiplyScalar(1.5), toneMapped: false, transparent: true, opacity: .28, depthWrite: false, side: THREE.DoubleSide });
  const FAN = 7, fanG = new THREE.BufferGeometry(); // apex at the drone, base a line across the floor (x -FAN..FAN) below it
  fanG.setAttribute('position', new THREE.Float32BufferAttribute([0, -.1, 0, -FAN, -DRONE_H + .12, 0, FAN, -DRONE_H + .12, 0], 3)); fanG.setIndex([0, 1, 2]);
  const fan = new THREE.Mesh(fanG, beamM); fan.frustumCulled = false; root.add(fan);
  const lineM = new THREE.MeshBasicMaterial({ color: new THREE.Color('#9af0ff').multiplyScalar(2), toneMapped: false, transparent: true, opacity: .7, depthWrite: false });
  const line = new THREE.Mesh(new THREE.BoxGeometry(FAN * 2, .03, .07), lineM); line.position.y = -DRONE_H + .14; root.add(line);
  root.visible = false; scene.add(root);

  // ── what the view already gets: failed events mark a hall for a visit
  const errored = new Set<string>();
  const s0 = FS.sync; FS.sync = (st, ev, dl, init) => { s0(st, ev, dl, init); if (init || !on) return; for (const e of ev as DashEvent[]) if (e.type === 'failed' || e.level === 'error') { errored.add(e.projectId); if (!run) countdown = Math.min(countdown, 2.5); } };

  // ── the visit
  type Run = { f: Hall; t: number; legs: Leg[]; tin: number; tout: number };
  let run: Run | null = null, last: string | null = null, countdown = droneDelay(.3), simT = 0; const p = new THREE.Vector3(); let ph = 0;
  const dist = (a: Leg, b: Leg) => Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  function begin(): boolean {
    for (const k of [...errored]) if (!facs.has(k)) errored.delete(k);
    const id = pickTarget([...facs.keys()], errored, last, Math.random()), f = id ? facs.get(id) : undefined; if (!f || !f.grp) return false;
    last = f.id; errored.delete(f.id); const legs = droneLegs(f.d, f.D); run = { f, t: 0, legs, tin: dist(legs[0], legs[1]) / SPD, tout: dist(legs[2], legs[3]) / SPD }; root.visible = true; return true;
  }
  function finish() { root.visible = false; run = null; countdown = droneDelay(Math.random()); }
  function tick(dt: number) {
    simT += dt;
    if (!run) { if (!on) return; countdown -= dt; if (countdown > 0) return; if (!begin()) { countdown = 10; return; } }
    const r = run!, f = r.f; if (!on || facs.get(f.id) !== f) { finish(); return; }
    r.t += dt; const t = r.t, [a, b, c, e] = r.legs; let lx: number, ly: number, lz: number, scan = false;
    if (t < r.tin) { const u = t / r.tin, s = u * u * (3 - 2 * u); lx = a.x + (b.x - a.x) * s; ly = a.y + (b.y - a.y) * s; lz = a.z + (b.z - a.z) * s; }
    else if (t < r.tin + SWEEP_T) { const u = (t - r.tin) / SWEEP_T; lx = b.x; ly = DRONE_H + Math.sin(t * 2.2) * .08; lz = sweepZ(u, f.D); scan = true; }
    else { const u = clamp((t - r.tin - SWEEP_T) / r.tout, 0, 1), s = u * u * (3 - 2 * u); lx = c.x + (e.x - c.x) * s; ly = c.y + (e.y - c.y) * s; lz = c.z + (e.z - c.z) * s; if (u >= 1) { finish(); return; } }
    W(f, lx, ly, lz, p); root.position.copy(p);
    ph += dt * 60; for (const r2 of rotors) r2.rotation.y = ph; root.rotation.z = scan ? 0 : .12 * f.d; // leans into the flight; the fan (x) stays square to the line
    fan.visible = line.visible = scan; if (scan) { beamM.opacity = .22 + .08 * Math.sin(t * 9); lampM.color.setRGB(.3, 1.2, 1.6).multiplyScalar(.6 + .4 * Math.sin(t * 12) ** 2 * 1.5); }
  }
  const f0 = FS.frame; FS.frame = (dt, t) => { f0(dt, t); tick(dt); };
  return { info: () => ({ on, running: !!run, hall: run ? run.f.id : null, t: run ? +run.t.toFixed(1) : 0, countdown: +countdown.toFixed(1), simT: +simT.toFixed(1), errored: [...errored],
      at: run ? p.toArray().map(v => +v.toFixed(2)) : null }), now: () => (run || !on ? false : begin()) };
}
