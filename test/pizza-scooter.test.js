'use strict';
// pizza-plan.ts: who gets the pizza (the office whose session has run longest, from the data the view already has; a random
// office when there is none), and where the scooter stops on the street in front of it.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const load = () => import('data:text/javascript,' + encodeURIComponent(fs.readFileSync(path.join(__dirname, '..', 'dist', 'office', 'pizza-plan.js'), 'utf8')));
const ag = (status, startedAt) => ({ status, startedAt });
const proj = (id, tasks) => ({ id, tasks });
const task = (status, startedAt, agents = []) => ({ status, startedAt, agents });
const NOW = 10_000_000;

test('the longest-running session gets the pizza', async () => {
  const P = await load();
  const st = { now: NOW, projects: [
    proj('a', [task('running', NOW - 60_000, [ag('running', NOW - 60_000)])]),
    proj('b', [task('running', NOW - 5_000_000, [ag('running', NOW - 5_000_000), ag('running', NOW - 100)])]),
    proj('c', [task('running', NOW - 900_000, [ag('running', NOW - 900_000)])]),
  ] };
  assert.equal(P.pickTarget(st, ['a', 'b', 'c'], () => 0), 'b');
});

test('finished sessions do not count, and only offices in town can be picked', async () => {
  const P = await load();
  const st = { now: NOW, projects: [
    proj('old', [task('done', NOW - 9_000_000, [ag('done', NOW - 9_000_000)])]),
    proj('gone', [task('running', NOW - 8_000_000, [ag('running', NOW - 8_000_000)])]),
    proj('x', [task('running', NOW - 1_000, [ag('running', NOW - 1_000)])]),
  ] };
  assert.equal(P.pickTarget(st, ['old', 'x'], () => 0), 'x');
});

test('a task that is running with no agent listed still counts, by the task start', async () => {
  const P = await load();
  const st = { now: NOW, projects: [proj('a', [task('running', NOW - 7_000_000)]), proj('b', [task('running', NOW - 1_000_000)])] };
  assert.equal(P.pickTarget(st, ['a', 'b'], () => 0), 'a');
});

test('no signal (nothing running, no data, bad times): random office, and null for none', async () => {
  const P = await load(), ids = ['a', 'b', 'c', 'd'];
  assert.equal(P.pickTarget(null, ids, () => 0), 'a');
  assert.equal(P.pickTarget(null, ids, () => 0.99), 'd');
  assert.equal(P.pickTarget({ now: NOW, projects: [proj('a', [task('idle', NOW - 5, [ag('idle', NOW - 5)])])] }, ids, () => 0.5), 'c');
  assert.equal(P.pickTarget({ now: NOW, projects: [proj('a', [task('running', NaN, [ag('running', NaN)])])] }, ids, () => 0.25), 'b');
  assert.equal(P.pickTarget(null, [], () => 0), null);
});

test('a tie goes to the first office in the list', async () => {
  const P = await load();
  const st = { now: NOW, projects: [proj('b', [task('running', NOW - 500, [ag('running', NOW - 500)])]), proj('a', [task('running', NOW - 500, [ag('running', NOW - 500)])])] };
  assert.equal(P.pickTarget(st, ['a', 'b'], () => 0), 'a');
});

test('the stop is on the outer, westbound lane in front of the office, on the shoulder side, with a door-side sidewalk spot', async () => {
  const P = await load(), ox = 120, oz = -33, z = oz + 18.6 - 2.85;
  const path = [[ox + 40, z], [ox + 13.2, z], [ox - 13.2, z], [ox - 40, z]];
  const s = P.pickStop(path, ox, oz);
  assert.ok(s, 'a stop');
  assert.ok(Math.abs(s.x - ox) < 1.5 && Math.abs(s.z - z) < .01, `x ${s.x} z ${s.z}`);
  assert.equal(path[s.i][1], z); assert.ok(path[s.i][0] >= s.x && path[s.i + 1][0] <= s.x, 'between the points it names');
  assert.ok(Math.abs(s.rot - -Math.PI / 2) < .01 || Math.abs(s.rot - 3 * Math.PI / 2) < .01, 'heading west (atan2 dx, dz)');
  assert.ok(s.door[1] > s.z - 3 && s.door[1] < s.z - 1.2, 'the door spot is on the sidewalk north of the lane: ' + s.door);
  assert.ok(Math.abs(s.door[0] - s.x) < 9, 'in front of the building');
});

test('no stop on an eastbound path, on the inner lane, or on a path that never passes the office', async () => {
  const P = await load(), ox = 0, oz = 0;
  assert.equal(P.pickStop([[-40, 15.75], [40, 15.75]], ox, oz), null, 'eastbound');
  assert.equal(P.pickStop([[40, oz + 18.6 - .95], [-40, oz + 18.6 - .95]], ox, oz), null, 'inner lane');
  assert.equal(P.pickStop([[300, 15.75], [200, 15.75]], ox, oz), null, 'away');
});

test('timing', async () => {
  const P = await load();
  for (const r of [0, .5, .999]) { assert.ok(P.firstOrder(r) >= 90 && P.firstOrder(r) <= 180); assert.ok(P.nextOrder(r) >= 300 && P.nextOrder(r) <= 540); assert.ok(P.waitAtDoor(r) >= 4 && P.waitAtDoor(r) <= 8); }
});
