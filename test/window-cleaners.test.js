'use strict';
// cleaner-plan.ts: the window cleaners' gondola on an office's front face: where it hangs, how it slides down and up. The
// constants mirror props.ts's building shell (guarded below).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const load = () => import('data:text/javascript,' + encodeURIComponent(fs.readFileSync(path.join(__dirname, '..', 'dist', 'office', 'cleaner-plan.js'), 'utf8')));
const BW = 18, BD = 13, BH = 9.2, AISLE = 7.6, ROWS = [1.55, 4.1, 6.5];

test('building constants still match', () => {
  const lay = fs.readFileSync(path.join(__dirname, '..', 'src', 'office', 'layout.ts'), 'utf8'), props = fs.readFileSync(path.join(__dirname, '..', 'src', 'office', 'props.ts'), 'utf8');
  assert.ok(/BW = 18, BD = 13, BH = 9\.2/.test(lay) && /AISLE = 7\.6/.test(lay), 'layout moved');
  assert.ok(/for \(const y of \[1\.55, 4\.1, 6\.5\]\)/.test(props), 'window rows moved');
});

test('the gondola hangs on the front face, clear of the wall and the door', async () => {
  const P = await load(), G = P.GONDOLA;
  assert.ok(G.z > BD / 2 + .3 && G.z - BD / 2 < 1.6, 'off the wall by a gondola depth, z ' + G.z);
  assert.ok(G.x - G.w / 2 > -BW / 2 + .5 && G.x + G.w / 2 < BW / 2 - .5, 'inside the corners');
  assert.ok(Math.abs(G.x - AISLE) > G.w / 2 + 1.2, 'clear of the door and its awning');
});

test('it stays between the ground and the roof for the whole round, and shows only while it is on the face', async () => {
  const P = await load();
  for (let t = 0; t <= P.DURATION + .001; t += .25) {
    const s = P.at(t);
    assert.ok(s.y >= .45 && s.y <= BH + .6, `y ${s.y} at ${t}`);
    assert.ok(s.k >= 0 && s.k <= 1, 'scale');
  }
  assert.equal(P.at(0).k, 0); assert.equal(P.at(P.DURATION).k, 0);
});

test('it stops at the three window rows, the worker at the window', async () => {
  const P = await load(), stops = new Set();
  for (let t = 0; t <= P.DURATION; t += .25) { const s = P.at(t); if (s.stop) stops.add(Math.round((s.y + P.GONDOLA.hand) * 100) / 100); }
  for (const r of ROWS) assert.ok([...stops].some(y => Math.abs(y - r) < .15), 'a stop at the window row ' + r + ' in ' + [...stops]);
});

test('it comes down once and goes up once', async () => {
  const P = await load(); let dir = 0, flips = 0, prev = P.at(0).y;
  for (let t = .25; t <= P.DURATION; t += .25) { const y = P.at(t).y, d = Math.sign(y - prev); if (d && d !== dir) { if (dir) flips++; dir = d; } prev = y; }
  assert.equal(flips, 1);
});

test('timing', async () => {
  const P = await load();
  for (const r of [0, .5, .999]) { assert.ok(P.firstRound(r) >= 60 && P.firstRound(r) <= 150); assert.ok(P.nextRound(r) >= 180 && P.nextRound(r) <= 360); }
});
