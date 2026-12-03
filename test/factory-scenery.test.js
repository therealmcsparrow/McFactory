'use strict';
// Pure logic of the factory scenery modules (src/factory/shift.ts, drone.ts, train.ts, cat.ts): routes keep clear of halls and
// robot roads, schedules and target choices, track geometry, and each module's settings key. Layout constants are copied from
// layout.ts / roads.ts on purpose: if the layout moves, these tests say the scenery has to follow.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { importDist } = require('./factory-sim');

const OX1 = 23.1, CW = 25, CD = 27, XP = 11.7, HX = 8.5, PITCH = 3.2, SD = 2.4, ZR = 13.5, ZG = 6.75, ZT = CD + 8, ROUT = 2.2, LANE_HALF = 1.25;
const CX1 = OX1 - XP - 1.7, CX2 = OX1 + CW - XP - 1.7;
const SLOTS = [[-1, 0], [1, 0], [-1, -1], [1, -1], [-1, 1], [1, 1], [-2, 0], [2, 0], [-2, -1], [2, -1], [-2, 1], [2, 1]];
const slot = k => { const [i, j] = SLOTS[k], s = Math.sign(i), c = Math.abs(i); return { ox: s * (OX1 + (c - 1) * CW), oz: j * CD, d: s < 0 ? 1 : -1 }; };
const hallD = n => n * PITCH + 1.8 + SD;
const world = (f, lx, lz) => [f.ox + f.d * lx, f.oz + f.d * lz];
/** Robot-road obstacles in world coordinates: road strips (centre line, half width) and roundabout discs. */
const ROADS = (() => {
  const strips = [], discs = [];
  for (const s of [-1, 1]) {
    for (const cx of [CX1, CX2]) strips.push({ x0: s * cx, z0: -ZT, x1: s * cx, z1: ZT });
    for (const z of [-ZR, ZR]) strips.push({ x0: s * CX1, z0: z, x1: s * CX2, z1: z });
    for (const cx of [CX1, CX2]) for (const z of [-ZT, -ZR, ZR, ZT]) discs.push({ x: s * cx, z, r: ROUT });
    for (const z of [-ZG, ZG]) discs.push({ x: s * CX1, z, r: ROUT });
  }
  strips.push({ x0: -CX1, z0: ZR, x1: CX1, z1: ZR }, { x0: -CX1, z0: -ZR, x1: CX1, z1: -ZR });
  return { strips, discs };
})();
const segDist = (px, pz, s) => { const dx = s.x1 - s.x0, dz = s.z1 - s.z0, l2 = dx * dx + dz * dz || 1, u = Math.max(0, Math.min(1, ((px - s.x0) * dx + (pz - s.z0) * dz) / l2)); return Math.hypot(px - s.x0 - u * dx, pz - s.z0 - u * dz); };
const roadClear = (x, z) => Math.min(...ROADS.strips.map(s => segDist(x, z, s) - LANE_HALF), ...ROADS.discs.map(c => Math.hypot(x - c.x, z - c.z) - c.r));
const hallDist = (f, D, x, z) => { const dx = Math.abs((x - f.ox) * f.d) , lx = (x - f.ox) * f.d, lz = (z - f.oz) * f.d; return Math.max(-HX - lx, lx - HX, Math.abs(lz) - D / 2); }; // > 0: outside that hall's footprint (box lx -HX..HX)
const samples = (pts, step = .25) => { const out = []; for (let i = 1; i < pts.length; i++) { const [ax, az] = pts[i - 1], [bx, bz] = pts[i], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / step)); for (let k = 0; k <= n; k++) out.push([ax + (bx - ax) * k / n, az + (bz - az) * k / n]); } return out; };

test('settings: the scenery modules each have a toggle that their module reads', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'settings.ts'), 'utf8');
  for (const [key, file] of [['shift', 'shift.ts'], ['drone', 'drone.ts'], ['train', 'train.ts'], ['cat', 'cat.ts']].filter(([, f]) => fs.existsSync(path.join(__dirname, '..', 'src', 'factory', f)))) {
    assert.ok(new RegExp(`\\['${key}', '`).test(src), `${key} is in the Factory settings group`);
    assert.ok(new RegExp(`${key}: true`).test(src), `${key} defaults to on`);
    assert.ok(fs.readFileSync(path.join(__dirname, '..', 'src', 'factory', file), 'utf8').includes(`'${key}'`), `${file} reads ${key}`);
  }
});

// ── 1. shift change
test('shift: the clock-out and clock-in walks stay beside their hall, clear of every hall and robot road', async () => {
  const S = await importDist('factory/shift.js');
  for (let k = 0; k < SLOTS.length; k++) for (let n = 0; n <= 6; n++) { // (0 lines: an empty project's hall)
    const f = slot(k), D = hallD(n), r = S.shiftRoutes(f.d, D);
    assert.ok(r.out.length >= 2 && r.inn.length >= 2, 'both walks have legs');
    for (const [name, pts] of [['out', r.out], ['inn', r.inn], ['hut', [...r.hut, r.hut[0]]]]) {
      for (const [x, z] of samples(pts.map(p => world(f, p.x, p.z)))) {
        const lx = (x - f.ox) * f.d; if (name !== 'hut' && lx > -HX - .05) continue; // the door leg starts inside the wall
        assert.ok(roadClear(x, z) > .3, `slot ${k} n ${n} ${name}: (${x.toFixed(1)}, ${z.toFixed(1)}) is ${roadClear(x, z).toFixed(2)} m from a road`);
        for (let m = 0; m < SLOTS.length; m++) assert.ok(hallDist(slot(m), hallD(6), x, z) > (m === k ? .1 : 0), `slot ${k} n ${n} ${name}: (${x.toFixed(1)}, ${z.toFixed(1)}) is inside hall ${m}`);
      }
    }
    for (const p of r.hut) assert.ok(Math.abs(p.z) <= D / 2, 'the hut stands beside its own hall');
    for (const pts of [r.out, r.inn]) for (let i = 1; i < pts.length; i++) assert.ok(pts[i].x === pts[i - 1].x || pts[i].z === pts[i - 1].z, 'legs run along an axis');
  }
});

test('shift: the delay between shifts, the hall choice and the hand-over are deterministic', async () => {
  const S = await importDist('factory/shift.js');
  assert.ok(S.shiftDelay(0) >= 45 && S.shiftDelay(1) <= 150 && S.shiftDelay(0) < S.shiftDelay(1), 'a shift change every minute or two');
  assert.equal(S.pickHall([], null, .5), null, 'no hall, no shift');
  assert.equal(S.pickHall(['a'], 'a', .5), 'a', 'a lone hall may repeat');
  assert.notEqual(S.pickHall(['a', 'b', 'c'], 'b', .5), 'b', 'not the same hall twice in a row');
  assert.equal(S.pickHall(['a', 'b', 'c'], null, 0), 'a'); assert.equal(S.pickHall(['a', 'b', 'c'], null, .999), 'c');
  const ph = S.shiftPhase(0); assert.equal(ph.name, 'siren');
  assert.equal(S.shiftPhase(S.SIREN_T + .1).name, 'swap'); assert.equal(S.shiftPhase(S.SIREN_T + S.SWAP_T + .1).name, 'done');
});

// ── 2. inspection drone
test('drone: it goes to a hall with an error, otherwise any hall at random', async () => {
  const D = await importDist('factory/drone.js');
  assert.equal(D.pickTarget([], new Set(), null, .5), null, 'no hall, no target');
  assert.equal(D.pickTarget(['a', 'b', 'c'], new Set(['b']), null, .01), 'b', 'the errored hall wins whatever the dice say');
  assert.equal(D.pickTarget(['a', 'b', 'c'], new Set(['b', 'c']), null, .99), 'c', 'among several errors the dice choose');
  assert.equal(D.pickTarget(['a', 'b', 'c'], new Set(['gone']), null, 0), 'a', 'an error on a hall that is gone is ignored: random');
  assert.equal(D.pickTarget(['a', 'b', 'c'], new Set(), null, .99), 'c', 'no error signal: random');
  assert.notEqual(D.pickTarget(['a', 'b', 'c'], new Set(), 'b', .5), 'b', 'random picks avoid the hall just visited');
  assert.equal(D.pickTarget(['a', 'b'], new Set(['a']), 'a', .5), 'a', 'a hall still in error is revisited');
  assert.ok(D.droneDelay(0) >= 25 && D.droneDelay(1) <= 90 && D.droneDelay(0) < D.droneDelay(1));
});

test('drone: the sweep stays over its hall, from end to end and back, and the flight is straight legs', async () => {
  const D = await importDist('factory/drone.js');
  for (const Dp of [3.5, 10, 23.4]) {
    let lo = 9, hi = -9;
    for (let u = 0; u <= 1; u += .01) { const z = D.sweepZ(u, Dp); lo = Math.min(lo, z); hi = Math.max(hi, z); assert.ok(Math.abs(z) <= Dp / 2 + 1e-9, 'inside the hall length'); }
    assert.ok(lo < -Dp / 2 + 1 && hi > Dp / 2 - 1, 'it covers the whole line');
    assert.ok(Math.abs(D.sweepZ(0, Dp) - D.sweepZ(1, Dp)) < 1e-9, 'it ends where it began');
  }
  const legs = D.droneLegs(1, 23.4); assert.ok(legs.length >= 3);
  for (const l of legs) assert.ok(l.y >= D.DRONE_H - 1e-9 || l.park, 'it flies above the roof line (halls are 3.9 high plus the open roof)');
});

// ── 3. supply train
const allHallsDist = (x, z) => Math.min(...SLOTS.map((_, m) => hallDist(slot(m), hallD(6), x, z)));
test('train: the track runs round the site clear of every hall and robot road, and the spur stops short of the roads', async () => {
  const T = await importDist('factory/train.js'), P = T.trackPath();
  assert.ok(P.len > 100 && P.pts.length > 100);
  for (let i = 1; i < P.pts.length; i++) assert.ok(Math.hypot(P.pts[i][0] - P.pts[i - 1][0], P.pts[i][1] - P.pts[i - 1][1]) < .6, 'the track is continuous (no gaps)');
  assert.deepEqual(P.pts[0].map(Math.round), [-T.LOOP.x, 0].map(Math.round), 'it starts at the home siding on the loop');
  for (const [x, z] of P.pts) { assert.ok(allHallsDist(x, z) > 1.5, `track point (${x.toFixed(1)}, ${z.toFixed(1)}) is ${allHallsDist(x, z).toFixed(2)} m from a hall`); assert.ok(roadClear(x, z) > 1.5, `track point (${x.toFixed(1)}, ${z.toFixed(1)}) is ${roadClear(x, z).toFixed(2)} m from a road`); }
  // the whole loop (also the half the train does not drive) keeps clear
  for (const [x, z] of samples(T.loopPts(), .5)) { assert.ok(allHallsDist(x, z) > 1.5, `loop (${x.toFixed(1)}, ${z.toFixed(1)}) hall`); assert.ok(roadClear(x, z) > 1.5, `loop (${x.toFixed(1)}, ${z.toFixed(1)}) road`); }
  const end = P.pts[P.pts.length - 1]; assert.ok(Math.abs(end[0]) < 1e-6 && end[1] < -17 && end[1] > -20, 'the spur ends in the back yard, north of the back road');
  assert.ok(P.pts.filter(p => p[0] > -7 && p[1] > -34.9).every(p => Math.abs(p[0]) < 1e-6), 'the turnout ends square on the spur line (no kink)');
  assert.ok(Math.abs(P.buffer - P.len) < 1e-6, 'the buffer stop is the end of the path');
  const a = T.pointAt(P, 0), b = T.pointAt(P, P.len); assert.ok(Math.hypot(a.dx, a.dz) > .99 && Math.hypot(b.dx, b.dz) > .99, 'headings are unit vectors');
});

test('train: the unloading belt and its posts keep off the robot roads; the train brakes to its stops and the delay is bounded', async () => {
  const T = await importDist('factory/train.js'), B = T.BELT;
  for (const [x, z] of B.posts) { assert.ok(roadClear(x, z) > .15, `belt post (${x}, ${z}) stands on a road`); assert.ok(z < -9.5, 'posts stand behind the warehouse back wall'); }
  assert.ok(B.y1 > 5.3, 'the belt runs over the back wall'); assert.ok(B.z1 > -9.6 && B.z1 <= -8.4);
  let s = 3, v = 0; for (let i = 0; i < 4000 && !(s === 60 && v === 0); i++) { const o = T.trainStep(s, v, 60, 1 / 30); assert.ok(o.v <= T.VMAX + 1e-9 && o.s <= 60 + 1e-9, 'never over the speed or the stop'); s = o.s; v = o.v; }
  assert.equal(s, 60); assert.equal(v, 0, 'it comes to rest exactly at the stop');
  s = 60; v = 0; for (let i = 0; i < 4000 && s > 3; i++) { const o = T.trainStep(s, v, 3, 1 / 30); s = o.s; v = o.v; } assert.equal(s, 3, 'and backs to the other stop');
  assert.ok(T.trainDelay(0) >= 50 && T.trainDelay(1) <= 180 && T.trainDelay(0) < T.trainDelay(1));
});

// ── 4. factory cat
const GARAGE = { x0: 3.2, x1: 6.6, z0: 16.4, z1: 19 }; // the repair garage's footprint (vehicles/tow-truck.ts)
test('cat: the crates and every walk between them stay in the front yard, clear of the roads, the garage and the halls', async () => {
  const C = await importDist('factory/cat.js'), N = C.PERCHES.length; assert.ok(N >= 4, 'several crates to choose from');
  const garageDist = (x, z) => Math.max(GARAGE.x0 - x, x - GARAGE.x1, GARAGE.z0 - z, z - GARAGE.z1);
  for (let i = 0; i < N; i++) {
    const p = C.PERCHES[i]; assert.ok(roadClear(p.x, p.z) > 1.2 && garageDist(p.x, p.z) > 1.5 && allHallsDist(p.x, p.z) > 4, `crate ${i} at (${p.x}, ${p.z}) is clear`);
    for (let j = 0; j < N; j++) { if (i === j) continue; assert.ok(Math.hypot(p.x - C.PERCHES[j].x, p.z - C.PERCHES[j].z) > 3, `crates ${i} and ${j} are apart`);
      const [a, b] = C.catLeg(i, j); for (const [x, z] of samples([a, b], .25)) { assert.ok(roadClear(x, z) > .9, `walk ${i}->${j}: (${x.toFixed(1)}, ${z.toFixed(1)}) is near a road`); assert.ok(garageDist(x, z) > 1, `walk ${i}->${j} passes the garage`); assert.ok(allHallsDist(x, z) > 3); } }
  }
  assert.ok(C.PERCHES.some(p => p.near) && C.PERCHES.some(p => !p.near), 'some crates by the road (a robot can chase the cat off), some in quiet corners');
});

test('cat: a passing robot chases it off; it flees to a quiet crate, otherwise it wanders to any other', async () => {
  const C = await importDist('factory/cat.js'), p = C.PERCHES[C.PERCHES.findIndex(q => q.near)], R = C.SCARE;
  const rb = (dx, o = {}) => ({ x: p.x + dx, z: p.z, v: 2, born: 1, dying: 0, ...o });
  assert.equal(C.scaredBy([rb(R - .1)], p.x, p.z), true, 'a moving robot close by');
  assert.equal(C.scaredBy([rb(R + .5)], p.x, p.z), false, 'too far');
  assert.equal(C.scaredBy([rb(1, { v: 0 })], p.x, p.z), false, 'a parked robot does not bother it');
  assert.equal(C.scaredBy([rb(1, { dying: 1 }), rb(1, { born: 0 })], p.x, p.z), false, 'robots that are not really there are ignored');
  assert.equal(C.scaredBy([], p.x, p.z), false);
  for (let from = 0; from < C.PERCHES.length; from++) for (const r of [0, .3, .6, .99]) {
    const f = C.nextPerch(from, true, r), w = C.nextPerch(from, false, r);
    assert.notEqual(f, from); assert.notEqual(w, from); assert.equal(C.PERCHES[f].near, false, 'a chased cat runs for a quiet crate'); assert.ok(w >= 0 && w < C.PERCHES.length);
  }
  assert.ok(C.napTime(0) >= 20 && C.napTime(1) <= 90 && C.napTime(0) < C.napTime(1));
});

// ── headless smoke: the built scene with two empty halls (one sim per process, so all the scenery smoke checks share it)
const mkProject = (id, n) => ({ id, name: id, cwd: '', branch: '', color: '#88aaff', tasks: [], lastActivity: n, needsHuman: 0 });
let simP = null;
const withHalls = () => simP || (simP = (async () => { const { createSim } = require('./factory-sim'); const sim = await createSim({ robots: 4 });
  sim.api.sync({ projects: [mkProject('p1', 2), mkProject('p2', 1)], events: [], now: Date.now(), startedAt: 0, hours: 1, loading: false, ready: true }, [], new Map(), true); return sim; })());

test('shift (scene): a shift runs end to end on a real hall, the workers keep to the strip behind it, and it ends cleanly', async () => {
  const { fac } = await withHalls(), sh = fac.shift;
  assert.equal(sh.info().running, false);
  assert.ok(sh.now(), 'a shift starts when asked');
  assert.equal(sh.now(), false, 'only one shift at a time');
  const seen = [];
  for (let t = 0; t < 40 && sh.info().running; t += .1) { fac.step(.1); for (const w of sh.info().workers) seen.push(w.at); }
  assert.ok(seen.length > 10, 'workers were seen walking');
  assert.equal(sh.info().running, false, 'the shift is over within the time budget');
  for (const [x, , z] of seen) assert.ok(roadClear(x, z) > .25, `a worker at (${x}, ${z}) stayed off the roads`);
});

test('train (scene): a delivery runs home -> spur -> unload -> home, the cars stay on the track, clear of halls and roads', async () => {
  const { fac } = await withHalls(), tr = fac.train;
  assert.equal(tr.info().ph, 'home'); assert.ok(tr.now(), 'a delivery starts when asked'); assert.equal(tr.now(), false, 'one train at a time');
  const phases = new Set(), seen = [];
  for (let t = 0; t < 400 && tr.info().ph !== 'home'; t += .1) { fac.step(.1); phases.add(tr.info().ph); for (const c of tr.info().cars) seen.push(c); }
  for (const p of ['in', 'unload', 'out']) assert.ok(phases.has(p), `phase ${p} happened`);
  assert.equal(tr.info().ph, 'home', 'it is back home'); assert.ok(seen.length > 100);
  for (const [x, z] of seen) { assert.ok(allHallsDist(x, z) > 1, `car at (${x}, ${z}) near a hall`); assert.ok(roadClear(x, z) > 1, `car at (${x}, ${z}) near a road`); }
  assert.ok(tr.info().delivered >= 1, 'the cargo went over the belt');
});

test('cat (scene): it naps on a crate; a scare sends it down, along a clear walk, up onto another crate, where it naps again', async () => {
  const { fac } = await withHalls(), cat = fac.cat, C = await importDist('factory/cat.js');
  const i0 = cat.info().perch; assert.equal(cat.info().ph, 'nap'); assert.equal(cat.scare(), true, 'a scare takes');
  assert.equal(cat.scare(), false, 'already startled: a second scare changes nothing');
  const phases = new Set(), seen = [];
  for (let t = 0; t < 60 && !(cat.info().ph === 'nap' && cat.info().perch !== i0); t += .05) { fac.step(.05); phases.add(cat.info().ph); seen.push(cat.info().at); }
  for (const p of ['startle', 'down', 'walk', 'up']) assert.ok(phases.has(p), `phase ${p} happened`);
  assert.equal(cat.info().ph, 'nap'); assert.notEqual(cat.info().perch, i0, 'on another crate'); assert.equal(C.PERCHES[cat.info().perch].near, false, 'a quiet one');
  for (const [x, y, z] of seen) { assert.ok(roadClear(x, z) > .8, `the cat at (${x}, ${z}) stayed off the roads`); assert.ok(y >= 0 && y < 2); }
});

const failEv = (p) => ({ id: 'e1', t: 1, type: 'failed', agentId: 'a', projectId: p, level: 'error', text: '' });
test('drone (scene): an error event sends it to that hall, it sweeps and leaves; with no error it still picks a hall', async () => {
  const { fac, api } = await withHalls(), dr = fac.drone;
  assert.equal(dr.info().running, false);
  api.sync({ projects: [mkProject('p1', 2), mkProject('p2', 1)], events: [failEv('p1')], now: Date.now(), startedAt: 0, hours: 1, loading: false, ready: true }, [failEv('p1')], new Map(), false);
  assert.ok(dr.now(), 'it launches'); assert.equal(dr.info().hall, 'p1', 'to the hall that had the error');
  const seen = []; for (let t = 0; t < 90 && dr.info().running; t += .1) { fac.step(.1); if (dr.info().at) seen.push(dr.info().at); }
  assert.ok(seen.length > 50, 'it was seen flying'); assert.equal(dr.info().running, false, 'it flies off and is done');
  for (const [, y] of seen) assert.ok(y >= 5.9, 'above the halls');
  assert.ok(dr.now(), 'again'); assert.ok(['p1', 'p2'].includes(dr.info().hall), 'with no error left it picks a hall at random');
});
