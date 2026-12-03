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

const KEYS = ['sandstorm'];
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
