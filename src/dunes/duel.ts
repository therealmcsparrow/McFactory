// Now and then two robed blade fighters meet on open sand in a gap between the inner farms, in view: they walk in, light
// their energy blades (amber against cyan) and fight: they circle, then one attacks with a move from a small repertoire —
// a three-strike combo the other parries, a flip over the other's head striking down, a spinning slash the other
// backflips away from, a bind of locked blades spitting sparks until both push off, an overhead blow the other
// cartwheels clear of (the blade bites the sand), a charge where they pass through each other. At the end the winner's
// combo knocks the loser's blade out; the loser kneels, they bow and walk off in opposite directions. Scenery: it shows no
// data. The Duel button in the HUD starts one at once and flies the camera there. Off with the "Blade duels" setting, and
// with reduced motion.
import * as THREE from 'three';
import type { SceneCtx } from '../common/types.js';
import { G, mat, part } from './models.js';
import { heightAt, DUEL_SPOTS, duelEnds } from './terrain.js';

const AMBER = '#ffb347', CYAN = '#5ff2ff', HUB = .85, TAU = Math.PI * 2;
/** A fighter: g stands on the sand and turns (yaw), air lifts it (jumps), pivot turns it about its middle (flips,
 * cartwheels, spins), inner holds the figure. */
interface Fighter {
  g: THREE.Group; air: THREE.Group; pivot: THREE.Group; inner: THREE.Group; body: THREE.Group; arm: THREE.Group; beam: THREE.Group;
  legL: THREE.Object3D; legR: THREE.Object3D; x: number; z: number; yaw: number; ph: number; fade: number;
  /** the arm's target pose this frame (raise, sideways) and its yaw override while a move steers it */
  th: number; rz: number; lockYaw: number | null; px: number; pz: number;
}

function fighter(robe: string, hood: string, blade: string): Fighter {
  const g = new THREE.Group(), air = new THREE.Group(), pivot = new THREE.Group(), inner = new THREE.Group(), body = new THREE.Group();
  g.add(air); air.add(pivot); pivot.position.y = HUB; pivot.add(inner); inner.position.y = -HUB; inner.add(body);
  const robeM = mat(robe, { roughness: .95 }), dark = mat('#2f2823', { roughness: .9 }), metal = mat('#9aa0a6', { metalness: .7, roughness: .3 });
  const leg = (x: number) => { const l = new THREE.Group(); l.position.set(x, .5, 0); l.add(part(G.box, dark, .12, .5, .14, 0, -.25, 0)); return l; };
  const legL = leg(-.1), legR = leg(.1); inner.add(legL, legR);
  body.add(part(G.cone, robeM, .36, 1.15, .36, 0, .78, 0));
  body.add(part(G.cyl, dark, .2, .07, .2, 0, 1.0, 0, false)); // belt
  body.add(part(G.cyl, robeM, .18, .3, .16, 0, 1.2, 0)); // shoulders
  body.add(part(G.sph, mat('#c99b76'), .12, .13, .12, 0, 1.43, .02));
  body.add(part(G.sph, mat(hood, { roughness: .95 }), .16, .17, .17, 0, 1.46, -.04)); // hood
  body.add(part(G.box, robeM, .09, .42, .1, -.22, 1.0, 0)); // the free arm, hanging
  const arm = new THREE.Group(); arm.position.set(.21, 1.24, .02); body.add(arm);
  arm.add(part(G.box, robeM, .1, .46, .1, 0, -.22, 0)); arm.add(part(G.sph, mat('#c99b76'), .05, .05, .05, 0, -.46, 0, false));
  const hilt = new THREE.Group(); hilt.position.y = -.47; hilt.rotation.x = 1.69; arm.add(hilt);
  hilt.add(part(G.cyl8, metal, .03, .24, .03, 0, 0, 0, false));
  const beam = new THREE.Group(); beam.position.y = .12; beam.scale.y = .001; hilt.add(beam);
  beam.add(part(G.cyl8, new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: blade, emissiveIntensity: 4.5 }), .022, 1.1, .022, 0, .55, 0, false));
  beam.add(part(G.cyl8, new THREE.MeshBasicMaterial({ color: blade, transparent: true, opacity: .4, blending: THREE.AdditiveBlending, depthWrite: false }), .065, 1.14, .065, 0, .55, 0, false));
  return { g, air, pivot, inner, body, arm, beam, legL, legR, x: 0, z: 0, yaw: 0, ph: 0, fade: 0, th: -.9, rz: 0, lockYaw: null, px: 0, pz: 0 };
}

type Phase = 'idle' | 'walk' | 'ignite' | 'fight' | 'yield' | 'bow' | 'leave';
const ease = (p: number) => { const q = Math.min(1, Math.max(0, p)); return q * q * (3 - 2 * q); };
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

/** Where a move starts: the attacker X and defender Y, u the unit vector from X to Y, n square to it (u turned left). */
interface Set0 { X: Fighter; Y: Fighter; x0: number; z0: number; y0x: number; y0z: number; ux: number; uz: number; nx: number; nz: number; side: number }
/** A move: how long, what it does to both at progress p (0..1), and when blades meet (progress, height; 'ground': the
 * attacker's blade bites the sand in front of them). */
interface Move { name: string; dur: number; /** when the defender aims a parry at the attacker's blade (progress from, to) */ parry: [number, number] | null; /** the attacker's blade bites the sand */ ground?: number; run(p: number, s: Set0, t: number): void }
const at = (F: Fighter, x: number, z: number) => { F.x = x; F.z = z; };

const MOVES: Move[] = [
  { name: 'combo', dur: 1.35, parry: [0, .97], run(p, s) {
    // three quick strikes high, across, low; the other gives ground parrying each
    const k = ease(p * 1.3); at(s.X, s.x0 + s.ux * .55 * k, s.z0 + s.uz * .55 * k); at(s.Y, s.y0x + s.ux * .45 * k, s.y0z + s.uz * .45 * k);
    const i = Math.min(2, Math.floor(p * 3)), q = p * 3 - i, side = [.85, -.85, .25][i];
    s.X.th = q < .4 ? lerp(-1.2, -2.4, q / .4) : lerp(-2.4, -.7, (q - .4) / .6); s.X.rz = side;
    s.Y.th = [-2.0, -1.6, -1.05][i]; s.Y.rz = -side * .8;
  } },
  { name: 'leap', dur: 1.3, parry: [.2, .7], run(p, s) {
    // a flip clean over the other's head, striking down at the top; the other crouches with the blade up overhead
    const k = ease(p); at(s.X, lerp(s.x0, s.y0x + s.ux * 1.7, k), lerp(s.z0, s.y0z + s.uz * 1.7, k));
    s.X.air.position.y = 2.5 * Math.sin(p * Math.PI); s.X.pivot.rotation.x = TAU * k; s.X.lockYaw = Math.atan2(s.ux, s.uz);
    s.X.th = p < .5 ? lerp(-1, -2.7, p / .5) : lerp(-2.7, -.8, (p - .5) / .5); s.X.rz = 0;
    s.Y.inner.scale.y = 1 - .22 * Math.sin(p * Math.PI); s.Y.th = -2.95; s.Y.rz = 0;
  } },
  { name: 'spin', dur: 1.05, parry: null, run(p, s) {
    // a full spinning slash at waist height; the other backflips out of reach
    at(s.X, s.x0 + s.ux * .5 * Math.sin(p * Math.PI), s.z0 + s.uz * .5 * Math.sin(p * Math.PI));
    s.X.pivot.rotation.y = TAU * ease(p); s.X.th = -1.57; s.X.rz = 1.35;
    const k = ease(p); at(s.Y, s.y0x + s.ux * 1.4 * k, s.y0z + s.uz * 1.4 * k);
    s.Y.air.position.y = 1.35 * Math.sin(p * Math.PI); s.Y.pivot.rotation.x = -TAU * k; s.Y.th = -.6; s.Y.rz = 0;
  } },
  { name: 'bind', dur: 2.1, parry: [0, .84], run(p, s, t) {
    // blades locked, the pair sliding round together while sparks pour off the cross, then both push off with a hop
    const mx = (s.x0 + s.y0x) / 2, mz = (s.z0 + s.y0z) / 2, k = ease(p / .15), e = ease((p - .82) / .18), gap = .55 + 1.3 * e;
    const sl = .45 * Math.sin(Math.min(p, .82) / .82 * TAU * 1.5) * (1 - e), ox = s.nx * sl, oz = s.nz * sl;
    at(s.X, lerp(s.x0, mx - s.ux * gap + ox, k), lerp(s.z0, mz - s.uz * gap + oz, k));
    at(s.Y, lerp(s.y0x, mx + s.ux * gap + ox, k), lerp(s.y0z, mz + s.uz * gap + oz, k));
    const tr = Math.sin(t * 43) * .04; s.X.th = -1.75 + tr; s.X.rz = .5; s.Y.th = -1.75 - tr; s.Y.rz = -.5;
    for (const F of [s.X, s.Y]) F.air.position.y = .55 * Math.sin(e * Math.PI);
  } },
  { name: 'roll', dur: 1.15, parry: null, ground: .55, run(p, s) {
    // a two-handed overhead blow; the other cartwheels sideways clear of it and the blade bites the sand
    const k = ease(p * 1.6); at(s.X, s.x0 + s.ux * .55 * k, s.z0 + s.uz * .55 * k);
    s.X.th = p < .4 ? lerp(-1, -2.9, p / .4) : lerp(-2.9, -.3, ease((p - .4) / .2)); s.X.rz = 0;
    const r = ease(p / .85); at(s.Y, s.y0x + s.nx * s.side * 1.6 * r, s.y0z + s.nz * s.side * 1.6 * r);
    s.Y.pivot.rotation.z = -s.side * TAU * r; s.Y.air.position.y = .25 * Math.sin(r * Math.PI); s.Y.th = -.4; s.Y.rz = 0;
  } },
  { name: 'charge', dur: 1.55, parry: [.35, .8], run(p, s) {
    // both give ground, then rush in, clash in the middle and run on past each other
    const b = ease(p / .3), q = ease((p - .3) / .7), off = .45 * Math.sin(q * Math.PI);
    const ax = s.x0 - s.ux * .8 * b, az = s.z0 - s.uz * .8 * b, bx = s.y0x + s.ux * .8 * b, bz = s.y0z + s.uz * .8 * b;
    at(s.X, lerp(ax, s.y0x + s.ux * .6, q) + s.nx * off, lerp(az, s.y0z + s.uz * .6, q) + s.nz * off);
    at(s.Y, lerp(bx, s.x0 - s.ux * .6, q) - s.nx * off, lerp(bz, s.z0 - s.uz * .6, q) - s.nz * off);
    if (p > .3) { s.X.lockYaw = Math.atan2(s.ux, s.uz); s.Y.lockYaw = Math.atan2(-s.ux, -s.uz); }
    const sw = p < .5 ? -1.2 : -1.6; s.X.th = sw; s.X.rz = p < .55 ? -.4 : 1.1; s.Y.th = sw; s.Y.rz = p < .55 ? .4 : -1.1;
  } },
];

/** The distance between segments p1-q1 and p2-q2; c: the middle of the closest points. */
function segDist(p1: THREE.Vector3, q1: THREE.Vector3, p2: THREE.Vector3, q2: THREE.Vector3, c: THREE.Vector3): number {
  const d1x = q1.x - p1.x, d1y = q1.y - p1.y, d1z = q1.z - p1.z, d2x = q2.x - p2.x, d2y = q2.y - p2.y, d2z = q2.z - p2.z, rx = p1.x - p2.x, ry = p1.y - p2.y, rz = p1.z - p2.z;
  const a = d1x * d1x + d1y * d1y + d1z * d1z, e = d2x * d2x + d2y * d2y + d2z * d2z, f = d2x * rx + d2y * ry + d2z * rz, cc = d1x * rx + d1y * ry + d1z * rz, b = d1x * d2x + d1y * d2y + d1z * d2z;
  const den = a * e - b * b; let s = den > 1e-9 ? Math.min(1, Math.max(0, (b * f - cc * e) / den)) : 0, t = (b * s + f) / e;
  if (t < 0) { t = 0; s = Math.min(1, Math.max(0, -cc / a)); } else if (t > 1) { t = 1; s = Math.min(1, Math.max(0, (b - cc) / a)); }
  const x1 = p1.x + d1x * s, y1 = p1.y + d1y * s, z1 = p1.z + d1z * s, x2 = p2.x + d2x * t, y2 = p2.y + d2y * t, z2 = p2.z + d2z * t;
  c.set((x1 + x2) / 2, (y1 + y2) / 2, (z1 + z2) / 2); return Math.hypot(x1 - x2, y1 - y2, z1 - z2);
}

export function makeDuel(ctx: SceneCtx, on: () => boolean) {
  const { scene, camera, reduced } = ctx;
  const A = fighter('#d9c9a8', '#bfae8c', AMBER), B = fighter('#3a302b', '#2a221e', CYAN), both = [A, B];
  const light = new THREE.PointLight('#ffffff', 0, 10, 1.6); scene.add(light); // always in the scene, so adding it never recompiles shaders
  const sparkM = new THREE.MeshStandardMaterial({ color: '#fff4cc', emissive: '#fff0b0', emissiveIntensity: 5 });
  const sandM = new THREE.MeshStandardMaterial({ color: '#e2c08a', emissive: '#ffb060', emissiveIntensity: 1.2 });
  const sparks = Array.from({ length: 60 }, () => { const m = part(G.sph, sparkM, .04, .04, .04, 0, 0, 0, false); m.visible = false; scene.add(m); return { m, v: new THREE.Vector3(), life: 0 }; });
  let phase: Phase = 'idle', pt = 0, wait = 15 + Math.random() * 15, cx = 0, cz = 0, ax = 1, az = 0, psi = 0, spin = 1, loser = A;
  let move: Move | null = null, mt = 0, set0: Set0 | null = null, lastMove = '', circleFor = 0, finale = false, flash = 0, moves = 0;
  const v = new THREE.Vector3(), cA = new THREE.Color(AMBER), cB = new THREE.Color(CYAN), white = new THREE.Color('#ffffff');

  function burst(x: number, y: number, z: number, n: number, sand = false, f = 1) {
    let k = 0;
    for (const s of sparks) if (s.life <= 0 && k < n) {
      k++; s.life = .3 + Math.random() * .35; s.m.position.set(x, y, z); s.m.material = sand ? sandM : sparkM;
      s.v.set(Math.random() - .5, Math.random() * .9 + .2, Math.random() - .5).multiplyScalar(sand ? 3.5 : 5); s.m.visible = true;
    }
    flash = Math.max(flash, f);
  }
  const seen = () => DUEL_SPOTS.filter(([x, z]) => { v.set(x, heightAt(x, z) + 1, z).project(camera); return Math.abs(v.x) < .8 && Math.abs(v.y) < .8; });
  const pose0 = (F: Fighter) => { F.air.position.y = 0; F.pivot.rotation.set(0, 0, 0); F.inner.scale.y = 1; F.lockYaw = null; };
  function start(at?: [number, number]): boolean {
    const s = at ? [at] : seen();
    if (!s.length) return false;
    [cx, cz] = s[Math.floor(Math.random() * s.length)];
    // walk in across the gap, one from each side (never from the town side: the landing bays are that way)
    const ends = duelEnds([cx, cz]), sw = Math.random() < .5 ? 1 : 0; [A.x, A.z] = ends[sw]; [B.x, B.z] = ends[1 - sw];
    ax = (B.x - A.x) / 18; az = (B.z - A.z) / 18; psi = Math.atan2(-az, -ax); spin = Math.random() < .5 ? 1 : -1;
    for (const F of both) { F.fade = 0; F.beam.scale.y = .001; F.body.position.y = 0; F.body.rotation.x = 0; F.arm.rotation.set(-.9, 0, 0); F.th = -.9; F.rz = 0; pose0(F); scene.add(F.g); }
    loser = Math.random() < .5 ? A : B; phase = 'walk'; pt = 0; move = null; finale = false; moves = 0; clashes = 0; return true;
  }
  function stop() { for (const F of both) scene.remove(F.g); light.intensity = 0; phase = 'idle'; move = null; wait = 45 + Math.random() * 75; }

  /** Walk toward (gx, gz); true when there. */
  function step(F: Fighter, gx: number, gz: number, speed: number, dt: number): boolean {
    const dx = gx - F.x, dz = gz - F.z, d = Math.hypot(dx, dz);
    if (d < .03) return true;
    const s = Math.min(d, speed * dt); F.x += dx / d * s; F.z += dz / d * s; if (d > .3) F.yaw = Math.atan2(dx, dz);
    return false;
  }
  function begin(m: Move, X: Fighter) {
    const Y = X === A ? B : A, dx = Y.x - X.x, dz = Y.z - X.z, d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d;
    set0 = { X, Y, x0: X.x, z0: X.z, y0x: Y.x, y0z: Y.z, ux, uz, nx: -uz, nz: ux, side: Math.random() < .5 ? 1 : -1 };
    move = m; mt = 0; lastMove = m.name; moves++;
  }
  // a blade as a segment in the world: from the hilt to the tip
  const a0 = new THREE.Vector3(), a1 = new THREE.Vector3(), b0 = new THREE.Vector3(), b1 = new THREE.Vector3(), o0 = new THREE.Vector3(), o1 = new THREE.Vector3();
  const tA = new THREE.Vector3(), tB = new THREE.Vector3(), cp = new THREE.Vector3(), s0 = new THREE.Vector3(), s1 = new THREE.Vector3();
  let touch = false, clashes = 0;
  const seg = (F: Fighter, p: THREE.Vector3, q: THREE.Vector3) => { F.beam.localToWorld(p.set(0, .05, 0)); F.beam.localToWorld(q.set(0, 1.1, 0)); };
  /** The parry: the arm pose (raise, sideways) that brings this blade across the other's, from a grid of poses, as this frame's target. */
  function solve(F: Fighter, p: THREE.Vector3, q: THREE.Vector3) {
    const rx = F.arm.rotation.x, rz = F.arm.rotation.z; let best = Infinity, bth = F.th, brz = F.rz;
    for (let th = -3; th <= -.35; th += .33) for (let z = -1.3; z <= 1.31; z += .325) {
      F.arm.rotation.x = th; F.arm.rotation.z = z; F.arm.updateMatrixWorld(true); seg(F, s0, s1);
      // cross near the middle of both blades, and prefer a pose close to the one held (no wild swaps)
      const d = segDist(s0, s1, p, q, cp) + .04 * Math.hypot(th - rx, z - rz);
      if (d < best) { best = d; bth = th; brz = z; }
    }
    F.arm.rotation.x = rx; F.arm.rotation.z = rz; F.arm.updateMatrixWorld(true); F.th = bth; F.rz = brz;
  }
  function pick(): Move { const c = MOVES.filter(m => m.name !== lastMove); return c[Math.floor(Math.random() * c.length)]; }

  function frame(dt: number, t: number) {
    for (const s of sparks) if (s.life > 0) { s.life -= dt; s.v.y -= 9 * dt; s.m.position.addScaledVector(s.v, dt); if (s.life <= 0) s.m.visible = false; }
    flash = Math.max(0, flash - dt * 6);
    if (phase === 'idle') { if (reduced) return; wait -= dt; if (wait <= 0) { if (on() && start()) return; wait = 8; } return; }
    if (reduced) { stop(); return; }
    pt += dt;
    for (const F of both) { F.px = F.x; F.pz = F.z; }
    let parryer: Fighter | null = null;
    const face = (F: Fighter, O: Fighter) => { F.yaw = Math.atan2(O.x - F.x, O.z - F.z); };
    const gy = heightAt(cx, cz);
    if (phase === 'walk') {
      const dA = step(A, cx - ax * 1.6, cz - az * 1.6, 1.5, dt), dB = step(B, cx + ax * 1.6, cz + az * 1.6, 1.5, dt);
      if (dA && dB) { face(A, B); face(B, A); phase = 'ignite'; pt = 0; }
    } else if (phase === 'ignite') {
      const k = Math.min(1, pt / .45); A.beam.scale.y = k; B.beam.scale.y = Math.min(1, Math.max(.001, (pt - .35) / .45));
      A.th = B.th = -1.3; if (pt > 1.4) { phase = 'fight'; pt = 0; circleFor = .5; }
    } else if (phase === 'fight') {
      if (move && set0) {
        const before = mt / move.dur; mt += dt; const p = Math.min(1, mt / move.dur);
        for (const F of both) pose0(F);
        move.run(p, set0, t);
        if (move.ground !== undefined && before < move.ground && p >= move.ground) { const X = set0.X; burst(X.x + set0.ux * 1.1, heightAt(X.x, X.z) + .05, X.z + set0.uz * 1.1, 10, true, .5); }
        if (move.parry && p >= move.parry[0] && p <= move.parry[1]) parryer = set0.Y;
        if (p >= 1) {
          for (const F of both) pose0(F);
          if (finale) burst(loser.x, gy + 1.2, loser.z, 18); // the last strike knocks the loser's blade out
          move = null; set0 = null; circleFor = .45 + Math.random() * .6;
          if (finale) { phase = 'yield'; pt = 0; }
          // where the circling picks up: the line between them as it is now
          psi = Math.atan2(B.z - A.z, B.x - A.x) + Math.PI; cx = (A.x + B.x) / 2; cz = (A.z + B.z) / 2;
        }
      } else {
        // circle each other, blades on guard, until the next move; a move from wherever they stand
        psi += spin * dt * (.7 + .35 * Math.sin(t * .8)); if (Math.random() < dt * .3) spin = -spin;
        const ox = Math.cos(psi) * 1.15, oz = Math.sin(psi) * 1.15;
        step(A, cx + ox, cz + oz, 3.2, dt); step(B, cx - ox, cz - oz, 3.2, dt);
        A.th = -1.25 + Math.sin(t * 3) * .1; B.th = -1.25 + Math.sin(t * 3 + 2) * .1; A.rz = .25; B.rz = -.25;
        circleFor -= dt;
        if (circleFor <= 0) {
          // time's up: the winner's combo knocks the loser's blade out
          if (pt > 15 && moves >= 4) { finale = true; begin(MOVES[0], loser === A ? B : A); }
          else begin(pick(), Math.random() < .5 ? A : B);
        }
      }
      // keep the fight on its ground: the circle's centre drifts back toward the duel spot
      if (!move) { cx += (DUEL_C[0] - cx) * Math.min(1, dt * .5); cz += (DUEL_C[1] - cz) * Math.min(1, dt * .5); }
      for (const F of both) { const O = F === A ? B : A; if (F.lockYaw !== null) F.yaw = F.lockYaw; else face(F, O); }
    } else if (phase === 'yield') {
      // the loser's blade goes out and they sink to one knee; the winner holds, then puts the blade away
      const W = loser === A ? B : A;
      loser.beam.scale.y = Math.max(.001, loser.beam.scale.y - dt * 4); loser.body.position.y = Math.max(-.28, loser.body.position.y - dt * .9);
      loser.th = -.2; loser.rz = 0; W.th = -1.1; W.rz = 0;
      if (pt > 1.6) W.beam.scale.y = Math.max(.001, W.beam.scale.y - dt * 2.5);
      if (pt > 2.6) { phase = 'bow'; pt = 0; }
    } else if (phase === 'bow') {
      loser.body.position.y = Math.min(0, loser.body.position.y + dt * .9);
      const b = Math.sin(Math.min(1, pt / 1.8) * Math.PI) * .45; for (const F of both) { F.body.rotation.x = b; F.th = -.4; F.rz = 0; }
      if (pt > 2) { phase = 'leave'; pt = 0; ax = (B.x - A.x) / (Math.hypot(B.x - A.x, B.z - A.z) || 1); az = (B.z - A.z) / (Math.hypot(B.x - A.x, B.z - A.z) || 1); }
    } else if (phase === 'leave') {
      step(A, A.x - ax * 5, A.z - az * 5, 1.4, dt); step(B, B.x + ax * 5, B.z + az * 5, 1.4, dt);
      if (pt > 3.5) for (const F of both) F.fade = Math.max(0, F.fade - dt * .8);
      if (pt > 3.5 && A.fade <= 0) { stop(); return; }
    }
    if (phase !== 'leave') for (const F of both) F.fade = Math.min(1, F.fade + dt * 1.2);
    for (const F of both) { F.g.position.set(F.x, heightAt(F.x, F.z), F.z); F.g.rotation.y = F.yaw; F.g.scale.setScalar(Math.max(.001, F.fade)); }
    if (parryer) { const O = parryer === A ? B : A; O.g.updateMatrixWorld(true); parryer.g.updateMatrixWorld(true); seg(O, o0, o1); solve(parryer, o0, o1); }
    for (const F of both) {
      F.arm.rotation.x += (F.th - F.arm.rotation.x) * Math.min(1, dt * 24); F.arm.rotation.z += (F.rz - F.arm.rotation.z) * Math.min(1, dt * 20);
      // legs: stride with the ground covered, tucked in the air
      const sp = Math.hypot(F.x - F.px, F.z - F.pz) / Math.max(dt, 1e-4), up = F.air.position.y > .08;
      F.ph += dt * 9 * Math.min(1.6, sp / 1.5);
      const sw = up ? 0 : sp > .2 ? Math.sin(F.ph) * .5 : 0, tuck = up ? -1.1 : 0;
      F.legL.rotation.x = sw + tuck; F.legR.rotation.x = -sw + tuck;
      F.g.updateMatrixWorld(true);
    }
    // sparks only where the blades really meet: a new touch is a clash; blades held crossed and sliding sizzle
    if (A.beam.scale.y > .9 && B.beam.scale.y > .9) {
      seg(A, a0, a1); seg(B, b0, b1); const d = segDist(a0, a1, b0, b1, cp);
      const mv = Math.max(a1.distanceTo(tA), b1.distanceTo(tB)) / Math.max(dt, 1e-4); // the faster tip, m/s
      if (d < .09) { if (!touch && mv > .8) { burst(cp.x, cp.y, cp.z, 9); clashes++; } else if (touch && mv > .5 && Math.random() < dt * 14) burst(cp.x, cp.y, cp.z, 2, false, .4); touch = true; }
      else if (d > .16) touch = false;
      tA.copy(a1); tB.copy(b1);
    } else touch = false;
    // the blades light the sand; every clash flashes white
    const lit = Math.max(A.beam.scale.y, B.beam.scale.y);
    light.position.set((A.x + B.x) / 2, gy + 1.8, (A.z + B.z) / 2); light.color.copy(cA).lerp(cB, .5).lerp(white, flash);
    light.intensity = lit > .01 ? 6 * lit + 30 * flash : 0;
  }
  let DUEL_C: [number, number] = [0, 0];
  const start0 = start;
  // remember the duel ground itself: the circling drifts back to it after moves carry the pair off
  const startAt = (at?: [number, number]) => { const ok = start0(at); if (ok) DUEL_C = [cx, cz]; return ok; };
  const stats = () => ({ duel: phase, at: phase === 'idle' ? null : [Math.round(cx), Math.round(cz)], wait: Math.round(wait), move: move?.name ?? null, moves, clashes, winner: phase === 'idle' ? null : loser === A ? 'cyan' : 'amber' });
  /** Start one now (for checks); false when no duel ground is in view. */
  const now = () => phase === 'idle' && startAt();
  /** Start one now (the HUD button): on duel ground in view, or else on the ground nearest the view, flying the camera there. */
  function force(): boolean {
    if (reduced || phase !== 'idle') return false;
    // the gap nearest the view centre, and fly in close: from the overview the fighters are a few pixels tall
    const t = ctx.controls.target; let best = DUEL_SPOTS[0];
    for (const p of DUEL_SPOTS) if (Math.hypot(p[0] - t.x, p[1] - t.z) < Math.hypot(best[0] - t.x, best[1] - t.z)) best = p;
    ctx.flyTo(new THREE.Vector3(best[0], heightAt(best[0], best[1]), best[1]), { zoom: Math.max(camera.zoom, 2.4) });
    return startAt(best);
  }
  return { frame, stats, now, force };
}
