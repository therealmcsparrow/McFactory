// Pizza scooter: now and then a delivery scooter (a motorcycle with a red box on the back) drives in over the through route,
// along the street of one office and pulls over on the shoulder in front of it. The rider gets off with a pizza box, walks
// along the sidewalk to the front of the building, waits a few seconds at the door, walks back, gets on and rides off.
// Who gets it follows the data the view already has (pizza-plan.ts, the pure part): the office whose session has been running
// longest; when there is no such signal (nothing running, no state yet) a random office. Nothing is added to the data contract.
// The first order comes 90..180 s after the view opens, then one every 5..9 minutes. Roads: the scooter drives the town's own
// lanes (roads.ts's route and legs, with the ring and lane waits of the food truck), and stops on the shoulder as the police
// cars do (patrol.ts); it leaves into the lane only when the lane is clear. Scenery only: it shows no data of its own.
// Setting 'pizzaScooter' (window.CWFun) off: the scooter and its rider go at once and none comes. Reduced motion: none.
import * as THREE from 'three';
import { reduced } from '../common/dom.js';
import type { DashState, P2 } from '../common/types.js';
import type { OfficeState } from './state.js';
import type { SportsCar as Vehicle } from './types.js';
import { addLegs, gait, gaitDip, walkSpeed } from './gait.js';
import { shopRingWait } from './vehicles/shop-visitor.js';
import { pickTarget, pickStop, firstOrder, nextOrder, waitAtDoor, type Stop } from './pizza-plan.js';

export interface PizzaScooter {
  frame: (dt: number) => void;
  /** The dashboard state (read for who has been running longest); null/none: no signal. */
  setState: (st: Pick<DashState, 'projects' | 'now'> | null) => void;
  /** Send an order now; false when one is on, the setting is off, or there is no way to an office. */
  start: () => boolean;
  stats: () => { on: boolean; st: string; target: string | null; byData: boolean; next: number; orders: number };
  dispose: () => void;
}

const fun = (k: string) => { try { return window.CWFun ? window.CWFun.get(k) !== false : true; } catch (e) { return true; } };
const turn = (a: number, b: number, k: number) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + d * Math.min(1, k); };

export function makePizzaScooter(OS: OfficeState): PizzaScooter {
  const { veh, mesh, G, VC, mkLeg, route, dropVeh, laneFree, SH, bx, merge, BODY } = OS;
  let on_ = fun('pizzaScooter'), state: Pick<DashState, 'projects' | 'now'> | null = null, nextT = firstOrder(Math.random()), orders = 0, lastByData = false;
  type Rider = { g: THREE.Group; aL: THREE.Mesh; aR: THREE.Mesh; lL: THREE.Mesh; lR: THREE.Mesh; ga: number; ph: number; box: THREE.Mesh; x: number; z: number; rot: number; v: number; ph2: 'out' | 'wait' | 'back'; t: number };
  let S: { A: Vehicle; stop: Stop; rest: P2[]; st: 'in' | 'door' | 'out'; id: string; age: number; vr: number; rider: Rider | null } | null = null;

  const boxGeo = merge([bx(.34, .08, .34, 0, 0, 0, '#d8382c'), bx(.36, .02, .1, 0, .05, 0, '#f6efe0')]);  // the pizza box in the rider's hands
  const topGeo = merge([bx(.5, .42, .5, 0, 0, 0, '#d8382c'), bx(.52, .06, .52, 0, .23, 0, '#f6efe0')]);   // the delivery box on the back
  const cloth = new THREE.MeshStandardMaterial({ color: '#d8382c', roughness: .8 });

  function dropRider(R: Rider | null) { if (R) OS.ctx.scene.remove(R.g); }
  function removeAll() { if (!S) return; dropRider(S.rider); dropVeh(S.A); S = null; }
  const setRide = (A: Vehicle, vr: number, ride: boolean) => { (A.g as THREE.Mesh).geometry = ride ? G.moto[vr % G.moto.length].ride : G.moto[vr % G.moto.length].park; };

  function makeRider(x: number, z: number, rot: number): Rider {
    const g = new THREE.Group(), aL = mesh(G.arm, cloth, true, false), aR = mesh(G.arm, cloth, true, false); g.rotation.order = 'YXZ';
    aL.position.set(-.29, 1.05, .04); aR.position.set(.29, 1.05, .04); g.add(mesh(G.torso, cloth, true, false), aL, aR);
    const { lL, lR } = addLegs(g, (geo, mt) => mesh(geo, mt, true, false), BODY[Math.floor(Math.random() * BODY.length)], G.leg, G.head);
    const box = mesh(boxGeo, VC, true, false); box.position.set(0, 1.0, .34); g.add(box); OS.ctx.scene.add(g);
    return { g, aL, aR, lL, lR, ga: 0, ph: Math.random() * 6, box, x, z, rot, v: walkSpeed(), ph2: 'out', t: 0 };
  }

  function start(): boolean {
    if (S || !on_ || reduced) return false;
    const gi = OS.gateIn(), go = OS.gateOut(); if (!gi || !go) return false;
    const ids = [...OS.bldgs.keys()], want = pickTarget(state as never, ids, Math.random);
    if (!want) return false;
    const order = [want, ...ids.filter(i => i !== want).sort(() => Math.random() - .5)].slice(0, 4); // (the pick first; another if there is no stop at it)
    for (const id of order) {
      const F = OS.bldgs.get(id); if (!F) continue;
      const r1 = route(gi, id + ':a'), r2 = route(id + ':a', id + ':b'), r3 = route(id + ':b', go); if (!r1 || !r2 || !r3) continue;
      const P = [...r1, ...r2.slice(1), ...r3.slice(1)] as P2[], stop = pickStop(P, F.ox, F.oz); if (!stop) continue;
      const vr = Math.floor(Math.random() * G.moto.length), A = veh('moto', mesh(G.moto[vr].ride, VC), P[0][0], P[0][1], Math.PI) as unknown as Vehicle;
      const top = mesh(topGeo, VC); top.position.set(0, .95, -.78); A.g.add(top);
      A.ghost = false; A.k = 0; A.gk = 1;
      const here: P2 = [stop.x, stop.z], L = mkLeg([...P.slice(0, stop.i + 1), here], { fin: true, end: () => { A.scene = true; if (S) { S.st = 'door'; setRide(A, vr, false); S.rider = makeRider(stop.x, stop.z - SH, stop.rot); } } });
      shopRingWait(OS, L, P); L.ev.push({ s: Math.max(0, L.len - 8), fn: () => { A.latT = SH; } }); A.legs.push(L);
      S = { A, stop, rest: P.slice(stop.i + 1), st: 'in', id, age: 0, vr, rider: null }; orders++; lastByData = id === want && !!state && state.projects.length > 0; return true;
    }
    return false;
  }
  function leave() {
    if (!S) return; const { A, stop, rest } = S; S.st = 'out'; setRide(A, S.vr, true); dropRider(S.rider); S.rider = null; // (the rider is back on: the ride model shows again)
   
    const L = mkLeg([[stop.x, stop.z], ...rest], { fout: true, end: () => { removeAll(); nextT = nextOrder(Math.random()); } });
    L.ev.push({ s: 0, fx: true, wait: () => A.lat < .3 || laneFree(A, stop.x, stop.z, stop.rot) }); A.latT = 0; A.scene = false; A.legs.push(L);
  }

  function frameRider(R: Rider, dt: number) { // out to the front of the building, a wait at the door, back to the scooter
    const { stop } = S!, tx = R.ph2 === 'back' ? stop.x : stop.door[0], tz = R.ph2 === 'back' ? stop.z - SH : stop.door[1];
    const dx = tx - R.x, dz = tz - R.z, d = Math.hypot(dx, dz); let walked = 0;
    if (R.ph2 === 'wait') { R.t -= dt; R.rot = turn(R.rot, Math.PI, dt * 6); if (R.t <= 0) { R.ph2 = 'back'; R.box.visible = false; } }
    else if (d > .08) { walked = Math.min(d, R.v * dt); R.x += dx / d * walked; R.z += dz / d * walked; R.rot = turn(R.rot, Math.atan2(dx, dz), dt * 8); }
    else if (R.ph2 === 'out') { R.ph2 = 'wait'; R.t = waitAtDoor(Math.random()); }
    else if (S!.st === 'door') leave();
    const sw = gait(R, walked, dt); R.aL.rotation.x = R.box.visible ? -.9 : sw; R.aR.rotation.x = R.box.visible ? -.9 : -sw;
    R.g.position.set(R.x, 0, R.z); R.g.position.y += gaitDip(R); R.g.rotation.y = R.rot;
  }
  function frame(dt: number) {
    dt = Math.min(dt, .1);
    if (!on_ || reduced) return;
    if (!S) { if ((nextT -= dt) <= 0 && !start()) nextT = 15; return; }
    S.age += dt;
    if (S.st === 'in' && S.age > 300) { removeAll(); nextT = nextOrder(Math.random()); return; }
    if (S.rider && S.st === 'door') frameRider(S.rider, dt);
  }

  const off = window.CWFun ? window.CWFun.on((k, v) => { if (k === 'pizzaScooter') { on_ = v !== false; if (!on_) removeAll(); else nextT = firstOrder(Math.random()); } }) : null;
  return {
    frame, start, setState: st => { state = st; },
    stats: () => ({ on: on_ && !reduced, st: S ? S.st : 'none', target: S ? S.id : null, byData: lastByData, next: +Math.max(0, nextT).toFixed(0), orders }),
    dispose() { if (off) off(); removeAll(); boxGeo.dispose(); topGeo.dispose(); cloth.dispose(); },
  };
}
