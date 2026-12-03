'use strict';
// lunch-plan.ts: where the lunch food truck parks (on the westbound outer lane, at the park's footpath mouth, serving side
// to the park), where its queue stands, and the timing of a lunch. The constants mirror layout.ts (guarded below).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const load = () => import('data:text/javascript,' + encodeURIComponent(fs.readFileSync(path.join(__dirname, '..', 'dist', 'office', 'lunch-plan.js'), 'utf8')));
const STZ = 18.6, LO = 2.85, SH = 2.1, PARK = [43.6, 80, -8, 12.3];

test('layout constants still match', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'office', 'layout.ts'), 'utf8');
  assert.ok(/STZ = 18\.6/.test(src), 'STZ moved');
  assert.ok(/box: \[43\.6, 80, -8, 12\.3\]/.test(src) || /43\.6, 80, -8, 12\.3/.test(src), 'park box moved');
});

// a through path as the road net gives it: in over the gate, round the roundabout, west along the north (outer) lane
const west = [[100, STZ - LO], [80, STZ - LO], [70, STZ - LO], [40, STZ - LO], [20, STZ - LO]];
const east = [[20, STZ + LO], [40, STZ + LO], [70, STZ + LO], [100, STZ + LO]];

test('the truck parks on the westbound outer lane at the footpath mouth, facing west', async () => {
  const P = await load(), s = P.pickSpot(west);
  assert.ok(s, 'a spot');
  assert.ok(Math.abs(s.z - (STZ - LO)) < .05, 'on the outer westbound lane, z ' + s.z);
  assert.ok(Math.abs(s.x - 54.5) < 5, 'by the footpath mouth, x ' + s.x);
  assert.ok(Math.abs(s.rot + Math.PI / 2) < .05, 'heading west, rot ' + s.rot);
  assert.ok(s.z > PARK[3] && s.z - PARK[3] < 8, 'next to the park, south of it');
});

test('the truck leaves the footpath mouth clear (its west end is east of it)', async () => {
  const P = await load(), s = P.pickSpot(west);
  assert.ok(s.x - 1.7 > 54.5 + .6, 'front end at ' + (s.x - 1.7));
});

test('the hatch is the rear (east), on the shoulder side, inside the park-side edge of the road', async () => {
  const P = await load(), s = P.pickSpot(west);
  assert.ok(s.hatch[0] > s.x + 1.4 && s.hatch[0] < s.x + 1.7, 'rear, x ' + s.hatch[0]);
  assert.ok(Math.abs(s.hatch[1] - (s.z - SH)) < 1e-9, 'on the truck axis');
  assert.ok(s.hatch[1] > PARK[3], 'south of the park edge');
});

test('the queue stands on the sidewalk, single file, behind the hatch', async () => {
  const P = await load(), s = P.pickSpot(west);
  assert.ok(s.queue.length >= 6);
  s.queue.forEach(([x, z], k) => {
    assert.ok(z > STZ - 3.8 - 1.4 && z < STZ - 3.8, 'on the sidewalk (1.4 m, off the tarmac) z ' + z);
    assert.ok(x > s.hatch[0] + .5, 'behind the truck, x ' + x);
    if (k) assert.ok(x - s.queue[k - 1][0] >= .6 - 1e-9, 'a body apart');
  });
});

test('an eastbound lane is no spot (the serving side would face the road)', async () => {
  const P = await load();
  assert.equal(P.pickSpot(east), null);
});

test('no spot when the straight is too short or off the park', async () => {
  const P = await load();
  assert.equal(P.pickSpot([[90, STZ - LO], [60, STZ - LO]]), null, 'too close to the mouth for the stop');
  assert.equal(P.pickSpot([[100, 40], [20, 40]]), null, 'not by the park');
});

// the way the app's road net gives it (taken from a live route): off roundabout E (70, 18.6) on its exit curve, then the
// street split at node E:o2 (x 61.5) only 4 m east of the stop; the straight lane east of the stop is about 7 m
const real = [[72.85, 43.1], [71, 27], [74.06, 18.7], [72.49, 15.34], [70.73, 14.57], [68.45, 13.93], [66.71, 14.0], [65.22, 14.97],
  [64.73, 15.45], [64.47, 15.6], [64.04, 15.75], [63.27, 15.82], [62.59, 15.8], [61.5, 15.75], [39.6, 15.75], [34, 15.75], [22, 17.65]];

test('a spot on the real road: off roundabout E, on a lane split into short pieces', async () => {
  const P = await load(), s = P.pickSpot(real);
  assert.ok(s, 'a spot');
  assert.ok(Math.abs(s.x - 57.4) < .01 && Math.abs(s.z - 15.75) < .05, 'at the mouth on the lane, ' + s.x + ', ' + s.z);
  assert.ok(real[s.i][0] >= s.x && real[s.i + 1][0] <= s.x, 'i is the segment it stands on');
});

test('no spot when a roundabout exit comes right up to the stop', async () => {
  const P = await load();
  assert.equal(P.pickSpot([[66, 14.9], [60, 15.75], [40, 15.75]]), null);
});

test('lunch timing and crowd', async () => {
  const P = await load(), seq = [0, .5, .999];
  for (const r of seq) {
    assert.ok(P.firstLunch(r) >= 40 && P.firstLunch(r) <= 90);
    assert.ok(P.nextLunch(r) >= 240 && P.nextLunch(r) <= 420);
    assert.ok(P.openFor(r) >= 70 && P.openFor(r) <= 100);
  }
  assert.ok(P.crowd(0) >= 3 && P.crowd(1) <= 8 && P.crowd(1) > P.crowd(0));
});
