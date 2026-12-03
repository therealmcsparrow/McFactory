import * as THREE from 'three';
import { clamp, easeOut } from '../common/math.js';
import type { FactoryState } from './state.js';

// Factory cat (scenery; shows no data): a small cat lives in the yard in front of the warehouse, between the two robot corridors, and naps on
// crates that stand about the yard (PERCHES). When it wakes up it hops down, walks a straight leg to another crate and hops up; when a robot
// drives by close to a crate by the road, it is startled and runs for a quiet crate in the corner instead. It only ever reads the robots'
// positions (to be chased) and walks straight legs between fixed crates that keep clear of the roads, the repair garage and the halls (tested).
// Off (settings: 'cat') or reduced motion: no cat and no crates. Napping costs a breath animation and a robot check every 0.3 s.

type P2 = [number, number];
export interface Perch { x: number; z: number; h: number; near: boolean }
/** The crates (world x, z, height of the top, and whether a robot lane passes close by). */
export const PERCHES: Perch[] = [
  { x: 7, z: 23.5, h: .56, near: true }, { x: -7, z: 29, h: .8, near: true }, { x: -4, z: 21.5, h: .56, near: false },
  { x: 3, z: 29.5, h: .56, near: false }, { x: -1, z: 25, h: .8, near: false }, { x: 5.2, z: 26.8, h: .56, near: false },
];
export const SCARE = 2.6, FOOT = .62;
/** The crate to go to from `from`: any other one; a scared cat only takes a quiet one. r in 0..1 picks. */
export function nextPerch(from: number, scared: boolean, r: number): number {
  const c = PERCHES.map((p, i) => i).filter(i => i !== from && (!scared || !PERCHES[i].near)); return c[Math.min(c.length - 1, Math.floor(clamp(r, 0, .9999) * c.length))];
}
/** Is a robot (really there, moving) within SCARE of the point? */
export const scaredBy = (robots: { x: number; z: number; v?: number; born?: number; dying?: number }[], x: number, z: number, R = SCARE) =>
  robots.some(r => !((r.dying || 0) > .3) && (r.born === undefined || r.born >= .3) && Math.abs(r.v || 0) > .3 && Math.hypot(r.x - x, r.z - z) < R);
/** Seconds of a nap: r in 0..1 spreads it over 25..70 s. */
export const napTime = (r: number) => 25 + 45 * clamp(r, 0, 1);
/** The straight walk from crate a to crate b: from the foot of a (on the side facing b) to the foot of b (on the side facing a). */
export function catLeg(a: number, b: number): [P2, P2] {
  const A = PERCHES[a], B = PERCHES[b], d = Math.hypot(B.x - A.x, B.z - A.z), ux = (B.x - A.x) / d, uz = (B.z - A.z) / d;
  return [[A.x + ux * FOOT, A.z + uz * FOOT], [B.x - ux * FOOT, B.z - uz * FOOT]];
}

type Ph = 'nap' | 'wake' | 'startle' | 'down' | 'walk' | 'up';
export function makeFactoryCat(FS: FactoryState) {
  const { scene, mat, robots, ctx } = FS;
  let on = true; try { on = window.CWFun.get('cat') !== false; window.CWFun.on((k, v) => { if (k === 'cat') { on = v !== false; root.visible = on; } }); } catch { /* no settings: on */ }
  if (ctx.reduced) return { info: () => ({ on: false, ph: 'nap', perch: 0, at: null }), scare: () => false };

  const root = new THREE.Group(); root.visible = on; scene.add(root);
  // ── crates: a plain wooden crate with a darker band, one mesh per height
  const wood = mat('#a8743a', { roughness: .85 }), band = mat('#6b4a26', { roughness: .9 });
  for (const p of PERCHES) {
    const g = new THREE.Group(), n = Math.round(p.h / .4), hh = p.h / n; // 1 or 2 crates stacked
    for (let k = 0; k < n; k++) { const b = new THREE.Mesh(new THREE.BoxGeometry(.7, hh, .7).translate(0, hh / 2 + k * hh, 0), wood), s = new THREE.Mesh(new THREE.BoxGeometry(.72, .07, .72).translate(0, hh * .5 + k * hh, 0), band); b.castShadow = b.receiveShadow = s.castShadow = true; g.add(b, s); }
    g.position.set(p.x, 0, p.z); g.rotation.y = (p.x * 7 + p.z * 3) % 1; root.add(g);
  }
  // ── the cat: an ellipsoid body, head with ears and eyes, a tail of three beads, four legs
  const fur = mat('#b98a5a', { roughness: .9 }), stripe = mat('#7a5632', { roughness: .9 }), eyeM = new THREE.MeshBasicMaterial({ color: '#1a1a14' });
  const cat = new THREE.Group(), body = new THREE.Group(), head = new THREE.Group(), tail = new THREE.Group(), legs: THREE.Group[] = [];
  const m = (g: THREE.BufferGeometry, mt: THREE.Material, p: THREE.Object3D) => { const me = new THREE.Mesh(g, mt); me.castShadow = true; p.add(me); return me; };
  m(new THREE.SphereGeometry(.17, 12, 8).scale(.9, .8, 1.5), fur, body); m(new THREE.BoxGeometry(.2, .02, .34).translate(0, .125, 0), stripe, body);
  m(new THREE.SphereGeometry(.12, 12, 8), fur, head); for (const s of [-1, 1]) { const e = m(new THREE.ConeGeometry(.045, .09, 4), fur, head); e.position.set(s * .075, .11, 0); e.rotation.z = -s * .2; }
  const eyes = new THREE.Group(); for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(.018, 6, 4), eyeM); e.position.set(s * .045, .03, .105); eyes.add(e); } head.add(eyes);
  for (let i = 0; i < 3; i++) { const b = m(new THREE.SphereGeometry(.05 - i * .007, 8, 6), i === 1 ? stripe : fur, tail); b.position.set(0, i * .06, -i * .02); } tail.position.set(0, .05, -.26);
  for (let i = 0; i < 4; i++) { const l = new THREE.Group(); m(new THREE.BoxGeometry(.06, .2, .07).translate(0, -.1, 0), fur, l); l.position.set((i % 2 ? .08 : -.08), .1, i < 2 ? .15 : -.15); legs.push(l); body.add(l); }
  body.add(head, tail); cat.add(body); root.add(cat);

  // ── behaviour
  let perch = Math.floor(Math.random() * PERCHES.length), ph: Ph = 'nap', t = 0, nap = napTime(Math.random()), awake = 0, gait = 0, fleeing = false, look = 0, checkT = 0, breath = 0;
  let a: P2 = [0, 0], b: P2 = [0, 0], dest = perch, yaw = Math.random() * 6; const pos = new THREE.Vector3(PERCHES[perch].x, PERCHES[perch].h, PERCHES[perch].z);
  const P = (i: number) => PERCHES[i];
  function go(scared: boolean) { dest = nextPerch(perch, scared, Math.random()); [a, b] = catLeg(perch, dest); fleeing = scared; ph = 'down'; t = 0; yaw = Math.atan2(b[0] - a[0], b[1] - a[1]); }
  function pose(dt: number) {
    const target = ph === 'nap' ? 0 : 1; awake += (target - awake) * Math.min(1, dt * (ph === 'nap' ? 2.2 : 7)); // curls up / stands up
    const moving = ph === 'walk', sp = fleeing ? 14 : 7; if (moving) gait += dt * sp; breath += dt * 2.2; const c = 1 - awake;
    body.position.y = .13 + awake * .13 + (moving ? Math.abs(Math.sin(gait)) * (fleeing ? .05 : .02) : 0); body.rotation.x = ph === 'startle' ? -.35 : 0;
    body.scale.set(1 + c * .12, 1 - c * .1 + Math.sin(breath) * .025 * c, 1 - c * .2);
    legs.forEach((l, i) => { l.scale.setScalar(Math.max(.001, awake)); l.rotation.x = moving ? Math.sin(gait + (i % 2 ? 0 : Math.PI) + (i < 2 ? 0 : Math.PI / 2)) * (fleeing ? .9 : .5) : 0; });
    head.position.set(0, .1 + awake * .04, .2 - c * .06 + (ph === 'startle' ? .02 : 0)); head.rotation.x = c * .5 + (ph === 'startle' ? -.25 : 0); head.rotation.y = c * .8 + (ph === 'wake' ? Math.sin(look) * .4 : 0); eyes.visible = awake > .5;
    tail.rotation.x = -.4 - awake * (fleeing ? 1.3 : .5) + Math.sin(gait * .5 + breath * .3) * .1; tail.rotation.y = c * 1.6;
  }
  function tick(dt: number) {
    if (!on) return;
    t += dt; look += dt * 5;
    if (ph === 'nap') { checkT -= dt; if (checkT <= 0) { checkT = .3; if (scaredBy(robots as never, P(perch).x, P(perch).z)) { ph = 'startle'; t = 0; fleeing = true; } }
      if (ph === 'nap' && t >= nap) { ph = 'wake'; t = 0; } }
    if (ph === 'wake' && t >= .9) go(false);
    else if (ph === 'startle' && t >= .3) go(true);
    else if (ph === 'down') { const u = clamp(t / .35, 0, 1); pos.set(P(perch).x + (a[0] - P(perch).x) * u, P(perch).h * (1 - u) + Math.sin(u * Math.PI) * .25, P(perch).z + (a[1] - P(perch).z) * u); if (u >= 1) { ph = 'walk'; t = 0; } }
    else if (ph === 'walk') { const dx = b[0] - pos.x, dz = b[1] - pos.z, d = Math.hypot(dx, dz), step = (fleeing ? 4.2 : 1.1) * dt; if (d <= step) { pos.set(b[0], 0, b[1]); ph = 'up'; t = 0; } else { pos.x += dx / d * step; pos.z += dz / d * step; pos.y = 0; } }
    else if (ph === 'up') { const u = clamp(t / .4, 0, 1), Q = P(dest); pos.set(b[0] + (Q.x - b[0]) * easeOut(u), Q.h * easeOut(u) + Math.sin(u * Math.PI) * .3, b[1] + (Q.z - b[1]) * easeOut(u)); if (u >= 1) { perch = dest; ph = 'nap'; t = 0; nap = napTime(Math.random()); fleeing = false; checkT = 1.5; } }
    pose(dt);
    cat.position.copy(pos); cat.rotation.y = yaw; // the nap faces any way; it keeps the heading of its last walk
  }
  const f0 = FS.frame; FS.frame = (dt, tt) => { f0(dt, tt); tick(dt); };
  return { info: () => ({ on, ph, perch: ph === 'nap' ? perch : dest, at: pos.toArray().map(v => +v.toFixed(2)), nap: +nap.toFixed(1) }),
    scare: () => { if (!on || ph !== 'nap') return false; ph = 'startle'; t = 0; fleeing = true; return true; } };
}
