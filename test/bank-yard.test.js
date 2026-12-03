'use strict';
// bank-yard.ts: the bank yard's layout and the armoured cars' loop round the bank. A car is 1.5 x 3.9 m: the paths must
// keep it inside the fences, clear of the bank, on turns it can drive, and the stop by the last bay clear of the east side.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const load = () => import('data:text/javascript,' + encodeURIComponent(fs.readFileSync(path.join(__dirname, '..', 'dist', 'office', 'bank-yard.js'), 'utf8')));
const HW = .75, BAYS = [...Array(16).keys()];
const all = Y => [['toStar', Y.toStar()], ['starToOut', Y.starToOut()], ['starToGarage', Y.starToGarage()],
  ...BAYS.map(i => ['starToBay ' + i, Y.starToBay(i)]), ...BAYS.map(i => ['bayRevE ' + i, Y.bayRevE(i)])];
const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6;

test('loop paths stay inside the fences', async () => {
  const Y = await load(), { BFW, BFX, BBZ, BFZ } = Y.YARD;
  for (const [n, P] of all(Y)) for (const [x, z] of P) {
    assert.ok(x >= BFW + 1 - 1e-9 && x <= BFX - 1 + 1e-9, `${n}: x ${x} outside the fences`);
    assert.ok(z >= BBZ + 1 - 1e-9 && z <= BFZ + 1e-9, `${n}: z ${z} outside the fences`);
  }
});

test('no path crosses the bank', async () => {
  const Y = await load(), [x0, x1, z0, z1] = Y.YARD.PLINTH, m = HW + .3;
  for (const [n, P] of all(Y)) P.forEach(([x, z], i) => {
    if (n === 'starToGarage' && i === P.length - 1) { assert.ok(z <= z0 - .2, `garage stop ${z} not outside the plinth`); return; }
    assert.ok(!(x > x0 - m && x < x1 + m && z > z0 - m && z < z1 + m), `${n}: point ${i} (${x}, ${z}) too close to the bank`);
  });
});

test('turns are drivable', async () => {
  const Y = await load();
  for (const [n, P] of all(Y)) for (let i = 1; i < P.length - 1; i++) {
    const [a, b, c] = [P[i - 1], P[i], P[i + 1]], A = Math.hypot(b[0] - c[0], b[1] - c[1]), B = Math.hypot(a[0] - c[0], a[1] - c[1]), C = Math.hypot(a[0] - b[0], a[1] - b[1]);
    const cross = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
    if (cross < 1e-6 * B * B || A < 1e-9 || C < 1e-9) continue;
    const R = A * B * C / (2 * cross); assert.ok(R >= 1.85, `${n}: turn radius ${R.toFixed(2)} at point ${i}`);
  }
});

test('paths join up', async () => {
  const Y = await load(), { BIX, BZ, BOX, AZ, STAR } = Y.YARD;
  const s = Y.toStar(), o = Y.starToOut();
  assert.ok(near(s[0], [BIX, BZ]) && near(s.at(-1), STAR), 'toStar runs from bank:in to the star');
  assert.ok(near(o[0], STAR) && near(o.at(-1), [BOX, AZ]), 'starToOut runs from the star to bank:out');
  assert.ok(near(Y.starToGarage()[0], STAR), 'starToGarage starts at the star');
  for (const i of BAYS) { const p = Y.starToBay(i), r = Y.bayRevE(i);
    assert.ok(near(p[0], STAR), `starToBay ${i} starts at the star`);
    assert.ok(near(p.at(-1), r[0]), `starToBay ${i} ends where the reverse starts`);
    assert.ok(near(r.at(-1), [Y.bayX(i), Y.bayZ(i)]), `bayRevE ${i} ends in the bay`); }
});

test('bay stop clears the east side', async () => {
  const Y = await load(), { BIX, BAYRE } = Y.YARD;
  for (const i of BAYS) assert.ok(Y.bayX(i) + BAYRE + 1.95 <= BIX - HW - .4 + 1e-9, `bay ${i}: stop nose at ${Y.bayX(i) + BAYRE + 1.95}`);
});

test('star stands behind the bank', async () => {
  const { YARD: { PLINTH, STAR, BBZ } } = await load();
  assert.ok(PLINTH[2] - STAR[1] >= 2.5, 'star too close to the bank');
  assert.ok(STAR[1] - BBZ >= 3, 'star too close to the back fence');
});
