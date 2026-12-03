'use strict';
// dunes/terrain.ts: the Dunes view's site plan and ground (pure math, loaded from the build on its own).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const load = () => import('data:text/javascript,' + encodeURIComponent(fs.readFileSync(path.join(__dirname, '..', 'dist', 'dunes', 'terrain.js'), 'utf8')));

test('there is a farm slot per farm and no two farms overlap', async () => {
  const T = await load();
  assert.equal(T.SLOTS.length, T.MAXF);
  const zc = (T.FARM_Z0 + T.FARM_Z1) / 2, zh = (T.FARM_Z1 - T.FARM_Z0) / 2;
  const R = Math.hypot(T.FARM_HX, zh); // each farm fits in a circle of this radius round its centre
  const centres = T.SLOTS.map(s => T.farmToWorld(s, 0, zc));
  for (let i = 0; i < centres.length; i++) for (let j = i + 1; j < centres.length; j++) {
    const d = Math.hypot(centres[i][0] - centres[j][0], centres[i][1] - centres[j][1]);
    assert.ok(d > 2 * R, `slots ${i} and ${j} are ${d.toFixed(1)} apart`);
  }
  for (const [x, z] of centres) assert.ok(Math.hypot(x, z) - R > T.SETTLE_R, 'no farm on the settlement');
});

test('farms face away from the depot and the patrol ring runs between the farm rings', async () => {
  const T = await load();
  for (const s of T.SLOTS) {
    const [hx, hz] = T.farmToWorld(s, 0, T.HOMEZ), [rx, rz] = T.farmToWorld(s, 0, T.ROW0 + 4 * T.ROWDZ);
    assert.ok(Math.hypot(hx, hz) < Math.hypot(rx, rz), 'the homestead is on the depot side of the rows');
    for (const lx of [-T.FARM_HX, T.FARM_HX]) for (const lz of [T.FARM_Z0, T.FARM_Z1]) {
      const r = Math.hypot(...T.farmToWorld(s, lx, lz));
      assert.ok(Math.abs(r - T.PATROL_R) > 1, 'the patrol ring does not cross a farm');
      assert.ok(r < T.WALKER_R - 8, 'the crawlers walk outside every farm');
    }
  }
});

test('the ground is flat under the settlement and every farm, and never below zero', async () => {
  const T = await load();
  assert.equal(T.heightAt(0, 0), 0);
  for (const s of T.SLOTS) for (const lx of [-T.FARM_HX, 0, T.FARM_HX]) for (const lz of [T.FARM_Z0, T.HOMEZ, 0, T.FARM_Z1]) {
    const [x, z] = T.farmToWorld(s, lx, lz);
    assert.ok(T.heightAt(x, z) < 1e-9, `farm ground at ${x.toFixed(1)},${z.toFixed(1)}`);
  }
  let max = 0;
  for (let x = -220; x <= 220; x += 7) for (let z = -220; z <= 220; z += 7) { const h = T.heightAt(x, z); assert.ok(h >= 0); max = Math.max(max, h); }
  assert.ok(max > 2, 'there are dunes');
});

test('the pile grows with the total, monotonic and capped', async () => {
  const T = await load();
  assert.equal(T.pileN(0), 0);
  assert.equal(T.pileN(1), 1);
  let last = 0;
  for (const t of [1e3, 1e4, 1e5, 1e6, 1e7, 1e8, 1e9, 1e10, 1e12]) { const n = T.pileN(t); assert.ok(n >= last); assert.ok(n <= T.PILE); last = n; }
  assert.equal(T.pileN(1e12), T.PILE);
});

test('pad and pile spots never share a place', async () => {
  const T = await load();
  const uniq = (n, f) => new Set(Array.from({ length: n }, (_, i) => f(i).map(v => v.toFixed(3)).join())).size;
  assert.equal(uniq(T.PADCAP, T.padSpot), T.PADCAP);
  assert.equal(uniq(T.PILE, T.pileSpot), T.PILE);
});

test('warden routes never pass through a building, a homestead, a field or a pad', async () => {
  const T = await load();
  for (const used of [[0, 1, 2, 3, 4, 5], [0, 2, 5, 6, 9, 13], T.SLOTS.map((_, i) => i)]) {
    const obs = T.walkObs(used), nav = T.makeNav(obs);
    const starts = [T.GARRISON_OUT, ...Array.from({ length: 12 }, (_, k) => { const a = k / 12 * Math.PI * 2; return [Math.cos(a) * T.PATROL_R, Math.sin(a) * T.PATROL_R]; })];
    for (const i of used) {
      const goal = T.postSpot(T.SLOTS[i], 3);
      for (let k = 0; k < 4; k++) assert.ok(!obs.some(o => T.inside(o, ...T.postSpot(T.SLOTS[i], k), .3)), `post ${k} of slot ${i} is clear`);
      for (const a of [...starts, T.postSpot(T.SLOTS[(i + 3) % T.SLOTS.length], 0)]) {
        const p = [a, ...nav.route(a[0], a[1], goal[0], goal[1])];
        for (let s = 1; s < p.length; s++) for (const o of obs) {
          if (T.inside(o, a[0], a[1], .7)) continue; // a squad standing at a post of another farm starts inside its margin
          assert.ok(!T.segHits(o, p[s - 1][0], p[s - 1][1], p[s][0], p[s][1], .4), `route to slot ${i} from ${a.map(v => v.toFixed(0))} crosses an obstacle`);
        }
      }
    }
  }
});

test('farmhands walk round the homestead and behind the rows, never through a tower', async () => {
  const T = await load();
  for (let r = 0; r < T.MAXROW; r++) for (let j = 0; j < T.CAP; j++) {
    const tz = T.ROW0 + r * T.ROWDZ, tx = (j - (T.CAP - 1) / 2) * T.TOWDX, p = T.handPath(tx, tz);
    for (let s = 1; s < p.length; s++) {
      const [ax, az] = p[s - 1], [bx, bz] = p[s];
      if (s > 1) assert.ok(!T.segHits({ x: 0, z: T.HOMEZ, r: 3.3 }, ax, az, bx, bz), 'clear of the dome');
      for (let rr = 0; rr < T.MAXROW; rr++) for (let jj = 0; jj < T.CAP; jj++) { // every tower, and its row's pipe in front of it
        const ox = (jj - (T.CAP - 1) / 2) * T.TOWDX, oz = T.ROW0 + rr * T.ROWDZ;
        assert.ok(!T.segHits({ x: ox, z: oz, r: .45 }, ax, az, bx, bz), `row ${r} tower ${j}: segment ${s} hits tower ${rr}/${jj}`);
        assert.ok(!T.segHits({ x: 0, z: oz - .75, ux: 1, uz: 0, hx: T.CAP * T.TOWDX / 2, hz: .12 }, ax, az, bx, bz), `row ${r} tower ${j}: segment ${s} crosses the pipe of row ${rr}`);
      }
    }
  }
});

test('sled parking spots and duel grounds are clear', async () => {
  const T = await load();
  assert.ok(T.PARK.length >= 8);
  for (const [x, z] of T.PARK) {
    assert.ok(!T.SETTLE_OBS.some(o => T.inside(o, x, z, 1.4)), `park ${x.toFixed(1)},${z.toFixed(1)}`);
    for (const [x2, z2] of T.PARK) if (x2 !== x || z2 !== z) assert.ok(Math.hypot(x2 - x, z2 - z) >= 3.2);
  }
  const farms = T.SLOTS.flatMap(s => T.farmObs(s));
  for (const [x, z] of T.DUEL_SPOTS) {
    assert.ok(!farms.some(o => T.inside(o, x, z, 3)), 'no farm on a duel ground');
    assert.ok(Math.hypot(x, z) > T.SETTLE_R + 6);
  }
});

test('the town: buildings inside it and apart, spots clear, and townsfolk routes clear of every building', async () => {
  const T = await load();
  assert.ok(T.BUILDINGS.length >= 20, `${T.BUILDINGS.length} buildings`);
  for (const k of ['house', 'shop', 'dome', 'cantina', 'tank']) assert.ok(T.BUILDINGS.some(b => b.k === k), `a ${k}`);
  for (const b of T.BUILDINGS) assert.ok(Math.hypot(b.x, b.z) < T.SETTLE_R, 'inside the town');
  for (const [x, z] of T.PORTS) assert.ok(Math.hypot(x, z) + T.PORT_R < T.SETTLE_R, 'bays inside the town');
  for (let i = 0; i < T.PORTS.length; i++) for (let j = i + 1; j < T.PORTS.length; j++)
    assert.ok(Math.hypot(T.PORTS[i][0] - T.PORTS[j][0], T.PORTS[i][1] - T.PORTS[j][1]) > 2 * T.PORT_R + 2, 'bays apart');
  assert.ok(T.TOWN_SPOTS.length >= 30);
  // the same obstacles as folk.ts: buildings, counters, awning poles, porches, and the landing pads
  const obs = [...T.TOWN_OBS, ...T.PARK.map(([x, z]) => ({ x, z, r: 1 }))], nav = T.makeNav(obs, .45);
  for (const [x, z] of T.TOWN_SPOTS) assert.ok(!obs.some(o => T.inside(o, x, z, .5)), `spot ${x.toFixed(1)},${z.toFixed(1)} is clear`);
  // every spot reachable from the plaza and back, and a fixed sample of spot pairs (all pairs would take minutes)
  const hub = T.TOWN_SPOTS.reduce((b, s) => Math.hypot(s[0], s[1]) < Math.hypot(b[0], b[1]) ? s : b, T.TOWN_SPOTS[0]);
  const pairs = T.TOWN_SPOTS.flatMap(s => [[hub, s], [s, hub]]);
  for (let k = 0, n = T.TOWN_SPOTS.length; k < 400; k++) pairs.push([T.TOWN_SPOTS[(k * 7919) % n], T.TOWN_SPOTS[(k * 104729 + 13) % n]]);
  for (const [a, b] of pairs) {
    if (a === b) continue;
    const p = [a, ...nav.route(a[0], a[1], b[0], b[1])];
    for (let s = 1; s < p.length; s++) for (const o of obs)
      assert.ok(!T.segHits(o, p[s - 1][0], p[s - 1][1], p[s][0], p[s][1], .25), `town route ${a.slice(0, 2).map(v => v.toFixed(1))} -> ${b.slice(0, 2).map(v => v.toFixed(1))} crosses an obstacle`);
  }
});

test('townsfolk walk on the pavements and cross a street only straight across', async () => {
  const T = await load();
  const obs = [...T.TOWN_OBS, ...T.PARK.map(([x, z]) => ({ x, z, r: 1 }))], nav = T.makeStreetNav(obs, .2);
  let seed = 12345; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, n = T.TOWN_SPOTS.length;
  const BODY = .2, MAXX = 9; // a body's radius off the pavement still counts as on it; the widest crossing (an avenue at a junction)
  let len = 0, road = 0, crossings = 0, routes = 0;
  for (let k = 0; k < 300; k++) {
    const a = T.TOWN_SPOTS[Math.floor(rnd() * n)], b = T.TOWN_SPOTS[Math.floor(rnd() * n)]; if (a === b) continue;
    const r = nav.route(a[0], a[1], b[0], b[1]); assert.ok(r, `a way from spot ${a.slice(0, 2).map(v => v.toFixed(1))} to ${b.slice(0, 2).map(v => v.toFixed(1))}`);
    const p = [[a[0], a[1]], ...r]; routes++;
    let runStart = null, last = null;
    const endRun = () => { // one stretch on the roadway: it must be short and straight across a ring street (along a radius) or an avenue (at right angles)
      const [sx, sz] = runStart, [ex, ez] = last, L = Math.hypot(ex - sx, ez - sz); crossings++;
      assert.ok(L < MAXX, `a crossing ${L.toFixed(1)} m long at ${sx.toFixed(1)},${sz.toFixed(1)}`);
      const ang = Math.atan2(ez - sz, ex - sx), mx = (sx + ex) / 2, mz = (sz + ez) / 2, rad = Math.atan2(mz, mx);
      let best = Infinity;
      for (const { a: av } of T.TOWN_STREETS.radial) { for (const nrm of [rad, av + Math.PI / 2]) { let d = Math.abs(ang - nrm) % Math.PI; d = Math.min(d, Math.PI - d); best = Math.min(best, d); } }
      assert.ok(L < .6 || best < .6, `a crossing at ${mx.toFixed(1)},${mz.toFixed(1)} is ${(best * 57.3).toFixed(0)} degrees off straight across`);
    };
    for (let i = 1; i < p.length; i++) {
      const L = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]), m = Math.max(1, Math.ceil(L / .1));
      for (let s = 0; s < m; s++) {
        const x = p[i - 1][0] + (p[i][0] - p[i - 1][0]) * (s + .5) / m, z = p[i - 1][1] + (p[i][1] - p[i - 1][1]) * (s + .5) / m;
        len += L / m;
        if (T.roadAt(x, z, BODY)) { road += L / m; if (!runStart) runStart = [x, z]; last = [x, z]; } else if (runStart) { endRun(); runStart = last = null; }
      }
    }
    if (runStart) endRun();
  }
  assert.ok(routes > 250);
  assert.ok(road / len < .30, `${(road / len * 100).toFixed(1)}% of the walking is on the roadway (${crossings} crossings over ${routes} routes)`);
});

test('the town: streets lined with rows of houses, bars on the plaza, nothing overlapping', async () => {
  const T = await load();
  const S = T.TOWN_STREETS, homes = T.BUILDINGS.filter(b => b.k !== 'tank');
  assert.ok(homes.length >= 70, `${homes.length} buildings`);
  assert.ok(T.BUILDINGS.filter(b => b.k === 'bar').length >= 2, 'bars');
  // a point is on a street: a ring street, a radial street or an alley
  const ang = (x, z, a) => { const c = Math.cos(a), s = Math.sin(a); return { along: x * c + z * s, off: Math.abs(-x * s + z * c) }; };
  const onStreet = (x, z) => { const r = Math.hypot(x, z);
    return S.rings.some(([r0, r1]) => r >= r0 - .2 && r <= r1 + .2) || [...S.radial, ...S.alleys].some(({ a, hw }) => { const q = ang(x, z, a); return q.along > 0 && q.off < hw + .2; }); };
  for (const b of homes) { // each front door opens on a street
    const fx = Math.sin(b.a), fz = Math.cos(b.a), o = b.k === 'dome' ? b.w / 2 + .9 : b.d / 2 + .9;
    assert.ok(onStreet(b.x + fx * o, b.z + fz * o), `${b.k} at ${b.x.toFixed(1)},${b.z.toFixed(1)} fronts a street`);
  }
  // terraced: most buildings have a neighbour wall to wall in their row
  const nb = homes.filter(b => homes.some(c => c !== b && Math.hypot(c.x - b.x, c.z - b.z) < (b.w + c.w) / 2 + .9 && Math.abs(Math.hypot(c.x, c.z) - Math.hypot(b.x, b.z)) < 1.6));
  assert.ok(nb.length > homes.length * .7, `${nb.length} of ${homes.length} in rows`);
  // no two buildings overlap: no corner (or centre) of one inside another
  const corners = b => { if (b.k === 'dome' || b.k === 'tank') return [[b.x, b.z]]; const ux = Math.cos(b.a), uz = -Math.sin(b.a), fx = Math.sin(b.a), fz = Math.cos(b.a);
    return [[b.x, b.z], ...[[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([i, j]) => [b.x + i * b.w / 2 * .98 * ux + j * b.d / 2 * .98 * fx, b.z + i * b.w / 2 * .98 * uz + j * b.d / 2 * .98 * fz])]; };
  const shape = b => b.k === 'dome' || b.k === 'tank' ? { x: b.x, z: b.z, r: b.w / 2 } : { x: b.x, z: b.z, ux: Math.cos(b.a), uz: -Math.sin(b.a), hx: b.w / 2, hz: b.d / 2 };
  for (const b of T.BUILDINGS) for (const c of T.BUILDINGS) if (b !== c && Math.hypot(b.x - c.x, b.z - c.z) < 9)
    for (const [x, z] of corners(c)) assert.ok(!T.inside(shape(b), x, z), `${c.k} at ${c.x.toFixed(1)},${c.z.toFixed(1)} runs into ${b.k} at ${b.x.toFixed(1)},${b.z.toFixed(1)}`);
  // nothing on a street, the bays or the garrison
  for (const b of T.BUILDINGS) {
    if (b.k === 'tank') continue;
    for (const [x, z] of corners(b)) { const r = Math.hypot(x, z); assert.ok(!S.rings.some(([r0, r1]) => r > r0 + .05 && r < r1 - .05), `${b.k} at ${b.x.toFixed(1)},${b.z.toFixed(1)} on a ring street`); }
  }
});

test('duels: on the open sand between the town and the inner farms, clear of the landing bays and the farms', async () => {
  const T = await load();
  const farmR = Math.min(...T.SLOTS.map(s => Math.hypot(s.x, s.z)));
  const farmObs = T.SLOTS.flatMap(s => T.farmObs(s));
  for (const spot of T.DUEL_SPOTS) {
    const [a, b] = T.duelEnds(spot), pts = [spot, a, b];
    for (const [x, z] of pts) {
      const r = Math.hypot(x, z);
      assert.ok(r > T.SETTLE_R + 5 && r < farmR - 5, `duel point ${x.toFixed(1)},${z.toFixed(1)} at r ${r.toFixed(1)} is not between the town and the farms`);
      for (const [px, pz] of T.PORTS) assert.ok(Math.hypot(x - px, z - pz) > T.PORT_R + 8, `duel point ${x.toFixed(1)},${z.toFixed(1)} by a landing bay`);
      for (const o of farmObs) assert.ok(!T.inside(o, x, z, 3), `duel point ${x.toFixed(1)},${z.toFixed(1)} on a farm`);
    }
  }
});

test('sleds waiting for a farm pad hold on the pad\'s own side, out of the way of a loaded sled leaving it for town', async () => {
  const T = await load();
  for (const s of T.SLOTS.slice(0, 6)) { // the inner farms, each at the end of an avenue
    const a = Math.atan2(s.z, s.x), lat = ([x, z]) => -x * Math.sin(a) + z * Math.cos(a);
    const [lx, lz] = T.farmToWorld(s, T.LOAD[0], T.LOAD[1]), inMouth = T.polarAt(a, T.SLED_MOUTH, -T.SLED_LANE);
    // the way a loaded sled leaves: from the pad to the in lane at the avenue's mouth
    const segD = (px, pz) => { const dx = inMouth[0] - lx, dz = inMouth[1] - lz, t = Math.max(0, Math.min(1, ((px - lx) * dx + (pz - lz) * dz) / (dx * dx + dz * dz))); return Math.hypot(px - lx - t * dx, pz - lz - t * dz); };
    for (let k = 0; k < 4; k++) {
      const h = T.holdSpot(s, k), at = `farm ${s.x.toFixed(0)},${s.z.toFixed(0)} hold ${k} at ${h[0].toFixed(1)},${h[1].toFixed(1)}`;
      assert.ok(lat(h) > lat([lx, lz]), `${at}: not on the pad's side of the avenue`);
      assert.ok(segD(h[0], h[1]) > 3, `${at}: in the way of a sled leaving the pad`);
      assert.ok(Math.hypot(h[0], h[1]) > T.SETTLE_R + 2, `${at}: in town`);
      for (const o of T.farmObs(s)) assert.ok(!T.inside(o, h[0], h[1], .7), `${at}: on the farm`);
    }
  }
});

test('sled lanes: a lane each way on every avenue, a one-way plaza ring, all clear of the buildings and pavements', async () => {
  const T = await load();
  // a sled is 1.1 wide: its middle keeps .55 from everything sleds keep clear of (and from the parking pads and the mast)
  const nav = T.makeNav([...T.ROAD_OBS, ...T.PARK.map(([x, z]) => ({ x, z, r: .9 }))], .55);
  const segs = (pts, what) => { for (let i = 1; i < pts.length; i++) assert.ok(nav.clear(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]), `${what}: ${pts[i - 1].map(v => v.toFixed(1))} -> ${pts[i].map(v => v.toFixed(1))}`); };
  segs([T.polarAt(0, T.SLED_RING), ...T.ringArc(0, .01)], 'the ring');
  T.TOWN_STREETS.radial.forEach(({ a }, k) => {
    const o = [T.polarAt(a + T.SLED_DA, T.SLED_RING), T.polarAt(a, T.SLED_INNER, T.SLED_LANE), ...T.avenueLane(k, true, T.SLED_INNER, T.SLED_MOUTH)];
    const i = [T.polarAt(a, T.SLED_MOUTH, -T.SLED_LANE), ...T.avenueLane(k, false, T.SLED_MOUTH, T.SLED_INNER), T.polarAt(a - T.SLED_DA, T.SLED_RING)];
    segs(o, `avenue ${k} out`); segs(i, `avenue ${k} in`);
    // the two lanes pass with room between (sleds 1.1 wide)
    for (const p of o.slice(1)) for (const q of i.slice(0, -1)) if (Math.abs(Math.hypot(...p) - Math.hypot(...q)) < .01) assert.ok(Math.hypot(p[0] - q[0], p[1] - q[1]) > 1.6);
  });
  // one way round: every arc runs against the angle, the out lane leaves the ring before the in lane joins it
  for (const [a0, a1] of [[0, 1], [1, 0], [3, -3], [2, 2]]) { const b = T.ringTo(a0, a1); assert.ok(b <= a0 + 1e-9 && b > a0 - Math.PI * 2 - 1e-9); }
  assert.ok(T.ringTo(1 + T.SLED_DA, 1 - T.SLED_DA) > 1 - T.SLED_DA - 1e-9 - 0 && T.ringTo(1 + T.SLED_DA, 1 - T.SLED_DA) < 1 + T.SLED_DA);
});

test('route and path helpers', async () => {
  const T = await load();
  const nav = T.makeNav([{ x: 0, z: 0, r: 2 }]);
  assert.deepEqual(nav.route(-5, 5, 5, 5), [[5, 5]], 'a clear line is one step');
  const p = nav.route(-5, 0, 5, 0);
  assert.ok(p.length > 1); assert.deepEqual(p[p.length - 1], [5, 0]);
  assert.equal(T.pathLen([[0, 0], [3, 4], [3, 0]]), 9);
  assert.deepEqual(T.pathAt([[0, 0], [3, 4], [3, 0]], 7), [3, 2]);
  assert.deepEqual(T.pathAt([[0, 0], [3, 4]], 99), [3, 4]);
});

test('assignNearest pairs each target with the nearest unused source', async () => {
  const { assignNearest } = await load();
  assert.deepEqual(assignNearest([[0, 0], [10, 0]], [[9, 0], [1, 0]]), [1, 0]);
  assert.deepEqual(assignNearest([[0, 0]], [[5, 0], [1, 0]]), [-1, 0]);
  assert.deepEqual(assignNearest([], [[1, 1]]), [-1]);
});

// dunes/plan.ts: ministory placements and guard beats (pure; the terrain data is passed in)
const loadPlan = () => import('data:text/javascript,' + encodeURIComponent(fs.readFileSync(path.join(__dirname, '..', 'dist', 'dunes', 'plan.js'), 'utf8')));
const bodyOf = b => b.k === 'dome' || b.k === 'tank' ? { x: b.x, z: b.z, r: b.w / 2 } : { x: b.x, z: b.z, ux: Math.cos(b.a), uz: -Math.sin(b.a), hx: b.w / 2, hz: b.d / 2 };

test('ministories stand at homes, shops and bars, clear of other buildings and the streets', async () => {
  const T = await load(), P = await loadPlan();
  const deps = { inside: T.inside, fixed: T.TOWN_FIXED, streets: T.TOWN_STREETS.radial.map(s => s.a), streetHw: T.TOWN_STREETS.radial[0].hw, maxR: T.SETTLE_R - 1 };
  const plan = P.planStories(T.BUILDINGS, deps);
  const want = { home: ['house', 'dome'], shop: ['shop'], bar: ['cantina', 'bar'] };
  for (const kind of Object.keys(want)) assert.ok(plan.some(p => p.spec.kind === kind), `a ${kind} story exists`);
  assert.ok(plan.length >= 10, `${plan.length} stories`);
  const ids = new Set(plan.map(p => p.spec.id)); assert.ok(ids.size >= 8, `${ids.size} story varieties in town`);
  for (const p of plan) {
    const b = T.BUILDINGS[p.bi];
    assert.ok(want[p.spec.kind].includes(b.k), `${p.spec.id} at a ${b.k}`);
    assert.ok(p.pts.length >= 1);
    for (const [x, z] of p.pts) {
      assert.ok(Math.hypot(x, z) <= T.SETTLE_R - 1, 'in town');
      for (const o of T.TOWN_FIXED) assert.ok(!T.inside(o, x, z, .3), 'clear of the hall, bays and garrison');
      T.BUILDINGS.forEach((o, i) => { if (i !== p.bi) assert.ok(!T.inside(bodyOf(o), x, z, .3), `${p.spec.id} is inside another building`); });
      for (const { a: sa, hw } of T.TOWN_STREETS.radial) { const c = Math.cos(sa), s = Math.sin(sa); assert.ok(!(x * c + z * s > 0 && Math.abs(-x * s + z * c) < hw - .7), 'not in a street'); }
      assert.ok(Math.hypot(x - b.x, z - b.z) < 5, 'near its building');
    }
  }
  assert.ok(plan.filter(p => p.spec.kind === 'bar').every(p => p.spec.actors.length >= 3), 'a bar has a bartender and patrons');
});

test('townsfolk walk round the ministories: no route goes through a story figure or its table, and most spots stay reachable', async () => {
  const T = await load(), P = await loadPlan();
  const deps = { inside: T.inside, fixed: T.TOWN_FIXED, streets: T.TOWN_STREETS.radial.map(s => s.a), streetHw: T.TOWN_STREETS.radial[0].hw, maxR: T.SETTLE_R - 1 };
  const plan = P.planStories(T.BUILDINGS, deps), sobs = P.storyObs(plan, T.BUILDINGS);
  // every figure and prop is covered by an obstacle
  for (const p of plan) {
    const b = T.BUILDINGS[p.bi];
    for (const q of [...p.spec.actors, ...p.spec.props]) { const [x, z] = P.worldPt(b, q.x, q.z); assert.ok(sobs.some(o => T.inside(o, x, z)), `${p.spec.id} at ${b.k} not covered`); }
  }
  const obs = [...T.TOWN_OBS, ...T.PARK.map(([x, z]) => ({ x, z, r: 1 })), ...sobs], nav = T.makeStreetNav(obs, .2);
  const spots = P.clearOfStories(T.TOWN_SPOTS, sobs, T.inside);
  assert.ok(spots.length >= T.TOWN_SPOTS.length * .85, `${spots.length} of ${T.TOWN_SPOTS.length} spots left clear of the stories`);
  const hub = spots.reduce((b, s) => Math.hypot(s[0], s[1]) < Math.hypot(b[0], b[1]) ? s : b, spots[0]);
  const ok = spots.filter(s => nav.route(hub[0], hub[1], s[0], s[1]));
  assert.ok(ok.length >= spots.length * .9, `${ok.length} of ${spots.length} spots reachable`);
  const figs = plan.flatMap(p => p.pts);
  let seed = 777; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 200; k++) {
    const a = ok[Math.floor(rnd() * ok.length)], b = ok[Math.floor(rnd() * ok.length)]; if (a === b) continue;
    const p = [[a[0], a[1]], ...nav.route(a[0], a[1], b[0], b[1])];
    for (let i = 1; i < p.length; i++) {
      const L = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]), m = Math.max(1, Math.ceil(L / .1));
      for (let s = 0; s <= m; s++) {
        const x = p[i - 1][0] + (p[i][0] - p[i - 1][0]) * s / m, z = p[i - 1][1] + (p[i][1] - p[i - 1][1]) * s / m;
        const hit = figs.find(([fx, fz]) => Math.hypot(fx - x, fz - z) < .35);
        assert.ok(!hit, `a walker's way passes through a story figure at ${hit && hit.map(v => v.toFixed(1))}`);
      }
    }
  }
});

test('every shop story is placed somewhere in town, sweeping included', async () => {
  const T = await load(), P = await loadPlan();
  const deps = { inside: T.inside, fixed: T.TOWN_FIXED, streets: T.TOWN_STREETS.radial.map(s => s.a), streetHw: T.TOWN_STREETS.radial[0].hw, maxR: T.SETTLE_R - 1 };
  const ids = P.planStories(T.BUILDINGS, deps).map(p => p.spec.id);
  for (const id of ['shop-serve', 'shop-haggle', 'shop-sweep', 'shop-browse']) assert.ok(ids.filter(i => i === id).length >= 2, `${id}: ${ids.filter(i => i === id).length}`);
});

test('guards walk their beats round the ministories, never through a story figure', async () => {
  const T = await load(), P = await loadPlan();
  const deps = { inside: T.inside, fixed: T.TOWN_FIXED, streets: T.TOWN_STREETS.radial.map(s => s.a), streetHw: T.TOWN_STREETS.radial[0].hw, maxR: T.SETTLE_R - 1 };
  const plan = P.planStories(T.BUILDINGS, deps), sobs = P.storyObs(plan, T.BUILDINGS), figs = plan.flatMap(p => p.pts);
  const spots = P.clearOfStories(T.TOWN_SPOTS, sobs, T.inside);
  const nav = T.makeNav([...T.TOWN_OBS, ...sobs], .5), beats = P.planBeats(spots, T.GARRISON_DOOR, T.GARRISON.a, 8);
  for (const b of beats) {
    const { path } = P.beatPath(nav.route, T.GARRISON_DOOR, b);
    for (let i = 1; i < path.length; i++) for (let s = 0; s <= 20; s++) {
      const x = path[i - 1][0] + (path[i][0] - path[i - 1][0]) * s / 20, z = path[i - 1][1] + (path[i][1] - path[i - 1][1]) * s / 20;
      const hit = figs.find(([fx, fz]) => Math.hypot(fx - x, fz - z) < .35);
      assert.ok(!hit, `a guard's beat passes through a story figure at ${hit && hit.map(v => v.toFixed(1))}`);
    }
  }
});

test('town guards have their own look, not the patrol wardens\' white armour', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'dist', 'dunes', 'guards.js'), 'utf8');
  assert.match(src, /import \{[^}]*\bguard\b[^}]*\} from '\.\/models\.js'/, 'guards.js draws its figures with guard() from models');
  assert.doesNotMatch(src, /\bwarden\(/, 'not with warden()');
  const models = fs.readFileSync(path.join(__dirname, '..', 'dist', 'dunes', 'models.js'), 'utf8');
  assert.match(models, /export function guard\(/);
});

test('guards walk beats on the pavement from the garrison door, through the plaza, and back', async () => {
  const T = await load(), P = await loadPlan();
  const nav = T.makeNav(T.TOWN_OBS, .5), beats = P.planBeats(T.TOWN_SPOTS, T.GARRISON_DOOR, T.GARRISON.a, 8);
  assert.equal(beats.length, 8);
  const ends = new Set();
  for (const beat of beats) {
    const { path, stopIdx } = P.beatPath(nav.route, T.GARRISON_DOOR, beat);
    assert.deepEqual(path[0], T.GARRISON_DOOR); assert.deepEqual(path[path.length - 1], T.GARRISON_DOOR);
    assert.equal(stopIdx.length, beat.stops.length);
    assert.ok(beat.stops.some(s => Math.hypot(s.x, s.z) < 10.5), 'pauses at the plaza');
    assert.ok(beat.stops.length >= 3);
    for (let i = 1; i < path.length - 1; i++) {
      const [x, z] = path[i]; assert.ok(Math.hypot(x, z) <= T.SETTLE_R + 6, 'in town (or at the garrison)');
      for (const o of T.TOWN_OBS) assert.ok(!T.inside(o, x, z, .2), `beat point ${x.toFixed(1)},${z.toFixed(1)} is on the pavement`);
    }
    for (let i = 2; i < path.length - 1; i++) for (const o of T.TOWN_OBS) assert.ok(!T.segHits(o, path[i - 1][0], path[i - 1][1], path[i][0], path[i][1], .15), 'beat leg crosses an obstacle');
    ends.add(beat.stops.map(s => s.x.toFixed(1)).join());
  }
  assert.ok(ends.size >= 6, 'the beats differ');
});
