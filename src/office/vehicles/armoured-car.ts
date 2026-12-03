// Armoured cars: they wait in the bays at the bank, drive out to an office dock when it has drives (token packets)
// ready, a guard carries them aboard, and they bring them back to the bank stack. makeDispatch sends them out.
import type * as THREE from 'three';
import { clamp, damp } from '../../common/math.js';
import type { OSAtArmouredCars, OSAtDispatch } from '../state.js';
import { WHEEL, type Parts } from './parts.js';
import type { P2 } from '../../common/types.js';
import type { ArmouredCar, Office, OfficeLeg } from '../types.js';
import { YARD, toStar, starToOut, starToBay, bayRevE, starToGarage } from '../bank-yard.js';

/** a path made of pieces that share their end points: each piece's first point is dropped when it repeats the last one */
const join = (...ps: P2[][]): P2[] => { const R: P2[] = []; for (const p of ps) for (const q of p) { const l = R[R.length - 1]; if (!l || Math.hypot(l[0] - q[0], l[1] - q[1]) > 1e-3) R.push(q); } return R; };

/** Armoured car model, nose to +z, with a guard riding on the rear step (guard = the guard figure's geometry). */
export function armouredCarGeometry({ bx, cy, merge }: Parts, guard: THREE.BufferGeometry): THREE.BufferGeometry {
  const T = [], AR = '#4b5665', AD = '#394352';
  T.push(bx(1.5, 1.3, 2.9, 0, 1, -.35, AR), bx(1.5, .9, .95, 0, .8, 1.55, AD), bx(1.3, .32, .05, 0, 1, 2.03, '#0e1218'), bx(1.52, .16, 2.92, 0, .95, -.35, '#d9b23c'), bx(1.3, .1, .4, 0, .3, -1.95, AD), bx(.3, .12, .3, 0, 1.71, .2, '#d9b23c'));
  for (const x of [-.74, .74]) for (const z of [-1.2, 1.3]) T.push(cy(.32, .2, x, .32, z, WHEEL, 12, Math.PI / 2));
  const gd = guard.clone(); gd.translate(-.36, .35, -1.95); T.push(gd);
  return merge(T);
}

export function makeArmouredCars(OS: OSAtArmouredCars) {
  const { trucks, veh, mesh, G, VC, BAYX, BAYR, BAYN, BAYD, rowOf, bayZ, outZ, inZ, arc, drop, apron, bldgs, route, mkLeg, AZ, SVZ, BDZ, BDR, LB0, LB1, LOTX, LOTK, LOTZ, NSIDE, on, leftOut, leftIn, BOX, STZ, LO, vehs, BZ, mergeClear, SLIPX, MAXTRUCK, BIX, V, CARRY, trayAt, hop, stackAt, STK, take } = OS;
  const { scene } = OS.ctx;
  function addTruck(bay: number) {
    const T = veh('truck', mesh(G.truck, VC), BAYX(bay), bayZ(bay), 0), gd = mesh(G.guard, VC, true, false); scene.add(gd);
    Object.assign(T, { bay, hb: bay, gd, st: 'idle', load: [], F: null, want: 0, tmr: 0, gdk: 0, flying: 0, k: 0, slot: 0 }); trucks.push(T); return T;
  }
  // The bank has MAXTRUCK bays, the fleet may be larger (setting armouredCars): the cars that have no bay wait in the garage inside the bank
  // (st 'gar': off the roads, faded out). The bays are only for waiting: a car gives up its bay as it leaves the yard (T.bay -1, T.hb remembers
  // it). Back from a run it drives round the bank to the unload stop behind it (★, bank-yard.ts), the guard carries the drives in at the back
  // door, and then (afterUnload) it goes straight out on another run if a dock needs one (takeSpare), else into a free bay, its own if it can,
  // else into the garage. A car comes out of the garage into a free bay when dispatch needs one more (outOf)
  const holds = (b: number) => trucks.some(t => t.bay === b && t.st !== 'gar');
  const freeBay = (pref = -1) => { if (pref >= 0 && pref < MAXTRUCK && !holds(pref)) return pref; for (let b = 0; b < MAXTRUCK; b++) if (!holds(b)) return b; return -1; };
  const DOOR = V().set(YARD.BACKDOOR[0], 1.1, YARD.BACKDOOR[1]); // where the guard hands the drives in
  function afterUnload(T: ArmouredCar) { T.F = null; T.q = false; T.cl = false; T.ret = false; T.rvg = 0; T.mv = false;
    const spare = (OS as unknown as { takeSpare?: (T: ArmouredCar) => boolean }).takeSpare; // (makeDispatch comes after the cars)
    if (spare && spare(T)) return;
    const b = freeBay(T.hb ?? -1); T.st = 'loop';
    if (b < 0) { T.legs.push(mkLeg(starToGarage(), { v: 5, fout: true, end: () => garage(T) })); return; }
    T.bay = T.hb = b; toBay(T, b); }
  // from ★ down the west side, left into the row's in lane (eastbound) to the stop just east of bay b, and reverse in. From 4.2 m short of the bay its
  // bay area is taken (rvg); on the way it waits west of a bay area another car has claimed (busybay), so a car for a bay further east goes first
  function toBay(T: ArmouredCar, b: number) {
    const x = BAYX(b), z = inZ(b), stopX = x + YARD.BAYRE, j0 = rowOf(b) * BAYN, L = mkLeg(starToBay(b), { v: TVE });
    on(L, BOX, z - TR - 3, () => !cornerBusy(T, rowOf(b)), null, null, true, 'turnin'); zip(T, L, rowOf(b));
    on(L, x - 4.2, z, null, () => { T.rvg = T.rvg || OS.simT; });
    if (b % BAYN === BAYN - 1) on(L, stopX - 3, z, () => { if (!bayFree(T, true) || eastBusy(T, z)) return false; T.rvg = T.rvg || OS.simT; T.mv = true; return true; }, null, 1.2, false, 'bay7').fx = true;
    for (let j = j0; j < Math.min(MAXTRUCK, j0 + BAYN); j++) { const ex = BAYX(j) - 3.4; if (j === b || BAYX(j) - 1.6 > stopX + 2.2 || ex < BOX + TR + 1) continue; on(L, ex, z, () => !busyBay(T, j), null, null, true, 'busybay'); }
    const rv = mkLeg(bayRevE(b), { rev: true, v: 2, end: () => { T.rot = 0; T.st = 'idle'; T.rvg = 0; T.mv = false; } });
    rv.ev.push({ s: 0, fx: true, tag: 'rev', wait: () => { if (!T.mv && !bayFree(T, true)) return false; T.mv = true; return true; } });
    T.legs.push(L, rv); }
  function garage(T: ArmouredCar) { deliver(T); T.jz = undefined; T.st = 'gar'; T.bay = -1; T.F = null; T.load.length = 0; T.legs.length = 0; T.leg = null; T.ret = false; T.q = false; T.cl = false; T.rvg = 0; T.mv = false;
    const i = vehs.indexOf(T); if (i >= 0) vehs.splice(i, 1); drop(apron, T); for (const F of bldgs.values()) { drop(F.lock, T); if (F.truck === T) F.truck = null; } }
  function outOf(T: ArmouredCar, bay: number) { Object.assign(T, { bay, hb: bay, x: BAYX(bay), z: bayZ(bay), rot: 0, k: 0, v: 0, st: 'idle', ghost: false, parked: true, tmr: 0, flying: 0 }); T.g.scale.setScalar(.001); scene.add(T.g); vehs.push(T); return T; }
  // the lay-by on the west side of the building (layout.ts: the service drive) holds two armoured cars nose to tail, facing south: slot 0 at the
  // front (by the out road), slot 1 behind it. The car in slot 1 leaves through slot 0, so it waits until slot 0 is empty and no car for slot 0
  // is on its way round (it has claimed the slot on the in road); the car in slot 0 never waits for slot 1
  const slotZ = (T: ArmouredCar) => T.slot ? LB1 : LB0;
  const front0 = (T: ArmouredCar, F: Office) => !trucks.some(O => O !== T && O.F === F && O.slot === 0 && (O.st === 'load' || (O.st === 'back' && !O.ret) || (O.st === 'out' && O.cl)));
  // the service drive: from the in road straight up the side car park's aisle, left along the back of the building, left down the west side to its slot
  const drive = (T: ArmouredCar, F: Office): P2[] => { const x = F.ox, z = F.oz, c = z + BDZ + BDR;
    return [[x + SLIPX, c], ...arc(x + SLIPX - BDR, c, BDR, 0, -Math.PI / 2, 6), ...arc(x - SLIPX + BDR, c, BDR, -Math.PI / 2, -Math.PI, 6), [x - SLIPX, z + slotZ(T)]]; };
  // a car on its way out of the side car park (reversing out of its spot or driving down the aisle): the drive runs up that aisle, so it waits on the in road
  // how many cars for this office are on the drive (past the in road) and have not claimed their slot yet: the back of the building holds DRQ
  const DRQ = 3, onDrive = (T: ArmouredCar, F: Office) => trucks.filter(O => O !== T && O.F === F && O.st === 'out' && !O.cl && !O.ghost && O.z < F.oz + SVZ - 1 && O.z > F.oz + BDZ - 3 && Math.abs(O.x - F.ox) < SLIPX + 2).length;
  // (one still waiting in its spot does not count: it waits there until no car for this office is near the in road, traffic.ts canLeave, so
  // the armoured car at the in road would wait for it for good)
  const lotBusy = (F: Office) => vehs.some(O => O.F === F && O.kind !== 'truck' && !O.ghost && !O.parked && (O as { st?: string }).st === 'out' && O.x > F.ox + LOTX - 2 && O.x < F.ox + LOTK + 1 && O.z > F.oz + LOTZ(NSIDE - 1) - 6 && O.z < F.oz + SVZ - 1);
  // every car claims its slot at the west end of the drive behind the building, first come first served: free once no other car holds it or has
  // claimed it (and, for the front slot, the rear car has gone: it leaves through the front slot). Until then it waits there, and the cars after
  // it queue behind it along the back of the building; front0 counts only a car that has claimed
  const slotFree = (T: ArmouredCar, F: Office) => !trucks.some(O => O !== T && O.F === F && ((O.slot === T.slot && (O.st === 'load' || (O.st === 'back' && !O.ret) || (O.st === 'out' && O.cl))) ||
    (!T.slot && O.slot === 1 && (O.st === 'load' || (O.st === 'back' && !O.ret) || (O.st === 'out' && O.cl)))));
  const TVE = 9 * 1.3; // top speed of an empty armoured car on the street (a loaded one, like every other vehicle: 9)
  const bayIn = (T: ArmouredCar, z: number): P2[] => { const b = BAYX(T.bay); return [[b - BAYR, z], ...arc(b - BAYR, z - BAYR, BAYR, Math.PI / 2, 0), [b, bayZ(T.bay)]]; };
  const TR = 2.5; // the turn from a row's lanes onto the side lanes (row 1 only: row 0's lanes meet the in and out roads)
  // the west side (one-way, south) carries the cars from ★ and the cars out of the rows. A car leaving a row waits 4.8 m short of the west side (or in
  // its bay) while another car moves south down it between 9 m north of where it joins (jz) and 1 m past. Only moving cars count: one standing at its
  // own stop line holds nobody up, so two waiting cars never wait for each other. Cars already on the west side never wait for the rows (pass1)
  const sideBusy = (T: ArmouredCar, jz: number) => trucks.some(O => O !== T && !O.ghost && O.st !== 'gar' && O.v > .05 && Math.abs(O.x - BOX) < 1.2 && O.z > jz - 9 && O.z < jz + 1);
  // a joining car notes where and since when it waits (jz, jw). Zipper: a car coming down the west side gives way 10 m short of a join to a car that has
  // waited there more than 3 s, so a steady stream from ★ does not starve the rows (the joining car counts only moving cars, so it then goes)
  const joinOK = (T: ArmouredCar, jz: number) => { if (sideBusy(T, jz)) { if (T.jz !== jz) { T.jz = jz; T.jw = OS.simT; } return false; } T.jz = undefined; return true; };
  const ROWS = Math.ceil(MAXTRUCK / BAYN), joinZ = (r: number) => r ? AZ - r * BAYD + TR : AZ; // where row r's cars join the west side
  const zip = (T: ArmouredCar, L: OfficeLeg, r0: number, r1 = ROWS, z0 = -1e9) => { for (let r = r0; r < r1; r++) { const jz = joinZ(r); on(L, BOX, Math.max(jz - 10, z0), () => !trucks.some(O => O !== T && O.st === 'out' && O.jz === jz && OS.simT - (O.jw || 0) > 3), null, null, true, 'zip'); } };
  // a car out of row r turning from its out lane onto the west side (its corner box); a car from ★ for row r waits 3 m short of its turn into the in lane meanwhile (turnin)
  const cornerBusy = (T: ArmouredCar, r: number) => { const z = AZ - r * BAYD; return trucks.some(O => O !== T && !O.ghost && O.st === 'out' && rowOf(O.bay) === r && O.x > BOX - 1.5 && O.x < BOX + 4.4 && O.z > z - 1.2 && O.z < z + 2.5); };
  // the east end bays (7, 15): standing at its stop the car's nose reaches the east side, so it waits 3 m short until the east side beside it is clear
  const eastBusy = (T: ArmouredCar, z: number) => vehs.some(O => O !== T && !O.ghost && !O.parked && O.x > BIX - 2 && Math.abs(O.z - z) < 3);
  function sendHome(T: ArmouredCar) { deliver(T); T.jz = undefined; const b = freeBay(T.hb ?? -1); if (b < 0) { garage(T); return; } T.bay = T.hb = b; T.ret = false; T.q = false; T.cl = false; T.inb = false; T.rvg = 0; T.mv = false; T.legs.length = 0; T.leg = null; T.x = BAYX(T.bay); T.z = bayZ(T.bay); T.rot = 0; T.k = 0; T.st = T.load.length ? 'unload' : 'idle'; T.tmr = .6; if (T.F && T.F.truck === T) T.F.truck = null; if (T.st === 'idle') T.F = null; drop(apron, T); for (const F of bldgs.values()) drop(F.lock, T); }
  // left turns (roads.ts truckNet): it waits for a real gap (traffic.ts leftOut, leftIn)
  function goOut(T: ArmouredCar, F: Office) { // out of the bay (or from the unload stop ★) with a right turn (or a left one, waiting for a gap), over the streets to the office dock
    const r = route('bank:out', F.id + ':in', 'truck'); if (!r) return false;
    const star = T.bay < 0, bay = T.bay, b = star ? 0 : BAYX(bay), az = star ? AZ : outZ(bay);
    const head: P2[] = star ? starToOut() : [...bayIn(T, az).reverse(), ...(rowOf(bay) ? arc(BOX + TR, az + TR, TR, -Math.PI / 2, -Math.PI, 6) : [])];
    const L = mkLeg(join(head, r, drive(T, F)), { v: T.load.length ? 9 : TVE, end: () => { T.st = 'load'; T.tmr = .5; T.inb = false; } }); // round the back of the building to its slot of the lay-by, so the forecourt stays free
    if (!star) {
      const jz = joinZ(rowOf(bay)); // where it joins the west side
      L.ev.push({ s: 0, fx: true, tag: 'bayout', wait: () => { if (queued(T) || !bayFree(T, false) || (b - BAYR <= BOX + 4.8 && !joinOK(T, jz))) { T.bw = T.bw || OS.simT; return false; } T.bw = 0; T.rvg = OS.simT; T.mv = true; return true; } }); on(L, b - BAYR - 1, az, null, () => { T.rvg = 0; T.mv = false; }); // (out of its bay and on the out lane: from here the zone rule sees it. Later, and a car stopped in the exit queue would hold its neighbours' bays shut) // pulls out when its bay area is clear; others wait while it does
      for (let j = rowOf(bay) * BAYN; j <= bay - 3; j++) on(L, BAYX(j) + 3.2, az, () => !moving(T, j), null, null, true, 'outlane'); // on the out lane: waits east of a bay a car is reversing into right now
      if (b - BAYR > BOX + 4.8) on(L, BOX + 4.8, az, () => joinOK(T, jz), null, null, true, rowOf(bay) ? 'westside' : 'corner'); zip(T, L, 0, rowOf(bay), jz + .8); // (clear of the west side; from the bay next to it it waits in its bay, see bayout)
      on(L, BOX, STZ - 1, null, () => { T.bay = -1; }); } else zip(T, L, 0); // out of the yard: its bay is free for another car (T.hb remembers it). Not sooner: the corner and west-side rules (sideBusy, cornerBusy) see a car by its bay's row
    leftOut(L, BOX, STZ, T, r); leftIn(L, T, r);
    T.cl = false; on(L, F.ox + SLIPX, F.oz + SVZ + 2.4, () => onDrive(T, F) < DRQ, null, null, true, 'drivefull'); // waits on the in road only while the back of the drive is full
    on(L, F.ox + SLIPX, F.oz + SVZ + 2.4, () => !vehs.some(O => O.F === F && (O as { cm?: boolean }).cm) && !lotBusy(F), null, null, true, 'side');
    // only the car at the head of the queue claims (near 2: a car queued behind another stands at least 3.5 m back). A rear-slot car that
    // claimed from behind would hold out the front-slot car before it, which it cannot pass: both would wait for good
    on(L, F.ox - SLIPX + BDR + .3, F.oz + BDZ, () => { if (T.cl) return true; if (!slotFree(T, F)) return false; T.cl = true; T.q = false; return true; }, null, 2, true, 'slotq').fx = true; // claims its slot at the back corner, before it turns down the west side // waits on the in road while a car from the side car park comes out of its spot or down to the forecourt lane (sports-car.ts)
    // (the out road is only a few metres from the avenue roundabout: the keep-clear box where it joins makes it wait until there is room past it, see traffic.ts)
    T.inb = true; T.legs.push(L); return true;
  }
  // bank: two lanes. Cars coming back queue on the in lane by the fence and reverse from it into their bay; cars leaving pull out onto the out
  // lane by the bays. A car reverses or pulls out only while no other car uses that bay area (first come, first served within two bays of the same row). On the
  // in lane (eastbound) a car waits west of a bay area that another car has claimed; on the out lane only while a car is moving in it. A moving car never waits.
  const zoneOf = (j: number, rev = false) => rev ? [BAYX(j) - 1.6, BAYX(j) + YARD.BAYRE + 2.5] : [BAYX(j) - BAYR - 2.5, BAYX(j) + 1.6]; // reversing in from the east; pulling out to the west
  const busyBay = (T: ArmouredCar, j: number) => trucks.some(t => t !== T && t.bay === j && t.rvg && (t.mv || !T.rvg || t.rvg < T.rvg));
  const moving = (T: ArmouredCar, j: number) => trucks.some(t => t !== T && t.bay === j && t.mv);
  // a car stays in its bay while one in a bay west of it in its row has waited longer, and 2 s at least, to pull out: else the out lane, the queue for the exit, fills from the east and the bays by the west end never get out.
  // (It waits only on cars west of it, and a car in its bay is in nobody's way: no cycle. First come first out: a bay by the west end that fills again does not hold the row)
  const queued = (T: ArmouredCar) => trucks.some(t => t !== T && t.st === 'out' && rowOf(t.bay) === rowOf(T.bay) && t.bay < T.bay && !!t.bw && OS.simT - t.bw > 2 && t.bw < (T.bw || OS.simT));
  const bayFree = (T: ArmouredCar, rev: boolean) => { const b = BAYX(T.bay), [x0, x1] = zoneOf(T.bay, rev), row = rowOf(T.bay), BZ = inZ(T.bay), AZ = outZ(T.bay), BAYZ = bayZ(T.bay);
    if (trucks.some(t => t !== T && t.rvg && rowOf(t.bay) === row && Math.abs(t.bay - T.bay) <= 2 && (!T.rvg || t.rvg < T.rvg))) return false;
    // (pulling out west, a car standing on the out lane east of the bay is no obstacle: only one driving at it is)
    const hit = (O: typeof vehs[number]) => O !== T && !O.ghost && !O.parked && O.k > .05 && !(O.kind === 'truck' && !O.mv && O.z < BAYZ + .3) && (O.z < AZ + 1.1 ? O.z > BAYZ - 1.5 && O.x > x0 - 1 && O.x < Math.min(x1 + 4.5, BIX - 1.2) && (rev || O.x < x1 || O.kind !== 'truck' || (O as ArmouredCar).v > .05) : rev && O.z < BZ + 1.2 && O.x > b - 3 && O.x < b + 1.6);
    return !vehs.some(hit); };
  // the drives it brings go onto the bank stack at once (a car that goes into the garage with a load)
  function deliver(T: ArmouredCar) { while (T.load.length) { const c = T.load.pop()!; h0.set(T.x, 1.1, T.z); stackAt(clamp(Math.round(OS.stackShown), 0, STK - 1), h1); hop(h0, h1, c, null, .8); } }
  const tripDone = (T: ArmouredCar) => { if (T.F && T.t0 != null) { const d = T.F.dock; d.trip = d.trip ? d.trip * .7 + (OS.simT - T.t0) * .3 : OS.simT - T.t0; } }; // (the round trip, for dispatch)
  function goBack(T: ArmouredCar, F: Office) { // back over the streets, in at the bank's in road and round the bank to the unload stop ★ behind it
    const r = bldgs.get(F.id) === F && route(F.id + ':out', 'bank:in', 'truck'); if (!r) { sendHome(T); return; }
    const L = mkLeg(join([[T.x, T.z]], r, toStar()), { v: T.load.length ? 9 : TVE, end: () => { T.ret = false; if (T.load.length) { T.st = 'unload'; T.tmr = .5; } else { tripDone(T); afterUnload(T); } } }); // straight on out of the lay-by down the out road (empty: it does not stop at ★)
    // leaves the lay-by as soon as the end of the forecourt lane is clear (from slot 1: and slot 0); the next car may come for this office at once.
    // It takes the forecourt lock, like a sports car backing out: the two meet where the lane turns onto the out road, so only one of them goes at a time
    // when only the lock holds it up it is next in line: a car still in its spot does not start backing out before it has gone
    L.ev.push({ s: 0, fx: true, tag: 'layby', wait: () => { if (T.slot && !front0(T, F)) { if (F.lock.nx === T) F.lock.nx = null; return false; } if (!take(F.lock, T)) { if (!F.lock.nx) F.lock.nx = T; return false; } if (!mergeClear(F, T)) { drop(F.lock, T); F.lock.nx = T; return false; } T.ret = true; if (F.truck === T) F.truck = null; return true; } });
    leftOut(L, F.ox - SLIPX, F.oz + STZ, T, r); leftIn(L, T, r); on(L, F.ox - SLIPX, F.oz + STZ - LO, null, () => { drop(F.lock, T); if (F.truck === T) F.truck = null; });
    T.legs.push(L); T.st = 'back'; T.hold = 0;
  }
  const h0 = V(), h1 = V();
  function stepTruck(T: ArmouredCar, dt: number) {
    if (T.st === 'gar') { if (T.k > 0) { T.k = Math.max(0, T.k - dt * 2); T.g.scale.setScalar(Math.max(.001, T.k * T.gk)); T.gd.scale.setScalar(Math.max(.001, T.k * T.gk)); if (!T.k) scene.remove(T.g); } return; } // into the garage: fades out
    const F = T.F; if (T.st === 'back' && !T.ret) T.hold += dt;
    T.held = T.v < .05 && (T.st === 'out' || T.st === 'back' || T.st === 'loop' || T.st === 'load') ? (T.held || 0) + dt : 0; // (probe: __office.maxHeld)
    if (T.st === 'load') { const ok = F && bldgs.get(F.id) === F; T.tmr -= dt;
      const mine = T.load.length + T.flying; // it takes the drives it came for, and more (up to CARRY) only if nobody else has claimed them
      // it leaves as soon as it has CARRY or the pile is empty, never waiting at the dock. The rear car leaves through the front spot, so it
      // loads only once the front spot is clear (nobody loading, loaded or coming in there): loaded first, it would stand full behind that car
      const turn = !(T.slot && ok && !front0(T, F));
      if (T.tmr <= 0 && turn) { if (ok && mine < CARRY && F.dock.q.length && (mine < T.want || F.dock.q.length > F.dock.res)) { const c = F.dock.q.pop()!; if (mine < T.want) F.dock.res = Math.max(0, F.dock.res - 1); trayAt(F, F.dock.q.length, h0); /* from the top of the pile */ h1.set(T.x, 1.1, T.z); T.flying++; hop(h0, h1, c, () => { T.flying--; T.load.push(c); }); T.tmr = .22; }
        else if (!T.flying) { if (ok) { F.dock.res = Math.max(0, F.dock.res - Math.max(0, T.want - T.load.length)); T.want = T.load.length; } // (once: it may wait here for a bay)
          if (F) goBack(T, F); else sendHome(T); } } } // goBack itself sends it home when the office is gone
    else if (T.st === 'unload') { T.tmr -= dt; const star = T.bay < 0; // at ★ (sendHome: in its bay)
      if (T.tmr <= 0) { if (T.load.length) { const c = T.load.pop()!; h0.set(T.x, 1.1, T.z);
          if (star) hop(h0, DOOR, c, () => { stackAt(clamp(Math.round(OS.stackShown), 0, STK - 1), h1); hop(DOOR, h1, c, null, .6); }, .5); // to the guard at the back door, then onto the stack
          else { stackAt(clamp(Math.round(OS.stackShown), 0, STK - 1), h1); hop(h0, h1, c, null, .8); } T.tmr = .16; }
        else { tripDone(T); if (star) afterUnload(T); else { T.st = 'idle'; T.F = null; } } } }
    // the second guard steps off to the drive tray while loading, and to the bank's back door while unloading at ★
    const door = T.st === 'unload' && T.bay < 0;
    T.gdk = damp(T.gdk, T.st === 'load' || door ? 1 : 0, 4, dt); const sn = Math.sin(T.rot), cs = Math.cos(T.rot), rx = T.x - sn * 1.95 + cs * .36, rz = T.z - cs * 1.95 - sn * .36;
    const gx = door ? DOOR.x : F ? F.ox - 11.9 : rx, gz = door ? DOOR.z - .5 : F ? F.oz + (T.slot ? 6.3 : 7.65) : rz; // between the lay-by and the drive pile
    T.gd.position.set(rx + (gx - rx) * T.gdk, .39 * (1 - T.gdk) + .06 * T.gdk, rz + (gz - rz) * T.gdk); T.gd.rotation.y = T.gdk > .5 ? (door ? 0 : Math.PI / 2) : T.rot; T.gd.scale.setScalar(Math.max(.001, T.k * T.gk));
  }
  // probe: why a loaded car still stands in its lay-by ('' when nothing holds it)
  const whyLay = (T: ArmouredCar) => !T.F ? '' : [!mergeClear(T.F, T) && 'merge', T.slot && !front0(T, T.F) && 'front0', T.F.lock.who && T.F.lock.who !== T && 'lock', T.F.lock.nx && T.F.lock.nx !== T && 'nx'].filter(Boolean).join('+');
  return { addTruck, goOut, h0, stepTruck, whyLay, garage, outOf, freeBay, afterUnload };
}

export function makeDispatch(OS: OSAtDispatch) {
  const { bldgs, CARRY, TRAY, trucks, MAXTRUCK, addTruck, goOut, garage, outOf, freeBay } = OS;
  // the fleet: setting armouredCars (1..50, default MAXTRUCK, one per bay); the cars past the bays wait in the bank's garage (makeArmouredCars)
  const fleet = () => { try { return window.CWFun ? clamp(window.CWFun.get('armouredCars'), 1, 50) : MAXTRUCK; } catch (e) { return MAXTRUCK; } };
  const active = () => trucks.filter(t => t.st !== 'gar').length;
  /** One more car for a run: out of the garage, or a new one, into a free bay. */
  const another = () => { const b = freeBay(); if (b < 0) return null; const G = trucks.find(t => t.st === 'gar' && t.k <= 0); return G ? outOf(G, b) : addTruck(b); };
  // at most OUTMAX cars are on a run at once (out, loading, on the way back). The bank unloads only so many cars a minute: more cars on the
  // road would only queue, in the lay-bys and past the bank's in lane onto the street. The others stand in their bays until one is home.
  // Under load the cap rises towards the whole fleet (setting armouredCars): one more car per two loads waiting on the docks, and one per load the docks
  // fill in 20 s (their summed rate), so busy, fast-filling docks get more cars on the road.
  const OUTMAX = 10, onRun = () => trucks.filter(t => t.st === 'out' || t.st === 'load' || t.st === 'back').length;
  const outMax = (N: number) => { let wait = 0, rate = 0; for (const F of bldgs.values()) { wait += Math.max(0, F.dock.q.length - F.dock.res); rate += F.dock.rate || 0; }
    return clamp(OUTMAX + Math.floor(wait / (2 * CARRY)) + Math.floor(rate * 20 / CARRY), Math.min(OUTMAX, N), N); };
  // each office gets as many cars as its pile needs, 1 to PERMAX: enough to carry what it makes in one round trip (rate: drives a second,
  // sampled every 5 s; trip: its cars' round trip, 60 s until one is back), with a fifth to spare. More than its two lay-by slots: the
  // extra cars are sent ahead (q) and wait on the in road for a slot. The pile's height counts too: one car per layer (TRAY drives), so a
  // pile that grows gets more and more cars and one that shrinks fewer (no new car goes out while an office has as many as it wants)
  const PERMAX = 10, TRIP0 = 60;
  const want = (F: Office) => { const d = F.dock;
    return clamp(Math.max(Math.ceil((d.rate || 0) * (d.trip || TRIP0) * 1.5 / CARRY), Math.ceil(d.q.length * 1.5 / TRAY)), 1, PERMAX); }; // (half again to spare, and a car per two thirds of a layer: a high or fast-filling pile is cleared sooner)
  // cars sent ahead per slot: one, two once the office wants more than five
  const aheadMax = (F: Office) => want(F) > 5 ? 2 : 1;
  const runs = (F: Office) => trucks.filter(t => t.F === F && (t.st === 'out' || t.st === 'load' || t.st === 'back')).length;
  // the run office F would give a car now: its lay-by slot and whether it is sent ahead (q), or null
  function pick(F: Office, run: number, OUT: number) {
    const d = F.dock, avail = d.q.length - d.res; if (run >= OUT || avail <= 0 || (avail < CARRY && d.age < 3) || runs(F) >= want(F)) return null;
      // two lay-by slots per office: the front one first; the rear one only for a full load, while the front one is taken
      const held = (s: number) => trucks.some(t => t.F === F && t.slot === s && (t.st === 'out' || t.st === 'load' || (t.st === 'back' && !t.ret)));
      // a car in slot 1 that is loading or loaded leaves through slot 0: no new car for slot 0 until it has gone, or it would wait for that one too
      const rearBusy = trucks.some(t => t.F === F && t.slot === 1 && (t.st === 'load' || (t.st === 'back' && !t.ret)));
      // (sent ahead: only a full load, aheadMax per slot, when the office needs more than two cars)
      const ahead = (s: number) => trucks.filter(t => t.F === F && t.slot === s && t.st === 'out' && t.q).length >= aheadMax(F);
      let slot = !held(0) ? (rearBusy ? -1 : 0) : !held(1) && avail >= CARRY ? 1 : -1, q = false;
      if (slot < 0 && want(F) > 2 && avail >= CARRY) { slot = !ahead(0) ? 0 : !ahead(1) ? 1 : -1; q = true; } return slot < 0 ? null : { slot, q, avail }; }
  function send(T: ArmouredCar, F: Office, p: { slot: number; q: boolean; avail: number }) {
    T.slot = p.slot; T.q = p.q; T.t0 = OS.simT; if (!goOut(T, F)) { T.q = false; return false; } T.F = F; F.truck = T; T.want = Math.min(CARRY, p.avail); F.dock.res += T.want; F.dock.age = 0; T.st = 'out'; return true; }
  const byAge = () => [...bldgs.values()].sort((a, b) => b.dock.age - a.dock.age); // the dock that has waited longest first
  function dispatch(dt: number) { OS.simT += dt; let run = onRun(); const N = fleet(), OUT = outMax(N);
    if (active() > N) { const I = trucks.find(t => t.st === 'idle' && t.k >= 1); if (I) garage(I); } // a smaller fleet: the idle cars go into the garage, one a frame
    for (const F of bldgs.values()) { const d = F.dock; d.acc = (d.acc || 0) + dt; if (d.acc >= 5) { const r = (d.n || 0) / d.acc; d.rate = d.rate == null ? r : d.rate * .6 + r * .4; d.n = 0; d.acc = 0; } }
    for (const F of byAge()) { const d = F.dock; d.age = d.q.length - d.res > 0 ? d.age + dt : 0; const p = pick(F, run, OUT); if (!p) continue;
      const T = trucks.find(t => t.st === 'idle' && t.k >= 1 && !t.ghost) || (active() < N && !trucks.some(t => t.st !== 'gar' && t.k < 1) ? another() : null); if (!T || T.k < 1) continue;
      if (send(T, F, p)) run++; }
  }
  /** A car that has just unloaded at ★: straight out on another run, if a dock wants one now (and the fleet is not over its size). */
  function takeSpare(T: ArmouredCar) { const N = fleet(); if (active() > N) return false; const run = onRun(), OUT = outMax(N);
    for (const F of byAge()) { const p = pick(F, run, OUT); if (p && send(T, F, p)) return true; } return false; }
  return { dispatch, takeSpare };
}
