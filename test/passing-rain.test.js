'use strict';
// rain-plan.ts: the passing shower's timing, where the rain front is, and how wet the streets are.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const load = () => import('data:text/javascript,' + encodeURIComponent(fs.readFileSync(path.join(__dirname, '..', 'dist', 'office', 'rain-plan.js'), 'utf8')));

test('timing', async () => {
  const P = await load();
  for (const r of [0, .5, .999]) { assert.ok(P.firstRain(r) >= 120 && P.firstRain(r) <= 240); assert.ok(P.nextRain(r) >= 420 && P.nextRain(r) <= 720); }
  assert.ok(P.SWEEP >= 40 && P.SWEEP <= 120, 'a shower crosses the town in a minute or so');
  assert.ok(P.TOTAL > P.SWEEP, 'the streets dry after it has passed');
});

test('the front crosses the town once, west to east, and starts and ends off its edges', async () => {
  const P = await load(), x0 = -100, x1 = 300; let prev = -Infinity;
  const b0 = P.band(0, x0, x1), bN = P.band(P.SWEEP, x0, x1);
  assert.ok(b0.hi <= x0, 'the band starts west of the town: ' + JSON.stringify(b0));
  assert.ok(bN.lo >= x1, 'and ends east of it');
  for (let t = 0; t <= P.SWEEP; t += 1) { const b = P.band(t, x0, x1); assert.ok(b.lo >= prev); prev = b.lo; assert.ok(Math.abs(b.hi - b.lo - P.WIDTH) < 1e-6); }
});

test('every place in town is rained on at some time, and not all at once', async () => {
  const P = await load(), x0 = -100, x1 = 300;
  for (let x = x0; x <= x1; x += 20) { let hit = false; for (let t = 0; t <= P.SWEEP; t += 1) if (P.raining(x, t, x0, x1)) hit = true; assert.ok(hit, 'x ' + x); }
  for (let t = 0; t <= P.SWEEP; t += 5) { let n = 0, all = 0; for (let x = x0; x <= x1; x += 20) { all++; if (P.raining(x, t, x0, x1)) n++; } assert.ok(n < all, 'not everywhere at t ' + t); }
  assert.equal(P.raining(0, -1, x0, x1), false); assert.equal(P.raining(0, P.SWEEP + 1, x0, x1), false);
});

test('the sheen builds up, peaks below 1.01, and is gone when the round is over', async () => {
  const P = await load(); let peak = 0, prev = 0, rose = false, fell = false;
  assert.equal(P.wet(-1), 0); assert.equal(P.wet(0), 0);
  for (let t = 0; t <= P.TOTAL + 1; t += .5) { const w = P.wet(t); assert.ok(w >= 0 && w <= 1, 'range ' + w); if (w > prev) rose = true; if (w < prev) fell = true; peak = Math.max(peak, w); prev = w; }
  assert.ok(rose && fell && peak > .9, 'rises, then dries: peak ' + peak);
  assert.equal(P.wet(P.TOTAL), 0); assert.equal(P.wet(P.TOTAL + 50), 0);
  // dries later than the rain stops
  assert.ok(P.wet(P.SWEEP + 5) > 0, 'still wet a little after the last drops');
});

test('umbrellas: open under the rain, closed outside it, popping open quickly', async () => {
  const P = await load();
  assert.equal(P.umbrella(1, 1, .05), 1); assert.equal(P.umbrella(0, 0, .05), 0);
  let k = 0; for (let i = 0; i < 100 && k < 1; i++) k = P.umbrella(k, 1, .05); assert.equal(k, 1);
  assert.ok(P.umbrella(0, 1, .05) > 0 && P.umbrella(0, 1, .05) < 1, 'it takes a moment');
  let c = 1; for (let i = 0; i < 100 && c > 0; i++) c = P.umbrella(c, 0, .05); assert.equal(c, 0);
  assert.ok(P.POP > .2 && P.POP < 1, 'the pop is under a second');
});
