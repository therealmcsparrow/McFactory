'use strict';
// Headless factory sim for tests and load measurements. Loads the built scene (dist/factory/index.js) in plain node with a stub DOM
// and stub render context, then steps it through window.__fac (no rendering). Needs a prior `npm run build` (npm test does it).
//   const sim = await createSim({ robots: 50 });  sim.fac.dockLoad(k, n);  sim.fac.step(sec);
//   runLoad(sim, { minutes, docks, ... }) -> metrics { delivered, perMin, maxWait, meanWait, stuck, overlaps, jams, ... }
const path = require('path');
const nodeModule = require('node:module');
const { pathToFileURL } = require('node:url');

const noop = () => { };
const canvas2d = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : (k === 'createLinearGradient' || k === 'createRadialGradient' ? () => ({ addColorStop: noop }) : k === 'measureText' ? () => ({ width: 40 }) : noop)), set: (t, k, v) => { t[k] = v; return true; } });
function el() {
  const e = { style: { setProperty: noop }, dataset: {}, children: [], classList: { add: noop, remove: noop, toggle: noop, contains: () => false }, hidden: false,
    appendChild(c) { return c; }, remove: noop, addEventListener: noop, removeEventListener: noop, setAttribute: noop, getAttribute: () => null, querySelector: () => el(), querySelectorAll: () => [],
    getContext: () => canvas2d(), getBoundingClientRect: () => ({ left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 }), width: 0, height: 0, innerHTML: '', textContent: '' };
  return e;
}

let hooked = false;
async function register() {
  if (hooked) return; hooked = true;
  const hooks = pathToFileURL(path.join(__dirname, 'factory-loader.mjs')); // sync in-thread hooks where Node has them (module.register is deprecated), else the loader thread
  if (nodeModule.registerHooks) nodeModule.registerHooks(await import(hooks.href)); else nodeModule.register(hooks);
}
/** Import one built module (e.g. 'factory/shift.js') for its pure helpers; three resolves like in the sim. */
async function importDist(rel) { await register(); return import(pathToFileURL(path.join(__dirname, '..', 'dist', rel)).href); }

let loaded = null;
async function load() {
  if (loaded) return loaded;
  await register();
  const THREE = await import('three');
  const w = globalThis;
  w.window = w; w.document = { createElement: el, querySelector: () => null, getElementById: () => null, body: el(), fonts: null };
  w.innerWidth = 1280; w.innerHeight = 800;
  w.DashSim = { fmt: new Proxy({}, { get: () => () => '' }), MODELS: {}, state: { projects: [] }, byProject: () => [], totals: () => ({ tokens: 0 }), byRole: () => [], roleColor: () => '#c9a77a', effortColor: () => '#fff', effortInfo: () => ({ label: '' }), ensureModel: () => ({ color: '#fff' }) };
  w.CWFun = { v: { robots: 50, breakdowns: false }, get(k) { return this.v[k]; }, on: noop };
  w.sessionStorage = { getItem: () => null, setItem: noop, removeItem: noop };
  w.addEventListener = noop;
  class CSS2DObject extends THREE.Object3D { constructor(element) { super(); this.element = element; this.center = new THREE.Vector2(.5, .5); } }
  const camera = new THREE.OrthographicCamera(-10, 10, 10, -10, .1, 500);
  const ctx = { THREE, scene: new THREE.Scene(), camera, view: new THREE.PerspectiveCamera(), renderer: { info: { render: { calls: 0, triangles: 0 } } }, controls: { target: new THREE.Vector3(), autoRotate: false },
    CSS2DObject, reduced: false, composer: {}, bloom: {}, addPickable: noop, removePickable: noop, focus: noop, flyTo: noop, flying: () => false, hud: { tip: noop } };
  const mod = await import(pathToFileURL(path.join(__dirname, '..', 'dist', 'factory', 'index.js')).href);
  loaded = { mod, ctx };
  return loaded;
}

/** A fresh factory scene (one per process: the scene keeps module state on window). Returns the probe window.__fac. */
async function createSim({ robots = 50 } = {}) {
  const { mod, ctx } = await load();
  globalThis.CWFun.v.robots = robots;
  const api = mod.buildScene(ctx);
  return { fac: globalThis.__fac, api };
}

/**
 * Keep the docks busy for `minutes` of simulated time and measure the fleet.
 * opts: minutes, docks (how many of the 12 grid cells carry a dock), keep (crates kept waiting per dock), dt, sample (s between samples)
 * A robot "waits" while it is on a job (st 'go', not parked) and standing still (v < .05).
 */
function runLoad(sim, { minutes = 5, docks = 12, keep = 8, dt = 1 / 30, sample = .25, warm = 30 } = {}) {
  const fac = sim.fac, total = minutes * 60, ids = new Map(), cell = new Map(), stand = 2; // stand: jam map cell size (m)
  const top = () => { for (let k = 0; k < docks; k++) { const q = fac.docks().find(d => d.k === k); const have = q ? q.q : 0; if (have < keep) fac.dockLoad(k, keep - have); } };
  for (let k = 0; k < docks; k++) fac.dockLoad(k, keep);
  let t = 0, nextS = 0, over = 0, overPairs = 0, minGap = 9, maxAlive = 0, aliveSum = 0, nS = 0, d0 = 0, delivered0 = 0, tw0 = 0;
  const topEvery = 1; let nextTop = 0;
  while (t < total + warm) {
    fac.step(Math.min(sample, dt * 8), dt); t += Math.min(sample, dt * 8); // advance a few frames, then sample
    if (t >= nextTop) { top(); nextTop = t + topEvery; }
    if (t < warm) { if (!delivered0 && t + sample >= warm) { delivered0 = fac.stats().delivered; } continue; }
    if (!d0) { d0 = 1; delivered0 = fac.stats().delivered; }
    const rs = fac.robots().filter(r => !(r.dying && r.dying > .3) && r.born >= .3);
    maxAlive = Math.max(maxAlive, rs.length); aliveSum += rs.length; nS++;
    const dtS = Math.min(sample, dt * 8);
    for (const r of rs) {
      let m = ids.get(r.id); if (!m) ids.set(r.id, m = { id: r.id, wait: 0, run: 0, cur: 0, max: 0, maxAt: null, first: t, stuckAt: null, stuck: false });
      const waiting = r.st === 'go' && r.v < .05;
      if (waiting) { m.wait += dtS; m.cur += dtS; const key = Math.round(r.x / stand) * stand + ',' + Math.round(r.z / stand) * stand; cell.set(key, (cell.get(key) || 0) + dtS);
        if (m.cur > m.max) { m.max = m.cur; m.maxAt = [+r.x.toFixed(1), +r.z.toFixed(1)]; }
        if (m.cur > 20 && !m.stuck) { m.stuck = true; m.stuckAt = [+r.x.toFixed(1), +r.z.toFixed(1), r.why, r.task]; } }
      else { m.cur = 0; m.run += dtS; }
    }
    for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) { const d = Math.hypot(rs[i].x - rs[j].x, rs[i].z - rs[j].z); if (d < minGap) minGap = d; if (d < .7) { over++; } }
  }
  const all = [...ids.values()], delivered = fac.stats().delivered - delivered0;
  const jams = [...cell.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, s]) => ({ at: k, robotSeconds: Math.round(s) }));
  const waits = all.map(m => m.wait), life = all.map(m => m.wait + m.run);
  return { minutes, robots: all.length, maxAlive, meanAlive: +(aliveSum / Math.max(1, nS)).toFixed(1), delivered, perMin: +(delivered / minutes).toFixed(1),
    maxWait: +Math.max(0, ...all.map(m => m.max)).toFixed(1), meanWaitFrac: +(waits.reduce((a, b) => a + b, 0) / Math.max(1, life.reduce((a, b) => a + b, 0))).toFixed(3),
    meanWait: +(waits.reduce((a, b) => a + b, 0) / Math.max(1, all.length)).toFixed(1), stuck: all.filter(m => m.stuck).length, stuckList: all.filter(m => m.stuck).slice(0, 10).map(m => ({ id: m.id, at: m.stuckAt })),
    overlapSamples: over, minGap: +minGap.toFixed(2), jams };
}

module.exports = { createSim, runLoad, importDist };
