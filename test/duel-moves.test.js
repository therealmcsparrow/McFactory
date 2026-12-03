'use strict';
// duel-moves.ts: the blade duel's moves, pure. Each move poses the attacker X and the defender Y at progress p (0..1).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const load = () => import('data:text/javascript,' + encodeURIComponent(fs.readFileSync(path.join(__dirname, '..', 'dist', 'dunes', 'duel-moves.js'), 'utf8')));
const TAU = Math.PI * 2;
const body = () => ({ x: 0, z: 0, th: 0, rz: 0, lockYaw: null, air: { position: { y: 0 } }, pivot: { rotation: { x: 0, y: 0, z: 0 } }, inner: { scale: { y: 1 } } });
// the pair as the circling leaves them: 2.3 m apart (a 1.15 m circle), X west of Y
function pose(m, p, side = 1) {
  const X = body(), Y = body(), s = { X, Y, x0: -1.15, z0: 0, y0x: 1.15, y0z: 0, ux: 1, uz: 0, nx: 0, nz: 1, side };
  X.x = s.x0; Y.x = s.y0x; m.run(p, s, 3.7); return { X, Y };
}
const turns = a => Math.abs(a / TAU - Math.round(a / TAU)) * TAU; // how far an angle is from a whole number of turns

test('the duel has its acrobatic moves on top of the old ones', async () => {
  const names = (await load()).MOVES.map(m => m.name);
  for (const n of ['combo', 'leap', 'spin', 'bind', 'roll', 'charge', 'sweep', 'aerial', 'handspring', 'orbit']) assert.ok(names.includes(n), n + ' is missing');
  assert.equal(names[0], 'combo', 'the finale combo stays first');
});

test('every move starts and ends on the sand, upright', async () => {
  for (const m of (await load()).MOVES) for (const p of [0, 1]) for (const side of [1, -1]) {
    const { X, Y } = pose(m, p, side);
    for (const [who, F] of [['X', X], ['Y', Y]]) {
      assert.ok(Math.abs(F.air.position.y) < .02, `${m.name} p ${p}: ${who} in the air at ${F.air.position.y}`);
      for (const k of ['x', 'y', 'z']) assert.ok(turns(F.pivot.rotation[k]) < .02, `${m.name} p ${p}: ${who} turned ${F.pivot.rotation[k]} about ${k}`);
      assert.ok(Math.abs(F.inner.scale.y - 1) < .02, `${m.name} p ${p}: ${who} crouched`);
    }
  }
});

test('the acrobatic moves take someone well off the sand, and nobody flies off or sinks in', async () => {
  for (const m of (await load()).MOVES) {
    let top = 0;
    for (let p = 0; p <= 1.0001; p += .01) for (const F of Object.values(pose(m, p))) {
      const y = F.air.position.y; top = Math.max(top, y);
      assert.ok(y >= -.001 && y <= 3, `${m.name} p ${p.toFixed(2)}: air ${y}`);
      assert.ok(F.inner.scale.y > .55 && F.inner.scale.y <= 1.001, `${m.name}: crouch ${F.inner.scale.y}`);
    }
    if (['sweep', 'aerial', 'handspring', 'orbit'].includes(m.name)) assert.ok(top > .6, `${m.name} tops out at ${top.toFixed(2)} m`);
  }
});

test('they never stand inside each other: close only when one is high over the other', async () => {
  for (const m of (await load()).MOVES) for (const side of [1, -1]) for (let p = 0; p <= 1.0001; p += .01) {
    const { X, Y } = pose(m, p, side), d = Math.hypot(X.x - Y.x, X.z - Y.z), up = Math.max(X.air.position.y, Y.air.position.y);
    assert.ok(d > .55 || up > 1.2, `${m.name} p ${p.toFixed(2)} side ${side}: ${d.toFixed(2)} m apart, ${up.toFixed(2)} m up`);
  }
});

test('a move leaves the pair at fighting distance, so the circling picks up where they stand', async () => {
  for (const m of (await load()).MOVES) for (const side of [1, -1]) {
    const { X, Y } = pose(m, 1, side), d = Math.hypot(X.x - Y.x, X.z - Y.z);
    assert.ok(d > 1.2 && d < 4.5, `${m.name}: ends ${d.toFixed(2)} m apart`);
  }
});

test('moves with a parry have the blades meet inside the move', async () => {
  for (const m of (await load()).MOVES) if (m.parry) assert.ok(m.parry[0] >= 0 && m.parry[1] <= 1 && m.parry[0] < m.parry[1], m.name);
});
