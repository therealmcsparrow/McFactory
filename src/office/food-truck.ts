// Lunch food truck: now and then a food truck (a box truck with a serving hatch in its rear door and a striped awning) drives in
// over the through route, pulls over on the shoulder of the north street beside the park (just east of the park footpath's
// mouth, which stays open) and opens for a minute or so. Folk walk over from the offices along the sidewalks (walknet.ts's
// graph, the town's crowd and the zebras' give-way rules; the graph's edges under the truck are shut, so they go round by a
// crossing), queue in single file on the sidewalk behind it, order, and walk back carrying a box. Then it closes and drives off.
// The first lunch comes 40..90 s after the view opens, then one every 4..7 minutes (lunch-plan.ts, the pure part: the stop, the
// queue's places, the timing). Scenery only: it shows no data (how many come follows the busyness a little, 3 to 8).
// Setting 'foodTruck' (window.CWFun) off: the truck and its customers go at once and none comes. Reduced motion: none.
// The truck stands on the shoulder as the police cars do (patrol.ts); it leaves into the lane only when the lane is clear.
import * as THREE from 'three';
import { reduced } from '../common/dom.js';
import type { P2 } from '../common/types.js';
import type { OfficeState } from './state.js';
import type { BoxTruck } from './types.js';
import type { WalkNet } from './dogs.js';
import { addLegs, gait, gaitDip, walkSpeed } from './gait.js';
import { crowdOf, crowdId, CROWD_LUNCH, type Plan } from './crowd.js';
import { boxTruckLogo } from './vehicles/box-truck.js';
import { shopRingWait } from './vehicles/shop-visitor.js';
import { pickSpot, firstLunch, nextLunch, openFor, crowd as crowdSize, type Spot } from './lunch-plan.js';

export interface FoodTruck {
  frame: (dt: number) => void;
  /** Start a lunch now (the HUD button, the probe); false when one is on, the setting is off, or there is no way to the stop. */
  start: () => boolean;
  setBusy: (b: number) => void;
  /** The walk graph (null: none yet); called when roads.ts's net changes. */
  setNet: (n: WalkNet | null) => void;
  /** Customers on the go, as x, z pairs (traffic stops for them). */
  feet: () => number[];
  stats: () => { on: boolean; st: string; open: number; waiting: number; walking: number; next: number; lunches: number };
  dispose: () => void;
}

const fun = (k: string) => { try { return window.CWFun ? window.CWFun.get(k) !== false : true; } catch (e) { return true; } };
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const CLOTH = ['#8a5a3c', '#3f5f7a', '#6d7a46', '#7a3f4a', '#4f4a6b', '#9a7b3a', '#3d6a63', '#b0563a', '#2f4f8a', '#a3486e'];
const LANE = .3, OWN_R = .3, KEEP_OUT = 2.4; // how far right of the graph's line they walk; a body's radius; the room kept round the truck when planning the walk

interface Cust {
  g: THREE.Group; aL: THREE.Mesh; aR: THREE.Mesh; lL: THREE.Mesh; lR: THREE.Mesh; ga: number; ph: number; box: THREE.Mesh;
  x: number; z: number; rot: number; v: number; k: number; kT: number; id: number;
  st: 'in' | 'line' | 'order' | 'out'; route: P2[]; back: P2[]; t: number; zw: boolean;
}

export function makeFoodTruck(OS: OfficeState): FoodTruck {
  const { veh, mesh, G, VC, mkLeg, on, route, dropVeh, laneFree, SH, bx, sp, merge, FONT, BODY } = OS;
  const C = crowdOf(OS), pl: Plan = { lat: 0, v: 0, passing: false };
  let on_ = fun('foodTruck'), busy = 0, net: WalkNet | null = null, nextT = firstLunch(Math.random()), lunches = 0;
  let T: { A: BoxTruck; spot: Spot; rest: P2[]; st: 'in' | 'open' | 'out'; t: number; age: number; left: number; deco: THREE.Mesh } | null = null;
  const all: Cust[] = [], line: Cust[] = [];
  let uid = 0;

  // ── what it is made of: one cardboard box to carry, the clothes, and the truck's hatch, awning and menu board ──
  const cloth = CLOTH.map(c => new THREE.MeshStandardMaterial({ color: c, roughness: .8 }));
  const boxGeo = merge([bx(.3, .1, .3, 0, 0, 0, '#c9a266'), bx(.32, .02, .08, 0, .055, 0, '#f1e3c0')]);
  const decoGeo = (() => { const L: THREE.BufferGeometry[] = [], z = -1.56, AW = ['#d7382c', '#f3ede0'];
    L.push(bx(1.2, .64, .05, 0, 1.46, z, '#17191d'), bx(1.36, .06, .5, 0, 1.1, z - .22, '#b9bec6'), bx(1.3, .06, .08, 0, 1.78, z - .02, '#8a8f98')); // the window, the counter, its lintel
    L.push(bx(.42, .42, .26, 0, 1.42, z + .3, '#f3f1ea'), sp(.14, 0, 1.78, z + .3, '#d9a98a'), bx(.3, .08, .3, 0, 1.96, z + .3, '#d7382c')); // the cook behind it (cap, apron)
    for (let i = 0; i < 6; i++) L.push(bx(.24, .05, .78, -.62 + i * .248, 2.02 - .02 * Math.abs(i - 2.5) * 0, z - .38, AW[i % 2])); // the awning, in stripes
    for (const s of [-1, 1]) L.push(bx(.04, .5, .04, s * .72, 1.78, z - .72, '#8a8f98')); // its poles
    L.push(bx(.5, .72, .05, .98, .6, z - .55, '#23303a'), bx(.34, .04, .052, .98, .8, z - .55, '#f2e6c0'), bx(.3, .04, .052, .98, .68, z - .55, '#f2e6c0'), bx(.34, .04, .052, .98, .56, z - .55, '#f2e6c0')); // the menu board
    return merge(L); })();

  function dropCust(P: Cust) { const i = all.indexOf(P); if (i >= 0) all.splice(i, 1); const j = line.indexOf(P); if (j >= 0) line.splice(j, 1); OS.ctx.scene.remove(P.g); }
  function removeTruck() { if (!T) return; T.A.g.remove(T.deco); dropVeh(T.A); T = null; }
  function clearAll() { for (const P of all.slice()) dropCust(P); removeTruck(); }

  // ── the walk: the graph with the truck's patch shut, the way from a node to the queue ──
  const nearNode = (x: number, z: number, ok: (i: number) => boolean) => { let b = -1, bd = 1e9; net!.nodes.forEach((n, i) => { if (!ok(i)) return; const d = Math.hypot(n[0] - x, n[1] - z); if (d < bd) { bd = d; b = i; } }); return b; };
  function pathFrom(spot: Spot): { prev: Int32Array; dist: Float64Array; goal: number } | null {
    if (!net) return null; const N = net.nodes, [hx] = spot.hatch;
    const shut = (a: P2, b: P2) => { const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / .5)); // an edge through the truck's patch
      for (let k = 0; k <= n; k++) { const x = a[0] + (b[0] - a[0]) * k / n, z = a[1] + (b[1] - a[1]) * k / n; if (Math.abs(x - spot.x) < 2.4 && Math.abs(z - (spot.z - SH)) < KEEP_OUT - .6) return true; } return false; };
    const adj: [number, number][][] = N.map(() => []);
    for (const [a, b] of net.edges) if (a !== b && N[a] && N[b] && !shut(N[a], N[b])) { const d = Math.hypot(N[a][0] - N[b][0], N[a][1] - N[b][1]); adj[a].push([b, d]); adj[b].push([a, d]); }
    const goal = nearNode(hx + 3.2, spot.queue[0][1], i => adj[i].length > 0); if (goal < 0) return null;
    const dist = new Float64Array(N.length).fill(Infinity), prev = new Int32Array(N.length).fill(-1), done = new Uint8Array(N.length); dist[goal] = 0;
    for (;;) { let u = -1; for (let i = 0; i < N.length; i++) if (!done[i] && dist[i] < Infinity && (u < 0 || dist[i] < dist[u])) u = i; if (u < 0) break; done[u] = 1;
      for (const [w, d] of adj[u]) if (dist[u] + d < dist[w]) { dist[w] = dist[u] + d; prev[w] = u; } }
    return { prev, dist, goal };
  }
  /** The points from node s on to the goal (prev leads to it), each a lane off the graph's line (to the right of the way). */
  function walkPts(s: number, prev: Int32Array, rev = false): P2[] {
    const ids = [s]; for (let g = 0; prev[ids[ids.length - 1]] >= 0 && g < 4000; g++) ids.push(prev[ids[ids.length - 1]]);
    if (rev) ids.reverse(); const N = net!.nodes, out: P2[] = [];
    ids.forEach((id, i) => { const a = N[id], b = i + 1 < ids.length ? N[ids[i + 1]] : null, c = i ? N[ids[i - 1]] : null;
      const dx = b ? b[0] - a[0] : a[0] - c![0], dz = b ? b[1] - a[1] : a[1] - c![1], l = Math.hypot(dx, dz) || 1; out.push([a[0] + -dz / l * LANE, a[1] + dx / l * LANE]); });
    return out;
  }

  function spawnCust(spot: Spot, W: NonNullable<ReturnType<typeof pathFrom>>): boolean {
    const offices = [...OS.bldgs.values()]; if (!offices.length || !net) return false;
    const O = offices[Math.floor(Math.random() * offices.length)], s = nearNode(O.ox, O.oz + 14.1, i => Number.isFinite(W.dist[i]) && W.dist[i] > 6); // from the front of an office
    if (s < 0 || W.dist[s] > 400) return false;
    const to = walkPts(s, W.prev), back = walkPts(s, W.prev, true);
    if (to.length < 2) return false;
    for (const Q of all) if (Math.hypot(Q.x - to[0][0], Q.z - to[0][1]) < 1.2) return false; // not on top of one
    const g = new THREE.Group(), m = cloth[Math.floor(Math.random() * cloth.length)], aL = mesh(G.arm, m, true, false), aR = mesh(G.arm, m, true, false); g.rotation.order = 'YXZ';
    aL.position.set(-.29, 1.05, .04); aR.position.set(.29, 1.05, .04); g.add(mesh(G.torso, m, true, false), aL, aR);
    const { lL, lR } = addLegs(g, (geo, mt) => mesh(geo, mt, true, false), BODY[Math.floor(Math.random() * BODY.length)], G.leg, G.head);
    const box = mesh(boxGeo, VC, true, false); box.position.set(0, 1.0, .34); box.visible = false; g.add(box);
    OS.ctx.scene.add(g);
    const P: Cust = { g, aL, aR, lL, lR, ga: 0, ph: Math.random() * 6, box, x: to[0][0], z: to[0][1], rot: Math.atan2(to[1][0] - to[0][0], to[1][1] - to[0][1]), v: walkSpeed(), k: 0, kT: 1, id: crowdId(CROWD_LUNCH, uid++), st: 'in', route: to.slice(1), back, t: 0, zw: false };
    all.push(P); place(P); return true;
  }
  const place = (P: Cust) => { P.g.position.set(P.x, net?.y ?? .1, P.z); P.g.rotation.y = P.rot; P.g.scale.setScalar(Math.max(.001, P.k)); P.g.visible = P.k > .01; };
  const turn = (a: number, b: number, k: number) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + d * Math.min(1, k); };

  /** One step towards (tx, tz): through the crowd's plan and the zebras' give-way when on the graph. Returns the distance walked. */
  function step(P: Cust, tx: number, tz: number, vmax: number, dt: number, graph: boolean): number {
    const dx = tx - P.x, dz = tz - P.z, d = Math.hypot(dx, dz); if (d < 1e-4) return 0;
    const ux = dx / d, uz = dz / d; let v = vmax;
    if (graph) { C.plan(P.id, P.x, P.z, ux, uz, vmax, OWN_R, 0, 0, 0, pl); v = pl.v;
      P.zw = !!OS.zeb && !OS.zeb.pass(P, P.x, P.z, ux, uz, Math.min(d + .3, 3)); if (P.zw) v = 0; }
    const s = Math.min(d, v * dt); P.x += ux * s; P.z += uz * s; P.rot = turn(P.rot, Math.atan2(ux, uz), dt * 8); P.v = dt > 0 ? s / dt : 0; return s;
  }
  const slotAt = (i: number): P2 => T!.spot.queue[Math.min(i, T!.spot.queue.length - 1)];

  function frameCust(P: Cust, dt: number) {
    P.k = P.kT > P.k ? Math.min(P.kT, P.k + dt * 2.5) : Math.max(P.kT, P.k - dt * 2.5);
    let walked = 0;
    if (P.st === 'in' || P.st === 'out') {
      const n = P.route[0]; if (n) { walked = step(P, n[0], n[1], P.v, dt, true); if (Math.hypot(n[0] - P.x, n[1] - P.z) < .08) P.route.shift(); }
      if (!P.route.length) { if (P.st === 'in' && T && T.st === 'open') { P.st = 'line'; line.push(P); } else if (P.st === 'out') P.kT = 0; else P.st = 'out', P.route = P.back, P.box.visible = false; }
    } else if (P.st === 'line' && T) {
      const i = line.indexOf(P), [qx, qz] = slotAt(i); walked = step(P, qx, qz, Math.min(P.v, 1.1), dt, false);
      if (i === 0 && Math.hypot(qx - P.x, qz - P.z) < .12) { P.st = 'order'; P.t = rnd(2.5, 4.5); }
    } else if (P.st === 'order') {
      P.rot = turn(P.rot, Math.atan2(T!.spot.hatch[0] - P.x, T!.spot.hatch[1] - P.z), dt * 6);
      if ((P.t -= dt) <= 0) { line.shift(); P.st = 'out'; P.route = P.back; P.box.visible = true; } // the box in their hands; back the way they came
    } else if (P.st === 'line') P.kT = 0;
    if (P.st === 'line' && T && T.st === 'out') { line.splice(line.indexOf(P), 1); P.st = 'out'; P.route = P.back; P.box.visible = false; } // the truck is closing: back without
    const sw = gait(P, walked, dt); P.aL.rotation.x = P.st === 'out' && P.box.visible ? -.9 : sw; P.aR.rotation.x = P.st === 'out' && P.box.visible ? -.9 : -sw; place(P); P.g.position.y += gaitDip(P);
    if (P.k > 0) C.put(P.id, P.x, P.z, Math.sin(P.rot), Math.cos(P.rot), dt > 0 ? walked / dt : 0, OWN_R);
  }

  // ── the truck ──
  function start(): boolean {
    if (T || !on_ || reduced) return false;
    const g = OS.gateIn(), r1 = g && route(g, 'E:o2'), r2 = r1 && route('E:o2', OS.gateOut()); if (!r1 || !r2) return false;
    const P = [...r1, ...r2.slice(1)] as P2[], spot = pickSpot(P); if (!spot) return false;
    const vr = 2 + 5 * Math.floor(Math.random() * 12), A = veh('box', mesh(G.box[vr % G.box.length], VC), P[0][0], P[0][1], Math.PI) as unknown as BoxTruck; // the CAFÉ livery
    const logo = boxTruckLogo(vr, FONT); if (logo) A.g.add(logo);
    const deco = mesh(decoGeo, VC); A.g.add(deco);
    Object.assign(A, { st: 'pass', vr }); A.ghost = false; A.k = 0; A.gk = 1;
    const here: P2 = [spot.x, spot.z], L = mkLeg([...P.slice(0, spot.i + 1), here], { fin: true, end: () => { A.scene = true; if (T) { T.st = 'open'; T.t = openFor(Math.random()); T.left = crowdSize(busy); } } });
    shopRingWait(OS, L, P); L.ev.push({ s: Math.max(0, L.len - 8), fn: () => { A.latT = SH; } }); A.legs.push(L);
    T = { A, spot, rest: P.slice(spot.i + 1), st: 'in', t: 0, age: 0, left: 0, deco }; lunches++; return true;
  }
  function leave() {
    if (!T) return; const { A, spot, rest } = T; T.st = 'out';
    const L = mkLeg([[spot.x, spot.z], ...rest], { fout: true, end: () => { removeTruck(); nextT = nextLunch(Math.random()); } });
    L.ev.push({ s: 0, fx: true, wait: () => A.lat < .3 || laneFree(A, spot.x, spot.z, spot.rot) }); A.latT = 0; A.scene = false; A.legs.push(L);
  }

  let spawnT = 0, W: ReturnType<typeof pathFrom> = null, Wspot: Spot | null = null;
  function frame(dt: number) {
    dt = Math.min(dt, .1);
    if (!on_ || reduced) return;
    C.begin(CROWD_LUNCH);
    if (!T) { if (!all.length && (nextT -= dt) <= 0) { if (!start()) nextT = 15; } }
    else {
      T.age += dt;
      if (T.st === 'in' && T.age > 300) { for (const P of all.slice()) dropCust(P); removeTruck(); nextT = nextLunch(Math.random()); }
      else if (T.st === 'open') {
        if (Wspot !== T.spot) { Wspot = T.spot; W = pathFrom(T.spot); }
        T.t -= dt; spawnT -= dt;
        if (spawnT <= 0 && T.left > 0 && T.t > 25 && W) { spawnT = rnd(3, 6); if (spawnCust(T.spot, W)) T.left--; else if (all.length === 0 && T.age > 30) T.left = 0; } // no way for anybody to come: close early
        if (T.t <= 0 && !all.length || T.t < -40) { for (const P of all.slice()) if (P.st !== 'out') dropCust(P); leave(); }
      }
    }
    for (const P of all.slice()) { frameCust(P, dt); if (P.st === 'out' && P.kT === 0 && P.k <= 0) dropCust(P); }
  }

  const off = window.CWFun ? window.CWFun.on((k, v) => { if (k === 'foodTruck') { on_ = v !== false; if (!on_) clearAll(); else nextT = firstLunch(Math.random()); } }) : null;
  return {
    frame, start, setBusy: b => { busy = Math.max(0, Math.min(1, +b || 0)); },
    setNet: n => { net = n; W = null; Wspot = null; if (!T) for (const P of all.slice()) dropCust(P); },
    feet: () => { const o: number[] = []; for (const P of all) if (P.k > .5) o.push(P.x, P.z); return o; },
    stats: () => ({ on: on_, st: T ? T.st : 'none', open: T && T.st === 'open' ? +Math.max(0, T.t).toFixed(0) : 0, waiting: line.length, walking: all.length - line.length, next: +Math.max(0, nextT).toFixed(0), lunches }),
    dispose() { if (off) off(); clearAll(); boxGeo.dispose(); decoGeo.dispose(); for (const m of cloth) m.dispose(); },
  };
}
