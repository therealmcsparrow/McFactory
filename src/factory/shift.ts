import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, easeOut } from '../common/math.js';
import type { FactoryState } from './state.js';
import type { Hall } from './types.js';

// Shift change (scenery; shows no data): now and then, one hall at a time, a siren starts up on its roof. The crew clocks out: four workers in
// orange come out of the crew door in the back wall, walk down the strip between the wall and the corridor to a canteen hut that has been put
// up beside the hall and go in; then a fresh crew in teal comes out of the hut and walks to the door and in. The walks are straight legs between
// fixed waypoints (shiftRoutes) on the free strip behind the hall, clear of the hall and of the robot roads. Which hall is picked at random
// (never the same twice in a row); a hall that closes mid-shift just ends it. Off (settings: 'shift') or reduced motion: nothing is built, nothing
// moves. Between shifts the whole module is one countdown, so it costs nothing off-screen.

/** Seconds of siren before the crews set off; the walk phase after it ends when the last worker is in (SWAP_T is the longest it may take). */
export const SIREN_T = 4, SWAP_T = 24;
const LANE_OUT = -9.05, LANE_IN = -8.85, HUT_X = -9.6, HUT_W = .5, HUT_L = 1.1, DOOR_X = -8.5 + .1; // hall-local x (back wall at -8.5); the hut stands at z = 0
const CREW_N = 4, WSPD = 1.7;

/** Seconds until the next shift change: r in 0..1 spreads it over 50..120 s. */
export const shiftDelay = (r: number) => 50 + 70 * clamp(r, 0, 1);
/** The hall for the next shift: any but the previous one (unless it is the only one); r in 0..1 picks. */
export function pickHall(ids: string[], last: string | null, r: number): string | null {
  if (!ids.length) return null; const c = ids.length > 1 ? ids.filter(i => i !== last) : ids;
  return c[Math.min(c.length - 1, Math.floor(clamp(r, 0, .9999) * c.length))];
}
/** Phase of a shift t seconds after it began: the siren alone, then the crews swap (up to SWAP_T), then done. */
export function shiftPhase(t: number): { name: 'siren' | 'swap' | 'done'; u: number } {
  return t < SIREN_T ? { name: 'siren', u: t / SIREN_T } : t < SIREN_T + SWAP_T ? { name: 'swap', u: (t - SIREN_T) / SWAP_T } : { name: 'done', u: 1 };
}
type P = { x: number; z: number };
/**
 * Hall-local waypoints (x toward the front, z along the hall) of the two walks and the hut footprint, for a hall of depth D whose side is d
 * (+1 left of the warehouse, -1 right; the crew door sits at z = -d (D/2 - 1.9)). Every leg runs along x or z.
 */
export function shiftRoutes(d: number, D: number) {
  const dz = -d * (D / 2 - 1.9), door = { x: DOOR_X, z: dz }, front = { x: HUT_X + HUT_W / 2 + .12, z: 0 };
  return { door, front,
    out: [door, { x: LANE_OUT, z: dz }, { x: LANE_OUT, z: 0 }, front] as P[],
    inn: [front, { x: LANE_IN, z: 0 }, { x: LANE_IN, z: dz }, door] as P[],
    hut: [{ x: HUT_X - HUT_W / 2, z: -HUT_L / 2 }, { x: HUT_X + HUT_W / 2, z: -HUT_L / 2 }, { x: HUT_X + HUT_W / 2, z: HUT_L / 2 }, { x: HUT_X - HUT_W / 2, z: HUT_L / 2 }] as P[] };
}

interface Worker { ii: number; out: boolean; k: number; path: P[]; x: number; z: number; yaw: number; ph: number; sc: number; start: number; st: 'wait' | 'walk' | 'done'; root: THREE.Object3D; l1: THREE.Object3D; l2: THREE.Object3D; a1: THREE.Object3D; a2: THREE.Object3D; body: THREE.Object3D; head: THREE.Object3D; hat: THREE.Object3D }

export function makeShiftChange(FS: FactoryState) {
  const { scene, facs, W, mat, CH, Z0, WG, ctx } = FS;
  let on = true; try { on = window.CWFun.get('shift') !== false; window.CWFun.on((k, v) => { if (k === 'shift') on = v !== false; }); } catch { /* no settings: on */ }
  if (ctx.reduced) return { info: () => ({ on: false, running: false }), now: () => false };

  // ── canteen hut (one per hall that has had a shift, shared geometry and materials) and the roof siren (one, moved to the hall of the shift)
  const hutM = { wall: mat('#8a6a4a', { roughness: .85 }), roof: mat('#4b3a2c', { roughness: .8 }), glass: new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffc766').multiplyScalar(1.8), toneMapped: false }) };
  const HG = { body: new THREE.BoxGeometry(HUT_W, .7, HUT_L).translate(0, .35, 0), roof: mergeGeometries([new THREE.BoxGeometry(HUT_W + .14, .06, HUT_L + .14).translate(0, .73, 0), new THREE.BoxGeometry(.08, .22, .08).translate(-.1, .85, .3)]),
    glass: mergeGeometries([new THREE.BoxGeometry(.02, .22, .3).translate(HUT_W / 2 + .005, .44, -.28), new THREE.BoxGeometry(.02, .38, .26).translate(HUT_W / 2 + .005, .27, .26)]) };
  const huts = new Map<string, { g: THREE.Group; s: number }>();
  function hutFor(f: Hall) {
    let h = huts.get(f.id); if (h && h.g.parent === f.grp) return h;
    const g = new THREE.Group(), b = new THREE.Mesh(HG.body, hutM.wall), r = new THREE.Mesh(HG.roof, hutM.roof); b.castShadow = r.castShadow = true; g.add(b, r, new THREE.Mesh(HG.glass, hutM.glass));
    g.position.set(HUT_X, 0, 0); g.scale.setScalar(.001); f.grp.add(g); huts.set(f.id, h = { g, s: 0 }); return h;
  }
  const sirenM = { base: mat('#2a2d32', { metalness: .5, roughness: .5 }), lamp: new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff3b24').multiplyScalar(2.4), toneMapped: false }),
    beam: new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff6a3a').multiplyScalar(1.6), toneMapped: false, transparent: true, opacity: .5, depthWrite: false, side: THREE.DoubleSide }),
    ring: new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffb089').multiplyScalar(1.3), toneMapped: false, transparent: true, opacity: .5, depthWrite: false, side: THREE.DoubleSide }) };
  const siren = new THREE.Group(), lamp = new THREE.Group(), rings: THREE.Mesh[] = [0, 1, 2].map(() => { const m = new THREE.Mesh(new THREE.RingGeometry(.9, 1, 28).rotateX(-Math.PI / 2), sirenM.ring.clone()); siren.add(m); return m; });
  siren.add(new THREE.Mesh(new THREE.CylinderGeometry(.22, .26, .22, 12).translate(0, .11, 0), sirenM.base));
  lamp.add(new THREE.Mesh(new THREE.SphereGeometry(.17, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, .22, 0), sirenM.lamp), new THREE.Mesh(new THREE.PlaneGeometry(2.6, .5).rotateX(-Math.PI / 2).translate(1.5, .3, 0), sirenM.beam), new THREE.Mesh(new THREE.PlaneGeometry(2.6, .5).rotateX(-Math.PI / 2).translate(-1.5, .3, 0), sirenM.beam));
  siren.add(lamp); siren.visible = false;

  // ── workers: 2 crews x CREW_N, instanced (the shared worker parts of the removal crew, vests tinted per crew)
  const NW = CREW_N * 2, vest = [new THREE.Color('#ff7a1a'), new THREE.Color('#2fb8c4')];
  const parts = ([['body', 1, mat('#ffffff', { roughness: .6 })], ['head', 1, mat('#d6a07c', { roughness: .8 })], ['hat', 1, mat('#ffffff', { roughness: .45 })], ['leg', 2, mat('#2c3846', { roughness: .8 })], ['arm', 2, mat('#ffffff', { roughness: .6 })]] as [keyof typeof WG, number, THREE.Material][])
    .map(([g, k, m]) => { const im = new THREE.InstancedMesh(WG[g], m, NW * k); im.frustumCulled = false; im.castShadow = true; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); for (let i = 0; i < NW * k; i++) im.setMatrixAt(i, Z0); scene.add(im); return { im, k }; });
  const [PB, PH, PT, PL, PA] = parts;
  for (let i = 0; i < NW; i++) { for (const P of [PB, PA]) for (let j = 0; j < P.k; j++) P.im.setColorAt(i * P.k + j, vest[i < CREW_N ? 0 : 1]); PT.im.setColorAt(i, new THREE.Color(i < CREW_N ? '#ffc400' : '#ffffff')); }
  const O = () => new THREE.Object3D();
  function newWorker(ii: number, out: boolean, k: number): Worker {
    const root = O(), body = O(), head = O(), hat = O(), l1 = O(), l2 = O(), a1 = O(), a2 = O(); root.add(body, head, l1, l2, a1, a2); head.add(hat);
    head.position.y = .62; hat.position.y = .035; l1.position.set(-.05, .27, 0); l2.position.set(.05, .27, 0); a1.position.set(-.135, .5, 0); a2.position.set(.135, .5, 0); body.position.y = .26;
    return { ii, out, k, path: [], x: 0, z: 0, yaw: 0, ph: k, sc: 0, start: 0, st: 'done', root, body, head, hat, l1, l2, a1, a2 };
  }
  const ws: Worker[] = []; for (let i = 0; i < NW; i++) ws.push(newWorker(i, i < CREW_N, i % CREW_N));
  function writeWorker(w: Worker, f: Hall) {
    const R = w.root; W(f, w.x, 0, w.z, R.position); R.rotation.y = w.yaw; R.scale.setScalar(Math.max(.001, w.sc)); R.updateMatrixWorld(true);
    const set = (P: (typeof parts)[number], j: number, o: THREE.Object3D) => P.im.setMatrixAt(w.ii * P.k + j, o.matrixWorld);
    set(PB, 0, w.body); set(PH, 0, w.head); set(PT, 0, w.hat); set(PL, 0, w.l1); set(PL, 1, w.l2); set(PA, 0, w.a1); set(PA, 1, w.a2);
  }
  const hideWorker = (w: Worker) => { for (const P of parts) for (let j = 0; j < P.k; j++) P.im.setMatrixAt(w.ii * P.k + j, Z0); };
  const flush = () => { for (const P of parts) P.im.instanceMatrix.needsUpdate = true; for (const P of [PB, PA, PT]) if (P.im.instanceColor) P.im.instanceColor.needsUpdate = true; };

  // ── the shift
  const SIREN_ON = SIREN_T + 3; // the siren winds down 3 s after the crews set off
  type Run = { f: Hall; t: number; hut: { g: THREE.Group; s: number } };
  let run: Run | null = null, lastHall: string | null = null, countdown = shiftDelay(.35), simT = 0;
  function begin(): boolean {
    for (const k of [...huts.keys()]) if (!facs.has(k)) huts.delete(k);
    const id = pickHall([...facs.keys()], lastHall, Math.random()), f = id ? facs.get(id) : undefined; if (!f || !f.grp) return false;
    lastHall = f.id; const rt = shiftRoutes(f.d, f.D); run = { f, t: 0, hut: hutFor(f) };
    siren.removeFromParent(); f.grp.add(siren); siren.visible = true;
    ws.forEach((w, i) => { w.path = (w.out ? rt.out : rt.inn).map(p => ({ ...p })); w.x = w.path[0].x; w.z = w.path[0].z; w.sc = 0; w.st = 'wait'; w.yaw = 0; w.start = SIREN_T + (w.out ? 0 : 6.5) + w.k * 1.0; w.ph = i; });
    return true;
  }
  function finish() { // hall gone, setting off or all in: siren down, workers hidden
    siren.visible = false; siren.removeFromParent(); run = null; countdown = shiftDelay(Math.random());
    for (const w of ws) { w.st = 'done'; hideWorker(w); } flush();
  }
  function stepWorker(w: Worker, f: Hall, dt: number, t: number) {
    if (w.st === 'wait') { if (t < w.start) return; w.st = 'walk'; w.sc = 0; }
    if (w.st !== 'walk') return;
    const p = w.path[1]; let moving = false;
    if (p) { const dx = p.x - w.x, dz = p.z - w.z, d = Math.hypot(dx, dz), step = WSPD * dt;
      if (d > 1e-4) { const yw = Math.atan2(f.d * dx, f.d * dz); w.yaw += Math.atan2(Math.sin(yw - w.yaw), Math.cos(yw - w.yaw)) * Math.min(1, dt * 12); }
      if (d <= step) { w.x = p.x; w.z = p.z; w.path.shift(); } else { w.x += dx / d * step; w.z += dz / d * step; } moving = true; w.ph += dt * 11; }
    const arrived = w.path.length < 2; // at the hut (out crew) or the door (fresh crew): shrinks away into it
    w.sc = arrived ? Math.max(0, w.sc - dt / .35) : Math.min(1, w.sc + dt / .35);
    if (arrived && w.sc <= 0) { w.st = 'done'; hideWorker(w); return; }
    const sw = moving ? Math.sin(w.ph) : 0; w.l1.rotation.x = sw * .7; w.l2.rotation.x = -sw * .7; w.a1.rotation.x = sw * .6; w.a2.rotation.x = -sw * .6;
    writeWorker(w, f);
  }
  function tick(dt: number) {
    simT += dt;
    if (!on && huts.size) { for (const h of huts.values()) h.g.removeFromParent(); huts.clear(); } // off: no hut is left standing (one is put up again with the next shift)
    if (!run) { if (!on) return; countdown -= dt; if (countdown > 0) return; if (!begin()) { countdown = 10; return; } }
    const r = run!, f = r.f;
    if (!on || facs.get(f.id) !== f) { finish(); return; }
    r.t += dt; const t = r.t, ph = shiftPhase(t);
    // siren: the lamp spins, flashes and rings out; it rides the roof up when the hall opens (the roof lifts and fades) and is hidden then
    siren.position.set(2.4, (f.roofG ? f.roofG.position.y : CH) + .32, 0); siren.visible = f.op < .5 && t < SIREN_ON; lamp.rotation.y = t * 7;
    sirenM.lamp.color.setRGB(2.4, .24, .14).multiplyScalar(.45 + .55 * (Math.sin(t * 14) * .5 + .5));
    rings.forEach((m, i) => { const u = (t * .8 + i / 3) % 1, show = siren.visible && t < SIREN_T; m.visible = show; if (show) { m.scale.setScalar(.3 + u * 3.4); (m.material as THREE.MeshBasicMaterial).opacity = .5 * (1 - u); } });
    r.hut.s = Math.min(1, r.hut.s + dt / .9); r.hut.g.scale.setScalar(Math.max(.001, easeOut(r.hut.s))); // a new hut pops up as the siren starts
    if (ph.name !== 'siren') for (const w of ws) stepWorker(w, f, dt, t);
    flush();
    if (ph.name === 'done' || (ph.name === 'swap' && ws.every(w => w.st === 'done'))) finish();
  }
  const f0 = FS.frame; FS.frame = (dt, t) => { f0(dt, t); tick(dt); };
  return { info: () => ({ on, running: !!run, hall: run ? run.f.id : null, t: run ? +run.t.toFixed(1) : 0, countdown: +countdown.toFixed(1), simT: +simT.toFixed(1), huts: [...huts.values()].filter(h => h.g.parent).length,
      workers: run ? ws.filter(w => w.st === 'walk').map(w => ({ out: w.out, at: W(run!.f, w.x, 0, w.z).toArray().map(v => +v.toFixed(2)) })) : [] }),
    now: () => (run || !on ? false : begin()) };
}
