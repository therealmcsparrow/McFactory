import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, easeOut } from '../common/math.js';
import type { FactoryState } from './state.js';

// Supply train (scenery; shows no data): a small freight train with a cab at each end and three flat wagons of raw material. A track runs
// round the whole site (a rounded rectangle outside the halls and the robot roads, LOOP) and a spur leaves it behind the warehouse (the
// back of the site, -z) and ends in the back yard. Now and then the train leaves its siding on the left of the loop, runs round the back to the
// spur, creeps in, and stops at the buffer; a hoist lifts the cargo crates one by one onto a belt that climbs over the back road and the
// warehouse's back wall, where they drop in. Then the train backs out the way it came, home. It goes back and forth on one path (both ends
// are cabs, so it never has to turn). The track and the belt keep clear of every hall and robot road (tested). Off (settings: 'train') or
// reduced motion: nothing is built. Parked, the module is one countdown, so it costs nothing off-screen.

export const LOOP = { x: 62, z: 43, r: 6 }; // the ring: x = +-62, z = +-43 (halls reach |z| 38.7 at most, |x| 56.6), corners of radius 6
const STEP = .4, SPUR_X = 0, TURN_X = -8, BUF_Z = -18.6, BACK_Z = -LOOP.z, YARD_Z = -35; // the spur leaves the back run at x -8 on a turnout arc and runs along x = 0 to the buffer
type P2 = [number, number];
function lineTo(o: P2[], bx: number, bz: number) { const [ax, az] = o[o.length - 1], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / STEP)); for (let k = 1; k <= n; k++) o.push([ax + (bx - ax) * k / n, az + (bz - az) * k / n]); }
function arcTo(o: P2[], cx: number, cz: number, r: number, a0: number, a1: number) { const n = Math.max(2, Math.ceil(Math.abs(a1 - a0) * r / STEP)); for (let k = 1; k <= n; k++) { const a = a0 + (a1 - a0) * k / n; o.push([cx + r * Math.cos(a), cz + r * Math.sin(a)]); } }
/** The whole ring as a closed polyline from the home point (-x side, mid) going round the back first. */
export function loopPts(): P2[] {
  const { x, z, r } = LOOP, o: P2[] = [[-x, 0]]; // angle a: (cx + r cos a, cz + r sin a)
  lineTo(o, -x, -(z - r)); arcTo(o, -(x - r), -(z - r), r, Math.PI, 1.5 * Math.PI); lineTo(o, x - r, -z); arcTo(o, x - r, -(z - r), r, 1.5 * Math.PI, 2 * Math.PI);
  lineTo(o, x, z - r); arcTo(o, x - r, z - r, r, 0, .5 * Math.PI); lineTo(o, -(x - r), z); arcTo(o, -(x - r), z - r, r, .5 * Math.PI, Math.PI); lineTo(o, -x, 0);
  return o;
}
export interface Path { pts: P2[]; cum: number[]; len: number; buffer: number }
function mkPath(pts: P2[]): Path { const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); return { pts, cum, len: cum[cum.length - 1], buffer: cum[cum.length - 1] }; }
/** The train's path: from the home point round the back-left corner along the back run, through the turnout onto the spur, to the buffer stop. */
export function trackPath(): Path {
  const { x, z, r } = LOOP, o: P2[] = [[-x, 0]];
  lineTo(o, -x, -(z - r)); arcTo(o, -(x - r), -(z - r), r, Math.PI, 1.5 * Math.PI); lineTo(o, TURN_X, BACK_Z);
  arcTo(o, TURN_X, YARD_Z, YARD_Z - BACK_Z, 1.5 * Math.PI, 2 * Math.PI); // turnout (radius 8, centre (-8, -35)): heading +x curves left to +z, ending on the spur line x = 0
  lineTo(o, SPUR_X, BUF_Z); return mkPath(o);
}
/** Position and unit heading at arclength s (clamped). */
export function pointAt(P: Path, s: number) {
  s = clamp(s, 0, P.len); let lo = 1, hi = P.cum.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (P.cum[m] < s) lo = m + 1; else hi = m; }
  const [ax, az] = P.pts[lo - 1], [bx, bz] = P.pts[lo], l = P.cum[lo] - P.cum[lo - 1] || 1, u = clamp((s - P.cum[lo - 1]) / l, 0, 1);
  return { x: ax + (bx - ax) * u, z: az + (bz - az) * u, dx: (bx - ax) / l, dz: (bz - az) / l };
}
export const VMAX = 5, ACC = 1.2;
/** One step of a train that must stop exactly at `target` (arclength of its head): accelerates to VMAX, brakes in time, never overshoots. v is signed. */
export function trainStep(s: number, v: number, target: number, dt: number) {
  const rem = Math.abs(target - s), dir = Math.sign(target - s); if (!dir) return { s: target, v: 0 };
  const sp = Math.min(Math.abs(v) + ACC * dt, VMAX, Math.sqrt(2 * ACC * rem));
  return sp * dt >= rem - 1e-9 ? { s: target, v: 0 } : { s: s + dir * sp * dt, v: dir * sp };
}
/** Seconds the train waits at its siding between deliveries: r in 0..1 spreads it over 60..150 s. */
export const trainDelay = (r: number) => 60 + 90 * clamp(r, 0, 1);

/** The unloading belt (x = 0): rises from the low end over the wagons, runs level over the back road and the warehouse's back wall (5.2 high) and drops its crates inside. */
export const BELT = { x: 0, zLow: -27.5, yLow: 1.9, zMid: -17.5, y1: 5.75, z1: -8.4, w: .7, v: 3.2,
  posts: [[-1.6, -23], [1.6, -23], [-1.6, -15.6], [1.6, -15.6], [-1.6, -10.2], [1.6, -10.2]] as P2[] };
export const beltY = (z: number) => (z >= BELT.zMid ? BELT.y1 : BELT.yLow + (clamp(z, BELT.zLow, BELT.zMid) - BELT.zLow) * (BELT.y1 - BELT.yLow) / (BELT.zMid - BELT.zLow));

const LENS = [2.4, 2.0, 2.0, 2.0, 2.4], GAP = .3, TRAIN_LEN = LENS.reduce((a, b) => a + b, 0) + GAP * (LENS.length - 1);
const OFF = LENS.map((l, i) => -(LENS.slice(0, i).reduce((a, b) => a + b + GAP, 0) + l / 2)); // car centres behind the head (arclength)
const CARGO = [[-.25, -.5], [.25, -.5], [0, .5]]; // crate spots on a wagon deck (local x, z)

interface Crate { st: 'on' | 'lift' | 'belt' | 'fall' | 'gone'; t: number; y0: number; car: number; lx: number; lz: number; x: number; y: number; z: number; sc: number; due: number }

export function makeSupplyTrain(FS: FactoryState) {
  const { scene, mat, Z0, ctx } = FS;
  let on = true; try { on = window.CWFun.get('train') !== false; window.CWFun.on((k, v) => { if (k === 'train') { on = v !== false; show(); } }); } catch { /* no settings: on */ }
  const stub = { info: () => ({ on: false, ph: 'home', cars: [] as P2[], delivered: 0 }), now: () => false };
  if (ctx.reduced) return stub;
  const P = trackPath(), HOME = TRAIN_LEN;

  // ── the track: sleepers and rails along the ring and the spur, one merged mesh each; the belt and its posts
  const root = new THREE.Group(); scene.add(root);
  { const sl: THREE.BufferGeometry[] = [], rl: THREE.BufferGeometry[] = [];
    const along = (pts: P2[], step: number) => { const q = mkPath(pts); for (let s = step / 2; s < q.len; s += step) { const p = pointAt(q, s), m = new THREE.Matrix4().makeRotationY(Math.atan2(p.dx, p.dz)).setPosition(p.x, 0, p.z);
      sl.push(new THREE.BoxGeometry(1.15, .06, .2).translate(0, .03, 0).applyMatrix4(m));
      for (const sd of [-.38, .38]) rl.push(new THREE.BoxGeometry(.07, .1, step + .02).translate(sd, .11, 0).applyMatrix4(m)); } };
    const full = loopPts(), spur = P.pts.filter(p => p[0] > TURN_X - 1e-6 && p[1] > BACK_Z - 1e-6);
    along(full, 1.0); along(spur, 1.0);
    const sm = new THREE.Mesh(mergeGeometries(sl), mat('#3b3229', { roughness: .95 })), rm = new THREE.Mesh(mergeGeometries(rl), mat('#9aa3ad', { metalness: .6, roughness: .4 }));
    sm.receiveShadow = rm.receiveShadow = true; root.add(sm, rm); }
  const bm = mat('#3a4654', { metalness: .5, roughness: .5 }), belt = mat('#23272d', { roughness: .8 });
  { const sl = Math.hypot(BELT.zMid - BELT.zLow, BELT.y1 - BELT.yLow), th = Math.atan2(BELT.y1 - BELT.yLow, BELT.zMid - BELT.zLow), lv = BELT.z1 - BELT.zMid;
    const parts = new THREE.Group();
    const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, rx = 0) => { const me = new THREE.Mesh(g, m); me.position.set(x, y, z); me.rotation.x = rx; me.castShadow = true; parts.add(me); };
    add(new THREE.BoxGeometry(BELT.w, .08, sl), belt, BELT.x, (BELT.yLow + BELT.y1) / 2, (BELT.zLow + BELT.zMid) / 2, -th);
    add(new THREE.BoxGeometry(BELT.w, .08, lv), belt, BELT.x, BELT.y1, (BELT.zMid + BELT.z1) / 2);
    for (const sd of [-1, 1]) { add(new THREE.BoxGeometry(.04, .14, sl), bm, BELT.x + sd * BELT.w / 2, (BELT.yLow + BELT.y1) / 2 + .07, (BELT.zLow + BELT.zMid) / 2, -th); add(new THREE.BoxGeometry(.04, .14, lv), bm, BELT.x + sd * BELT.w / 2, BELT.y1 + .07, (BELT.zMid + BELT.z1) / 2); }
    for (const [px, pz] of BELT.posts) add(new THREE.BoxGeometry(.14, beltY(pz) - .1, .14), bm, px, (beltY(pz) - .1) / 2, pz);
    for (const pz of [-23, -15.6, -10.2]) add(new THREE.BoxGeometry(3.4, .1, .12), bm, 0, beltY(pz) - .12, pz);
    add(new THREE.BoxGeometry(1.3, .5, .3), bm, 0, .25, BUF_Z + .3); // buffer stop beyond the head car
    root.add(parts); }

  // ── the cars
  const hull = mat('#c8892a', { roughness: .55, metalness: .2 }), deck = mat('#5a6470', { roughness: .7 }), dark = mat('#1f2329', { roughness: .8 });
  const lampM = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffe9a8').multiplyScalar(2), toneMapped: false });
  const wheelG = (len: number) => mergeGeometries([-.4, .4].flatMap(z => [-.4, .4].map(x => new THREE.CylinderGeometry(.14, .14, .08, 10).rotateZ(Math.PI / 2).translate(x, .14, z * len / 2.4))));
  const cars: THREE.Group[] = LENS.map((len, i) => {
    const g = new THREE.Group(), wagon = i > 0 && i < LENS.length - 1, add = (geo: THREE.BufferGeometry, m: THREE.Material) => { const me = new THREE.Mesh(geo, m); me.castShadow = true; g.add(me); };
    add(new THREE.BoxGeometry(.9, .14, len).translate(0, .3, 0), dark); add(wheelG(len), dark);
    if (wagon) add(mergeGeometries([new THREE.BoxGeometry(.9, .1, len).translate(0, .42, 0), ...[-1, 1].map(s => new THREE.BoxGeometry(.04, .2, len).translate(s * .43, .53, 0)), ...[-1, 1].map(s => new THREE.BoxGeometry(.9, .2, .04).translate(0, .53, s * (len / 2 - .02)))]), deck);
    else { add(mergeGeometries([new THREE.BoxGeometry(.86, .72, 1.1).translate(0, .75, .55), new THREE.BoxGeometry(.9, .06, 1.2).translate(0, 1.14, .55), new THREE.BoxGeometry(.8, .45, 1.15).translate(0, .6, -.6)]), hull);
      add(mergeGeometries([new THREE.BoxGeometry(.22, .12, .04).translate(-.25, .5, len / 2 + .01), new THREE.BoxGeometry(.22, .12, .04).translate(.25, .5, len / 2 + .01)]), lampM); }
    if (i === LENS.length - 1) { for (const c of g.children) c.rotation.y = Math.PI; } // the far end car faces the other way: its cab is at the outer end
    g.visible = true; root.add(g); return g;
  });
  // cargo: 3 crates on each wagon, instanced (they hop to the belt one by one)
  const NC = 9, crateIM = new THREE.InstancedMesh(new THREE.BoxGeometry(.4, .4, .4).translate(0, .2, 0), mat('#ffffff', { roughness: .6 }), NC); crateIM.frustumCulled = false; crateIM.castShadow = true; crateIM.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const cols = ['#b8864b', '#a8743a', '#c79a5e']; for (let i = 0; i < NC; i++) { crateIM.setColorAt(i, new THREE.Color(cols[i % 3])); crateIM.setMatrixAt(i, Z0); } root.add(crateIM);
  const crates: Crate[] = []; for (let i = 0; i < NC; i++) crates.push({ st: 'gone', t: 0, y0: 0, car: 1 + Math.floor(i / 3), lx: CARGO[i % 3][0], lz: CARGO[i % 3][1], x: 0, y: 0, z: 0, sc: 0, due: .8 + i * .9 });
  function show() { root.visible = on; }
  show();

  // ── the run
  let ph: 'home' | 'in' | 'unload' | 'out' = 'home', sHead = HOME, v = 0, countdown = trainDelay(.3), t = 0, delivered = 0, load = 1; const carXZ: P2[] = []; const o3 = new THREE.Object3D(), tmp = new THREE.Vector3();
  const yawOf = (p: { dx: number; dz: number }) => Math.atan2(p.dx, p.dz);
  function placeCars() {
    carXZ.length = 0;
    cars.forEach((g, i) => { const p = pointAt(P, sHead + OFF[i]); g.position.set(p.x, 0, p.z); g.rotation.y = yawOf(p); carXZ.push([+p.x.toFixed(2), +p.z.toFixed(2)]); });
  }
  const deckPos = (c: Crate, out: THREE.Vector3) => { const g = cars[c.car]; return out.set(c.lx, .5, c.lz).applyMatrix4(g.matrixWorld); };
  function writeCrates() {
    for (let i = 0; i < NC; i++) { const c = crates[i]; if (c.st === 'gone') { crateIM.setMatrixAt(i, Z0); continue; }
      if (c.st === 'on') { deckPos(c, tmp); c.x = tmp.x; c.y = tmp.y; c.z = tmp.z; }
      o3.position.set(c.x, c.y, c.z); o3.rotation.set(0, c.st === 'on' ? cars[c.car].rotation.y : 0, 0); o3.scale.setScalar(Math.max(.001, c.sc)); o3.updateMatrix(); crateIM.setMatrixAt(i, o3.matrix); }
    crateIM.instanceMatrix.needsUpdate = true;
  }
  function begin() { ph = 'in'; v = 0; load = 0; for (const c of crates) { c.st = 'on'; c.t = 0; c.sc = 0; } return true; }
  function reset() { ph = 'home'; sHead = HOME; v = 0; countdown = trainDelay(Math.random()); for (const c of crates) c.st = 'gone'; placeCars(); writeCrates(); }
  function stepCrates(dt: number) {
    let open = 0;
    for (const c of crates) {
      if (c.st === 'gone') continue; open++;
      if (c.st === 'on') { if (ph === 'unload' && t >= c.due) { c.st = 'lift'; c.t = 0; deckPos(c, tmp); c.x = tmp.x; c.y = c.y0 = tmp.y; c.z = tmp.z; } }
      else if (c.st === 'lift') { c.t += dt; const u = easeOut(clamp(c.t / .55, 0, 1)), y1 = beltY(c.z) + .06; c.y = c.y0 + (y1 - c.y0) * u; c.x += (BELT.x - c.x) * Math.min(1, dt * 8); if (c.t >= .55) { c.st = 'belt'; c.t = 0; } }
      else if (c.st === 'belt') { c.z = Math.min(BELT.z1, c.z + BELT.v * dt); c.y = beltY(c.z) + .06; c.x += (BELT.x - c.x) * Math.min(1, dt * 8); if (c.z >= BELT.z1) { c.st = 'fall'; c.t = 0; } }
      else if (c.st === 'fall') { c.t += dt; c.y = Math.max(0, beltY(BELT.z1) - 9 * c.t * c.t * .5); c.z = BELT.z1 + c.t * .6; if (c.y <= 0) { c.sc = Math.max(0, c.sc - dt / .3); if (c.sc <= 0) { c.st = 'gone'; delivered++; } } }
    }
    return open;
  }
  function tick(dt: number) {
    if (!on) { if (ph !== 'home') reset(); return; }
    if (ph === 'home') { countdown -= dt; if (countdown > 0) return; begin(); }
    t += dt;
    if (load < 1) { load = Math.min(1, load + dt / .6); for (const c of crates) if (c.st === 'on') c.sc = easeOut(load); }
    if (ph === 'in' || ph === 'out') {
      const tgt = ph === 'in' ? P.buffer : HOME, r = trainStep(sHead, v, tgt, dt); sHead = r.s; v = r.v;
      if (v === 0 && sHead === tgt) { if (ph === 'in') { ph = 'unload'; t = 0; } else { ph = 'home'; countdown = trainDelay(Math.random()); for (const c of crates) c.st = 'gone'; } }
    } else if (ph === 'unload') { for (const c of crates) if (c.st === 'on') c.sc = 1; if (stepCrates(dt) === 0 && t > 2) { ph = 'out'; v = 0; } }
    placeCars(); for (const g of cars) g.updateMatrixWorld(true); writeCrates();
  }
  placeCars();
  const f0 = FS.frame; FS.frame = (dt, tt) => { f0(dt, tt); tick(dt); };
  return { info: () => ({ on, ph, s: +sHead.toFixed(2), v: +v.toFixed(2), cars: carXZ.slice() as P2[], delivered, countdown: +countdown.toFixed(1) }), now: () => (ph !== 'home' || !on ? false : begin()) };
}
