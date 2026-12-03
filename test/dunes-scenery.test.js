'use strict';
// dunes/scenery-plan.ts (the sandstorm's clock, the herd's and the race's paths, the campfire's spot) and the scenery
// settings: pure math loaded from the build on its own, with terrain.js's numbers as the reference.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const DIST = path.join(__dirname, '..', 'dist', 'dunes');
const data = f => import('data:text/javascript,' + encodeURIComponent(fs.readFileSync(path.join(DIST, f), 'utf8')));
const settings = fs.readFileSync(path.join(__dirname, '..', 'src', 'settings.ts'), 'utf8');

const KEYS = ['sandstorm', 'herd', 'race', 'nightsky'];
for (const k of KEYS) {
  test(`settings: "${k}" has a default of on and a row in the Dunes group`, () => {
    assert.ok(new RegExp(`DEF: Record<string, boolean> = \\{[^}]*\\b${k}: true`).test(settings), `${k} is missing from DEF`);
    const dunes = /\['dunes', 'Dunes', \[(.*)\]\]\];/.exec(settings);
    assert.ok(dunes && dunes[1].includes(`['${k}',`), `${k} is missing from the Dunes group`);
  });
}

test('sandstorm: the sky and the wall follow one clock; the folk are indoors while the wall is over the town', async () => {
  const [P, T] = await Promise.all([data('scenery-plan.js'), data('terrain.js')]);
  assert.equal(P.stormK(0), 0);
  assert.equal(P.stormK(P.STORM.total), 0);
  assert.equal(P.stormK(P.STORM.total + 50), 0);
  let top = 0, last = 0;
  for (let t = 0; t <= P.STORM.rise; t += .25) { const k = P.stormK(t); assert.ok(k >= last - 1e-9, 'the sky darkens steadily'); last = k; top = Math.max(top, k); }
  assert.ok(Math.abs(top - 1) < 1e-9, 'the sky reaches full orange');
  assert.equal(P.stormK(P.STORM.rise + P.STORM.rage / 2), 1);
  for (let t = P.STORM.rise + P.STORM.rage; t <= P.STORM.total; t += .25) { const k = P.stormK(t); assert.ok(k <= last + 1e-9, 'and clears steadily'); last = k; }
  // the wall crosses the whole town, front to back, at a steady pace
  assert.ok(P.stormFront(0) < -T.SETTLE_R - 60, 'it starts well out of town');
  assert.ok(P.stormFront(P.STORM.total) > T.SETTLE_R + 60, 'and ends well past it');
  let f = -1e9; for (let t = 0; t <= P.STORM.total; t += .5) { const x = P.stormFront(t); assert.ok(x > f); f = x; }
  for (let t = 0; t <= P.STORM.total; t += .25) {
    const front = P.stormFront(t);
    if (front > -T.SETTLE_R - 10 && front - P.STORM.depth < T.SETTLE_R + 10) assert.ok(P.shelterAt(t), `folk are indoors at t=${t}, the wall at ${front.toFixed(0)}`);
  }
  assert.ok(!P.shelterAt(0) && !P.shelterAt(P.STORM.total), 'nobody is indoors before or after');
  assert.ok(P.shelterAt(P.STORM.rise + 1));
  assert.ok(P.stormK(P.STORM.rise / 2) > 0 && P.stormK(P.STORM.rise / 2) < 1, 'the sky is turning before the full storm');
});

// ground scenery outside the town: clear of the town, every farm (and the bare ground round it), the warden and crawler rings and the mesas
function groundClear(x, z, T, why) {
  const r = Math.hypot(x, z);
  assert.ok(r > T.SETTLE_R + 30, `${why}: (${x.toFixed(0)}, ${z.toFixed(0)}) is out of town`);
  assert.ok(Math.abs(r - T.PATROL_R) > 10 && Math.abs(r - T.WALKER_R) > 5 && r < 156, `${why}: r=${r.toFixed(1)} keeps off the warden and crawler rings and the mesas`);
  const zc = (T.FARM_Z0 + T.FARM_Z1) / 2, zh = (T.FARM_Z1 - T.FARM_Z0) / 2;
  for (const s of T.SLOTS) {
    const dx = x - s.x, dz = z - s.z, u = dx * s.px + dz * s.pz, v = dx * s.fx + dz * s.fz;
    const d = Math.hypot(Math.max(Math.abs(u) - T.FARM_HX, 0), Math.max(Math.abs(v - zc) - zh, 0));
    assert.ok(d > 12, `${why}: ${d.toFixed(1)} m from a farm`);
  }
  for (const b of T.BUILDINGS) assert.ok(Math.hypot(b.x - x, b.z - z) > 10, `${why}: clear of the buildings`);
}

test('herd: the beasts and the herder keep to a lane outside the town, between the farms and the mesas', async () => {
  const [P, T] = await Promise.all([data('scenery-plan.js'), data('terrain.js')]);
  assert.ok(P.HERD.r - P.HERD.half > T.WALKER_R + 5 && P.HERD.r + P.HERD.half < P.RACE.r - P.RACE.half - 2, 'its own lane, off the crawlers and the race');
  for (let a0 = 0; a0 < Math.PI * 2; a0 += .5) for (let k = 0; k <= 1; k += .02) for (const off of [-P.HERD.half, 0, P.HERD.half]) {
    const [x, z] = P.herdAt(a0, 1, k, off); groundClear(x, z, T, `herd a0=${a0.toFixed(1)} k=${k.toFixed(2)}`);
  }
  const a = P.herdAt(1, 1, 0, 0), b = P.herdAt(1, 1, 1, 0);
  assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) > 100, 'it crosses a good stretch of the dunes');
});

test('race: every bike, at every point of its laps, is outside the town and clear of the farms, rings, mesas and the herd lane', async () => {
  const [P, T] = await Promise.all([data('scenery-plan.js'), data('terrain.js')]);
  assert.equal(P.RACE_LANES.length, P.RACE_N);
  for (const l of P.RACE_LANES) assert.ok(Math.abs(l) <= P.RACE.half);
  for (let i = 1; i < P.RACE_LANES.length; i++) assert.ok(Math.abs(P.RACE_LANES[i] - P.RACE_LANES[i - 1]) >= 1.2, 'bikes in neighbouring lanes do not touch');
  for (let a0 = 0; a0 < Math.PI * 2; a0 += 1.3) for (let t = 0; t <= P.raceTime(); t += 1) for (let i = 0; i < P.RACE_N; i++) {
    const s = P.raceDist(i, t), [x, z] = P.raceAt(a0, P.RACE_LANES[i], s); groundClear(x, z, T, `bike ${i} t=${t}`);
    assert.ok(Math.hypot(x, z) > P.HERD.r + P.HERD.half + 1, 'and off the herd lane');
  }
});

test('race: the bikes start on a grid, never go backwards, and all finish their laps within the race time', async () => {
  const P = await data('scenery-plan.js');
  const total = P.RACE.laps * 2 * Math.PI * P.RACE.r;
  for (let i = 0; i < P.RACE_N; i++) {
    assert.ok(P.raceDist(i, 0) <= 0 && P.raceDist(i, 0) > -40, 'on the grid behind the line');
    let last = -1e9; for (let t = 0; t <= P.raceTime(); t += .25) { const s = P.raceDist(i, t); assert.ok(s > last, 'forward only'); last = s; }
    assert.ok(P.raceDist(i, P.raceTime()) >= total, `bike ${i} has finished`);
  }
  assert.ok(P.raceTime() > 40 && P.raceTime() < 200, 'a race of a minute or two');
});

test('race: the camera point (Race button) stays on the ring next to the leader, glides without jumps and waits at the finish line', async () => {
  const P = await data('scenery-plan.js');
  const total = P.RACE.laps * 2 * Math.PI * P.RACE.r, T = P.raceTime(), a0 = 2.1;
  let last = null;
  for (let t = 0; t <= T; t += .25) {
    const [x, z] = P.racePack(a0, t);
    assert.ok(Math.abs(Math.hypot(x, z) - P.RACE.r) < 1, `on the ring at t=${t}`);
    const near = P.RACE_LANES.some((l, i) => { const [bx, bz] = P.raceAt(a0, l, P.raceDist(i, t)); return Math.hypot(bx - x, bz - z) < 12; });
    if (t < T - 30) assert.ok(near, `a bike in the picture at t=${t}`);
    if (last) assert.ok(Math.hypot(x - last[0], z - last[1]) < P.RACE.speed * 1.4 * .25, `no jump at t=${t}`);
    last = [x, z];
  }
  const [fx, fz] = P.raceAt(a0, 0, total);
  assert.ok(Math.hypot(last[0] - fx, last[1] - fz) < 1, 'at the end it waits at the finish line');
});

test('campfire: the spot by the cantina is clear of streets, pavements, buildings, pads and stories, in sight from the overview, and walkers route round it', async () => {
  const [P, T, PL] = await Promise.all([data('scenery-plan.js'), data('terrain.js'), data('plan.js')]);
  const deps = { inside: T.inside, fixed: T.TOWN_FIXED, streets: T.TOWN_STREETS.radial.map(s => s.a), streetHw: T.TOWN_STREETS.radial[0].hw, maxR: T.SETTLE_R - 1 };
  const sobs = PL.storyObs(PL.planStories(T.BUILDINGS, deps), T.BUILDINGS);
  const b = T.BUILDINGS.find(q => q.k === 'cantina'); assert.ok(b, 'the town has a cantina');
  const door = [b.x + Math.sin(b.a) * (b.d / 2 + 1.1), b.z + Math.cos(b.a) * (b.d / 2 + 1.1)];
  const blocked = P.campBlocked({ obs: [...T.TOWN_OBS, ...T.ROAD_OBS, ...sobs], inside: T.inside, park: T.PARK, onRoad: (x, z, m) => T.roadAt(x, z, m) || T.paveAt(x, z, m) });
  const solid = (px, pz) => T.TOWN_OBS.some(o => T.inside(o, px, pz, 0));
  const spot = P.campfireSpot(door, T.SETTLE_R - 4, blocked, (px, pz) => P.viewHidden(px, pz, solid)); assert.ok(spot, 'there is room for a fire');
  const [x, z] = spot, R = P.CAMP.r;
  assert.ok(Math.hypot(x - b.x, z - b.z) < 16, 'outside the cantina');
  // the overview looks down the (1, 1, 1) diagonal: no building, hall or bay stands within 6 m of the fire on the camera's side
  for (let s = 0; s <= 6; s += .2) assert.ok(!solid(x + s / Math.SQRT2, z + s / Math.SQRT2), `nothing in front of the fire, ${s.toFixed(1)} m toward the camera`);
  assert.ok(Math.hypot(x, z) + R < T.SETTLE_R, 'in town');
  for (const o of [...T.TOWN_OBS, ...T.ROAD_OBS, ...sobs]) assert.ok(!T.inside(o, x, z, R), 'clear of every building, pad, story and their margins');
  for (const [px, pz] of T.PARK) assert.ok(Math.hypot(px - x, pz - z) > R, 'clear of the parked ships\' posts');
  for (const { a, hw } of T.TOWN_STREETS.radial) { const c = Math.cos(a), s = Math.sin(a); assert.ok(!(x * c + z * s > T.TOWN_STREETS.rings[0][0] - R && Math.abs(-x * s + z * c) < hw + R), 'not in or against a sled street'); }
  assert.ok(!T.roadAt(x, z, R) && !T.paveAt(x, z, R), 'not on a roadway or pavement');
  // walkers go round it: no leg of any route between town spots passes through the fire's circle
  const nav = T.makeStreetNav([...T.TOWN_OBS, ...T.PARK.map(([px, pz]) => ({ x: px, z: pz, r: 1 })), ...sobs, { x, z, r: R }], .2);
  let routes = 0;
  for (let i = 0; i < T.TOWN_SPOTS.length; i += 2) for (let j = 1; j < T.TOWN_SPOTS.length; j += 3) {
    const A = T.TOWN_SPOTS[i], B = T.TOWN_SPOTS[j]; if (Math.hypot(A[0] - x, A[1] - z) < R || Math.hypot(B[0] - x, B[1] - z) < R) continue;
    const rt = nav.route(A[0], A[1], B[0], B[1]); if (!rt) continue; routes++;
    const pts = [[A[0], A[1]], ...rt];
    for (let k = 1; k < pts.length; k++) { const [ax, az] = pts[k - 1], [bx, bz] = pts[k], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1, u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)); assert.ok(Math.hypot(ax + dx * u - x, az + dz * u - z) > R - .05, 'a route keeps out of the fire'); }
  }
  assert.ok(routes > 40, `${routes} routes checked`);
});
