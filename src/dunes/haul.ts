// Water on its way to the depot. Every CAN_TOK tokens a farm makes, a canister (role colour) hops from the tower to
// the farm's pad. A hover-sled from the depot ring picks the pad up (six at a time) and glides back low over the sand, down
// the town's streets, to its own pad on the ring round the depot hall, and lobs them from there over the wall onto the pile inside.
// The sleds never fly: they hover HOVER over the ground the whole way, keep to the right of their lane, wait for a sled ahead
// and stop for anyone walking in front of them (folk.ts steps aside for sleds).
// All canisters, wherever they are, are one instanced mesh redrawn each frame.
import * as THREE from 'three';
import { clamp, damp } from '../common/math.js';
import type { SceneCtx } from '../common/types.js';
import type { Can, Farm, Sled } from './types.js';
import { G, sled } from './models.js';
import { heightAt, padSpot, pileSpot, pileN, PADCAP, PADZ, LOAD, holdSpot, HALL_R, PARK, ROAD_OBS, SLOTS, farmObs, DUEL_SPOTS, MAST, makeNav, type Obs,
  SETTLE_R, TOWN_STREETS, SLED_RING, SLED_INNER, SLED_MOUTH, SLED_LANE, SLED_DA, polarAt, ringArc, ringTo } from './terrain.js';
import { YARD, DEPOT, FLOOR, parkSpot } from './world.js';

const SMAX = 50, CAPI = 1200, LOADN = 6, VMAX = 9, HOVER = 1.15;
// the route planner: round the town's buildings, the hall, the mast, the duel grounds, every farm slot, and (as small posts the
// route keeps a sled's length from) the parking pads, so no sled runs over a parked one; SM: the sled's half width and room
const SM = .9, LANE = SLED_LANE, BOXL = 2.15, BOXW = 1.15; // two sleds' middles never closer along / across (2 long, 1.1 wide)
let nav: ReturnType<typeof makeNav> | null = null;
const NAV = () => nav ??= makeNav([
  ...ROAD_OBS, { x: YARD.x, z: YARD.z, r: HALL_R }, { x: MAST[0], z: MAST[1], r: .4 }, ...DUEL_SPOTS.map(([x, z]) => ({ x, z, r: 3.5 })), ...SLOTS.flatMap(farmObs),
  ...PARK.map(([x, z]) => ({ x, z, r: .9 })),
] as Obs[], SM);
/** A route from (ax, az) to its goal, cut into legs of at most 5 m and every point but the goal moved LANE to the right of the
 * way (keep right: two sleds meeting on a street pass each other, all along it, not only at its corners). */
function laneRoute(ax: number, az: number, pts: [number, number][]): [number, number][] {
  const all: [number, number][] = [[ax, az]], out: [number, number][] = [];
  for (const q of pts) { const [px, pz] = all[all.length - 1], n = Math.ceil(Math.hypot(q[0] - px, q[1] - pz) / 5); for (let i = 1; i <= n; i++) all.push([px + (q[0] - px) * i / n, pz + (q[1] - pz) * i / n]); }
  const dir = (i: number): [number, number] => { const dx = all[i + 1][0] - all[i][0], dz = all[i + 1][1] - all[i][1], L = Math.hypot(dx, dz) || 1; return [dx / L, dz / L]; };
  for (let i = 1; i < all.length; i++) {
    if (i === all.length - 1) { out.push(all[i]); break; }
    const [ux, uz] = dir(i - 1), [vx, vz] = dir(i); let nx = -(uz + vz), nz = ux + vx; const L = Math.hypot(nx, nz); // right of the mean direction
    if (L < .2) { out.push(all[i]); continue; } nx /= L; nz /= L;
    const k = LANE / Math.max(.5, (-uz) * nx + ux * nz); out.push([all[i][0] + nx * k, all[i][1] + nz * k]);
  }
  return out;
}
/** A route from (ax, az) to (tx, tz) by the town's sled lanes (terrain.ts): out of town by the plaza ring (one-way) and an
 * avenue's out lane, into town by an avenue's in lane and the ring; over the sand round everything in the way (laneRoute). Of the
 * six avenues it takes the one that makes the way shortest. */
const R0 = SETTLE_R + .5, AV = TOWN_STREETS.radial.map(r => r.a);
const sand = (ax: number, az: number, tx: number, tz: number) => laneRoute(ax, az, NAV().route(ax, az, tx, tz));
const arcLen = (a0: number, a1: number) => (a0 - ringTo(a0, a1)) * SLED_RING;
const dist = (p: [number, number], x: number, z: number) => Math.hypot(p[0] - x, p[1] - z);
const nearestAv = (x: number, z: number) => { const a = Math.atan2(z, x); let k = 0; AV.forEach((b, i) => { if (Math.cos(a - b) > Math.cos(a - AV[k])) k = i; }); return k; };
const best = (cost: (k: number) => number) => AV.reduce((k, _, i) => cost(i) < cost(k) ? i : k, 0);
function plan(ax: number, az: number, tx: number, tz: number): [number, number][] {
  const rA = Math.hypot(ax, az), rT = Math.hypot(tx, tz);
  if (rA > R0 && rT > R0) return sand(ax, az, tx, tz);
  // an avenue's middle line from r0 to r1, and the sand route from its mouth: laneRoute moves the whole line into the lane, the
  // corner at the mouth mitred, so a sled turning off towards a farm beside the avenue keeps to its side of the one coming in
  const mid = (k: number, r0: number, r1: number) => { const n = Math.max(1, Math.ceil(Math.abs(r1 - r0) / 5)), q: [number, number][] = []; for (let i = 1; i <= n; i++) q.push(polarAt(AV[k], r0 + (r1 - r0) * i / n)); return q; };
  const mouth = (k: number) => polarAt(AV[k], SLED_MOUTH);
  const P: [number, number][] = [];
  let ring: number; // where the sled is on the plaza ring (its angle)
  if (rA > R0) { // from the sand: in by the avenue that makes the way shortest
    const tA = Math.atan2(tz, tx), k = best(i => dist(mouth(i), ax, az) + arcLen(AV[i] - SLED_DA, tA)), [mx, mz] = mouth(k);
    ring = AV[k] - SLED_DA; P.push(...laneRoute(ax, az, [...NAV().route(ax, az, mx, mz), ...mid(k, SLED_MOUTH, SLED_INNER), polarAt(ring, SLED_RING)]));
  } else if (rA > SLED_INNER) { // on an avenue (in town): on out along it when the goal is out that way, else in to the ring
    // which lane it is in (+ the out lane): a sled never turns round across the street. One in the out lane that must go back in
    // drives on out and turns on the sand past the mouth; one in the in lane whose goal lies out this avenue goes on in, round the ring
    const k = nearestAv(ax, az), [mx, mz] = mouth(k), off = -ax * Math.sin(AV[k]) + az * Math.cos(AV[k]);
    const outWay = rT > R0 && nearestAv(tx, tz) === k;
    if (outWay && off > -.3) return laneRoute(ax, az, [...mid(k, rA, SLED_MOUTH), ...NAV().route(mx, mz, tx, tz)]);
    if (!outWay && off > .3) { const T = polarAt(AV[k], R0 + 2.5); return [...laneRoute(ax, az, [...mid(k, rA, SLED_MOUTH), T]), ...plan(T[0], T[1], tx, tz)]; }
    ring = AV[k] - SLED_DA; P.push(...laneRoute(ax, az, [...mid(k, rA, SLED_INNER), polarAt(ring, SLED_RING)]));
  } else { ring = Math.atan2(az, ax); P.push(polarAt(ring, SLED_RING)); }
  if (rT > R0) { // out: round the ring (one way) to the avenue that makes the way shortest, out along it, over the sand
    const k = best(i => arcLen(ring, AV[i] + SLED_DA) + dist(mouth(i), tx, tz)), [mx, mz] = mouth(k), e = AV[k] + SLED_DA;
    P.push(...ringArc(ring, e)); const [ex, ez] = polarAt(e, SLED_RING);
    P.push(...laneRoute(ex, ez, [...mid(k, SLED_INNER, SLED_MOUTH), ...NAV().route(mx, mz, tx, tz)]));
  } else { P.push(...ringArc(ring, Math.atan2(tz, tx)), [tx, tz]); }
  return P;
}
interface Drop { c: THREE.Color; from: THREE.Vector3; to: THREE.Vector3; t: number }

/** Someone walking about town (folk.ts): a sled stops for them; wait > 0: standing about (nudged on when in a sled's way). */
export interface Walker { x: number; z: number; wait: number; held: boolean }
export function makeHaul(ctx: SceneCtx, farms: Map<string, Farm>, total: () => number) {
  const { scene, reduced } = ctx;
  const inst = new THREE.InstancedMesh(G.can, new THREE.MeshStandardMaterial({ roughness: .45, metalness: .3 }), CAPI);
  inst.castShadow = true; inst.receiveShadow = true; inst.frustumCulled = false; inst.count = 0; scene.add(inst);
  inst.setColorAt(0, new THREE.Color('#fff'));
  const sleds: Sled[] = [], drops: Drop[] = [];

  // the fleet: setting sleds (1..SMAX, default one per parking spot). Past the spots the sleds park in tiers, TIER higher over the same spots;
  // a smaller fleet: the parked sled with the highest spot leaves (frame)
  const TIER = 3.2, cap = () => { try { return window.CWFun ? clamp(window.CWFun.get('sleds'), 1, SMAX) : PARK.length; } catch (e) { return PARK.length; } };
  const homeY = (S: Sled) => Math.floor(S.home / PARK.length) * TIER; // above the ground at its spot
  let sid = 0;
  function newSled(): Sled {
    let i = 0; while (sleds.some(o => o.home === i)) i++; const [x, z] = parkSpot(i), P = sled(); scene.add(P.g);
    const S: Sled = { id: ++sid, P, x, z, y: heightAt(x, z) + HOVER, yaw: Math.atan2(DEPOT.x - x, DEPOT.z - z), v: 0, home: i, st: 'park', F: null, from: null, cargo: [], tm: 0, path: [], gx: x, gz: z, wt: 0 };
    S.y += homeY(S); sleds.push(S); return S;
  }
  for (let i = 0, n = Math.min(3, cap()); i < n; i++) newSled();

  /** A new canister from a tower: it hops onto the farm's pad (when the pad is full, it goes straight to the total). */
  function emit(F: Farm, c: THREE.Color, from: THREE.Vector3) { F.n = (F.n || 0) + 1; if (F.q.length < PADCAP) F.q.push({ c, from, t: 0 }); }
  // how many sleds a farm gets at once: one per load on its pad and one per load it fills in 20 s (canisters a second, sampled every 4 s),
  // up to MAXPER: one loads while the other waits on the sand beside the pad (holdAt); more would queue into a knot at the town edge
  const MAXPER = 2, want = (F: Farm) => Math.min(MAXPER, Math.max(1, Math.ceil(F.q.length / LOADN) + Math.floor((F.rate || 0) * 20 / LOADN)));
  let rateT = 0;
  const holdAt = (F: Farm, k: number) => { const [x, z] = holdSpot(F.S, k); return tgt.set(x, 0, z); };
  /** Carried over from the last view: canisters waiting on this farm's pad. */
  function restore(F: Farm, cols: THREE.Color[]) { for (const c of cols) if (F.q.length < PADCAP) F.q.push({ c, from: null, t: 1 }); }

  const tgt = new THREE.Vector3();
  const turn = (S: Sled, want: number, k: number) => { let dy = want - S.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2; S.yaw += dy * Math.min(1, k); return dy; };
  /** Another moving sled in front of S, in its lane: S waits. Two that block each other: the older one goes. */
  // in front in its lane, or close by and not behind (two ways merging)
  const ahead = (S: Sled, O: Sled, hx: number, hz: number) => { const rx = O.x - S.x, rz = O.z - S.z, lon = rx * hx + rz * hz; return (lon > .3 && lon < 2.8 && Math.abs(-rx * hz + rz * hx) < 1.15) || (lon > -.3 && rx * rx + rz * rz < 2.25); };
  const moving = (O: Sled) => (O.st === 'out' || O.st === 'back') && O.path.length > 0;
  let people: () => Walker[] = () => [];
  /** What S waits for, if anything: someone on foot in its lane, or a moving sled ahead (id 0: a person). */
  type Block = { x: number; z: number; id: number; still: boolean };
  function blocked(S: Sled, hx: number, hz: number): Block | null {
    // anyone on foot in front, in the sled's lane: always wait (someone standing there long enough moves on)
    for (const q of people()) {
      if (q.held) continue; const rx = q.x - S.x, rz = q.z - S.z, lon = rx * hx + rz * hz;
      if ((lon > 0 && lon < 3.2 && Math.abs(-rx * hz + rz * hx) < 1.05) || (lon > -.4 && rx * rx + rz * rz < 1.9)) { if (S.wt > 1.5 && q.wait > 0) q.wait = Math.min(q.wait, .01); return { x: q.x, z: q.z, id: 0, still: q.wait > 0 }; }
    }
    // the plaza ring has right of way: a sled about to join it (from its pad, or off an avenue) waits where it is, off the ring,
    // while a sled comes round toward its joining point (the ring runs one way, toward a smaller angle)
    const rS = Math.hypot(S.x, S.z), J = S.path[0];
    if (J && Math.abs(rS - SLED_RING) > .6 && Math.abs(Math.hypot(J[0], J[1]) - SLED_RING) < .3 && Math.hypot(J[0] - S.x, J[1] - S.z) < 4) {
      const aJ = Math.atan2(J[1], J[0]);
      for (const O of sleds) {
        if (O === S || !moving(O) || (O.v < .05 && O.wt > 1) || Math.abs(Math.hypot(O.x, O.z) - SLED_RING) > .6) continue;
        let da = Math.atan2(O.z, O.x) - aJ; while (da > Math.PI) da -= Math.PI * 2; while (da < -Math.PI) da += Math.PI * 2;
        if (da > -1.3 / SLED_RING && da < 5 / SLED_RING) return { x: O.x, z: O.z, id: O.id, still: false };
      }
      // two about to join it at the same spot: one off an avenue (outside the ring) goes before one leaving its pad (inside);
      // two from the same side: the older first
      for (const O of sleds) {
        const K = O.path[0]; if (O === S || !moving(O) || !K || (O.v < .05 && O.wt > 1)) continue;
        const rO = Math.hypot(O.x, O.z);
        if (Math.abs(rO - SLED_RING) < .6 || Math.abs(Math.hypot(K[0], K[1]) - SLED_RING) > .3 || Math.hypot(K[0] - J[0], K[1] - J[1]) > 4 || Math.hypot(K[0] - O.x, K[1] - O.z) > 4) continue;
        const oFirst = (rO > SLED_RING) !== (rS > SLED_RING) ? rO > SLED_RING : O.id < S.id;
        if (oFirst) return { x: O.x, z: O.z, id: O.id, still: false };
      }
    }
    for (const O of sleds) {
      if (O === S || !moving(O) || !ahead(S, O, hx, hz)) continue;
      const ox = O.path[0][0] - O.x, oz = O.path[0][1] - O.z, oL = Math.hypot(ox, oz) || 1;
      if (O.id > S.id && ahead(O, S, ox / oL, oz / oL)) continue; // we block each other: the older sled (S) goes
      return { x: O.x, z: O.z, id: O.id, still: false };
    }
    return null;
  }
  /** Would S at (x, z) overlap another sled, and be closer to it than now? Each sled is a 2 x 1.1 box; two boxes overlap when the
   * other's middle is in a box BOXL x BOXW round S's middle, along S's heading (two sleds in their lanes pass 1.2 apart). */
  const near = (S: Sled, x: number, z: number) => {
    const hx = Math.sin(S.yaw), hz = Math.cos(S.yaw);
    return sleds.some(O => {
      if (O === S) return false; const rx = O.x - x, rz = O.z - z, lon = Math.abs(rx * hx + rz * hz), lat = Math.abs(-rx * hz + rz * hx);
      return lat < BOXW && lon < BOXL - (BOXL - BOXW) * Math.abs(Math.sin(O.yaw - S.yaw)) && rx * rx + rz * rz < (O.x - S.x) ** 2 + (O.z - S.z) ** 2;
    });
  };
  /** A knot (S stuck 2 s): S gives way when what blocks it is on foot, stands still, or is an older sled. It backs away from it,
   * then plans its way again round it, by a point beside it on the clear side. */
  function giveWay(S: Sled, B: Block, tx: number, tz: number, dt: number) {
    const ax = S.x - B.x, az = S.z - B.z, L = Math.hypot(ax, az) || 1, bx = S.x + ax / L * 1.4 * dt, bz = S.z + az / L * 1.4 * dt;
    if (L < 3 && NAV().clear(S.x, S.z, bx, bz) && !near(S, bx, bz)) { S.x = bx; S.z = bz; }
    if (S.wt < 3.2) return;
    S.wt = 0; const px = -az / L, pz = ax / L, R = 2.4;
    const side = ([1, -1] as const).map(k => [B.x + px * R * k, B.z + pz * R * k] as [number, number]).find(([x, z]) => NAV().clear(S.x, S.z, x, z) && NAV().clear(x, z, tx, tz));
    // in town the lanes are one way each: no way round, just the same lanes again (what blocks it moves on or is passed)
    S.path = Math.hypot(S.x, S.z) < R0 ? plan(S.x, S.z, tx, tz) : laneRoute(S.x, S.z, side ? [side, ...NAV().route(side[0], side[1], tx, tz)] : NAV().route(S.x, S.z, tx, tz));
  }
  /** Glide to (tx, tz) over the ground: a route round everything in the way (planned again when the goal changes), on the right of
   * the lane, HOVER over the sand, slowing for corners and the stop, waiting for a sled ahead; lift: hover that much higher at the
   * goal (parking tiers). True once it hovers there. */
  function moveTo(S: Sled, tx: number, tz: number, dt: number, lift = 0): boolean {
    if (reduced) { S.x = tx; S.z = tz; S.y = heightAt(tx, tz) + HOVER + lift; S.v = 0; S.path = []; S.gx = tx; S.gz = tz; return true; }
    if (Math.abs(S.gx - tx) > .05 || Math.abs(S.gz - tz) > .05 || (!S.path.length && Math.hypot(tx - S.x, tz - S.z) > .15)) { S.gx = tx; S.gz = tz; S.path = plan(S.x, S.z, tx, tz); }
    const P = S.path;
    while (P.length > 1 && Math.hypot(P[0][0] - S.x, P[0][1] - S.z) < 1.2) P.shift(); // a corner passed: on to the next
    let rest = 0; for (let i = 1; i < P.length; i++) rest += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
    const [wx, wz] = P.length ? P[0] : [tx, tz], dx = wx - S.x, dz = wz - S.z, d = Math.hypot(dx, dz); rest += d;
    const up = lift * clamp(1 - rest / 3, 0, 1), gy = heightAt(S.x, S.z) + HOVER + up;
    if (P.length <= 1 && d < .15) { S.x = tx; S.z = tz; S.v = 0; S.path = []; S.wt = 0; S.y = damp(S.y, heightAt(tx, tz) + HOVER + lift, 5, dt); return Math.abs(S.y - heightAt(tx, tz) - HOVER - lift) < .05; }
    const hx = dx / d, hz = dz / d, err = Math.abs(turn(S, Math.atan2(dx, dz), dt * 3.5));
    // as fast as the stop ahead allows, slow while the nose is still turning onto the way
    let vt = Math.min(VMAX, Math.sqrt(2 * 5 * rest) + .3) * Math.max(.15, Math.cos(Math.min(err, Math.PI / 2)));
    let B = blocked(S, hx, hz); if (B) vt = 0;
    S.v = vt > S.v ? Math.min(vt, S.v + 5 * dt) : Math.max(vt, S.v - 12 * dt);
    const s = Math.min(d, S.v * dt), nx = S.x + hx * s, nz = S.z + hz * s;
    // never into another sled: no step that ends closer than GAP to one and closer than before
    if (near(S, nx, nz)) { S.v = 0; if (!B) { const O = sleds.filter(o => o !== S).reduce((a, o) => Math.hypot(o.x - nx, o.z - nz) < Math.hypot(a.x - nx, a.z - nz) ? o : a); B = { x: O.x, z: O.z, id: O.id, still: !moving(O) }; } }
    else { S.x = nx; S.z = nz; }
    if (B && S.v < .05) { S.wt += dt; if (S.wt > 2 && (B.id === 0 || B.still || B.id < S.id)) giveWay(S, B, tx, tz, dt); } else S.wt = 0;
    S.y = damp(S.y, gy, 6, dt);
    return false;
  }
  const padWorld = (F: Farm, k: number, out: THREE.Vector3) => { const [x, y, z] = padSpot(k); return F.grp.localToWorld(out.set(x, y, PADZ + z)); };
  const pileTop = () => { const n = pileN(total()), [x, y, z] = pileSpot(Math.max(0, n - 1)); return tgt.set(YARD.x + x, y + FLOOR + .45, YARD.z + z).clone(); };

  function frame(dt: number, t: number) {
    // send a parked sled (or a new one) to every pad with canisters and no sled on its way
    rateT += dt; if (rateT >= 4) { for (const F of farms.values()) { const r = (F.n || 0) / rateT; F.rate = F.rate == null ? r : F.rate * .6 + r * .4; F.n = 0; } rateT = 0; }
    const N = cap();
    if (sleds.length > N) { const S = sleds.filter(o => o.st === 'park').sort((a, b) => b.home - a.home)[0]; if (S) { scene.remove(S.P.g); sleds.splice(sleds.indexOf(S), 1); } } // one a frame
    for (const F of farms.values()) {
      if (F.dying !== null || !F.q.length) continue;
      const mine = sleds.filter(S => S.F === F && (S.st === 'out' || S.st === 'load')).length;
      // a sled more only for what the ones on their way will not take (LOADN each)
      if (mine >= want(F) || (mine && F.q.length <= mine * LOADN)) continue;
      let best: Sled | null = null, bd = Infinity;
      for (const S of sleds) if (S.st === 'park') { const d = Math.hypot(S.x - F.grp.position.x, S.z - F.grp.position.z); if (d < bd) { bd = d; best = S; } }
      if (!best && sleds.length < N) best = newSled();
      if (best) { best.st = 'out'; best.F = F; best.from = F.id; F.sled = best; }
    }
    for (const S of sleds) {
      S.tm += dt;
      if (S.F && S.F.dying !== null && (S.st === 'out' || S.st === 'load')) { if (S.F.sled === S) S.F.sled = null; S.F = null; S.st = 'back'; }
      if (S.st === 'out' && S.F) { const F = S.F;
        // one sled at a time goes to the pad (the one loading, else the oldest on its way); the others wait beside it, in turn.
        // The pad is busy too while a loaded sled is still pulling away from it (the next would meet it nose to nose)
        F.grp.localToWorld(tgt.set(LOAD[0], 0, LOAD[1])); const lx = tgt.x, lz = tgt.z, dS = Math.hypot(S.x - lx, S.z - lz);
        const busy = sleds.some(o => o !== S && ((o.F === F && o.st === 'load') || (o.st === 'back' && o.from === F.id && Math.hypot(o.x - lx, o.z - lz) < 6)));
        const before = sleds.filter(o => o !== S && o.F === F && o.st === 'out' && (Math.hypot(o.x - lx, o.z - lz) < dS || (Math.hypot(o.x - lx, o.z - lz) === dS && o.id < S.id))).length;
        if (busy || before) { const k = before - (busy ? 0 : 1), h = holdAt(F, k); moveTo(S, h.x, h.z, dt); } // another one loads: wait beside the pad
        else { F.grp.localToWorld(tgt.set(LOAD[0], 0, LOAD[1])); if (moveTo(S, tgt.x, tgt.z, dt)) { S.st = 'load'; S.tm = 0; } } }
      else if (S.st === 'load' && S.F) {
        const F = S.F; const fx = F.grp.position.x, fz = F.grp.position.z; let dy = Math.atan2(fx - S.x, fz - S.z) - S.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2; S.yaw += dy * Math.min(1, dt * 4);
        if (S.tm > (reduced ? 0 : .26)) {
          S.tm = 0;
          if (F.q.length && S.cargo.length < LOADN) { const k = F.q.length - 1, c = F.q.pop()!; S.cargo.push({ c: c.c, from: padWorld(F, k, new THREE.Vector3()), t: reduced ? 1 : 0 }); }
          else { if (F.sled === S) F.sled = sleds.find(o => o !== S && o.F === F) || null; S.F = null; S.st = 'back'; }
        }
      } else if (S.st === 'back') {
        // home to its own pad on the ring round the hall, and unload there
        const [x, z] = parkSpot(S.home); if (moveTo(S, x, z, dt, homeY(S))) { S.st = 'unload'; S.tm = 0; }
      } else if (S.st === 'unload') {
        turn(S, Math.atan2(YARD.x - S.x, YARD.z - S.z), dt * 4); // nose to the hall
        if (S.tm > (reduced ? 0 : .2)) {
          S.tm = 0; const c = S.cargo.pop();
          if (c) { if (!reduced) drops.push({ c: c.c, from: S.P.g.localToWorld(S.P.slots[S.cargo.length].clone()), to: pileTop(), t: 0 }); }
          else { S.st = 'park'; S.from = null; }
        }
      }
      if (S.st === 'park' || S.st === 'load' || S.st === 'unload') { // hovering in place, bobbing a little
        const gy = heightAt(S.x, S.z) + (S.st === 'load' ? 0 : homeY(S)) + HOVER + (reduced ? 0 : Math.sin(t * 2.1 + S.id) * .09);
        S.y = reduced ? gy : damp(S.y, gy, 5, dt);
      }
      S.P.g.position.set(S.x, S.y, S.z); S.P.g.rotation.y = S.yaw; S.P.g.rotation.z = reduced ? 0 : Math.sin(t * 1.3 + S.id) * .03;
      S.P.glowM.emissiveIntensity = S.st === 'park' ? .8 : 1.9;
      S.P.g.updateMatrixWorld();
    }
    // draw every canister: on pads, hopping, on sleds, dropping into the pile
    let n = 0; const m4 = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Vector3();
    const put = (v: THREE.Vector3, c: THREE.Color) => { if (n >= CAPI) return; m4.makeTranslation(v.x, v.y, v.z); inst.setMatrixAt(n, m4); inst.setColorAt(n, c); n++; };
    const hop = (c: Can, to: THREE.Vector3, dur: number) => {
      if (c.from && c.t < 1) { c.t = Math.min(1, c.t + dt / dur); const k = c.t; p.lerpVectors(c.from, to, k); p.y += Math.sin(k * Math.PI) * Math.max(1.2, c.from.distanceTo(to) * .35); return p; }
      return to;
    };
    for (const F of farms.values()) { F.grp.updateMatrixWorld(); F.q.forEach((c, k) => put(hop(c, padWorld(F, k, q), 1.1), c.c)); }
    for (const S of sleds) S.cargo.forEach((c, k) => put(hop(c, S.P.g.localToWorld(q.copy(S.P.slots[k])), .3), c.c));
    for (let i = drops.length - 1; i >= 0; i--) { const D = drops[i]; D.t += dt / 1.1; if (D.t >= 1) { drops.splice(i, 1); continue; } p.lerpVectors(D.from, D.to, D.t); p.y += Math.sin(D.t * Math.PI) * Math.max(4.2, D.from.distanceTo(D.to) * .7); put(p, D.c); } // a lob over the wall and the roof ring
    inst.count = n; inst.instanceMatrix.needsUpdate = true; if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  }
  /** Canisters still on their way, by project: pads and sled loads (for the hand-over to the next view). */
  function inTransit(): [string, THREE.Color][] {
    const out: [string, THREE.Color][] = [];
    for (const F of farms.values()) for (const c of F.q) out.push([F.id, c.c]);
    for (const S of sleds) if (S.from && S.st !== 'unload') for (const c of S.cargo) out.push([S.from, c.c]);
    return out;
  }
  return { sleds, emit, restore, frame, inTransit, canisters: () => inst.count, setPeople: (f: () => Walker[]) => { people = f; } };
}
