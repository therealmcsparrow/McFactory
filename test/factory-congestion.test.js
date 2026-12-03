'use strict';
// Regression: a full fleet (the "robots" setting at 50) on busy docks must neither deadlock nor queue without bound.
// Before the fix the roundabouts locked up within a minute (robots held each other at the entries; the whole fleet stood still, ~60 deliveries/min,
// waits of 230 s and more). Headless: test/factory-sim.js steps the built scene without rendering.
const test = require('node:test');
const assert = require('node:assert');
const { createSim, runLoad } = require('./factory-sim');

test('50 robots on busy docks: no deadlock, bounded waits, steady throughput', async () => {
  const sim = await createSim({ robots: 50 });
  const m = runLoad(sim, { minutes: 6, docks: 12 });
  const note = JSON.stringify({ perMin: m.perMin, maxWait: m.maxWait, stuck: m.stuck, minGap: m.minGap, jams: m.jams.slice(0, 3) });
  assert.ok(m.maxAlive >= 40, 'the fleet came up: ' + note);
  assert.ok(m.maxWait < 60, 'no robot stood still for a minute: ' + note);
  assert.ok(m.perMin > 100, 'deliveries per minute under load: ' + note);
  assert.ok(m.overlapSamples < 50, 'robots do not drive through each other: ' + note);
});
