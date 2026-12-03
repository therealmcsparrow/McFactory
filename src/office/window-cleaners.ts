// Window cleaners: now and then a gondola (a platform on two cables, with a worker, a bucket and a squeegee) slides out over
// the roof edge of one office, comes down its front face stopping at each of the three window rows to wipe it, then goes
// back up and away. One office at a time, a closed one (an open building's shell is faded away). The first round comes
// 60..150 s after the view opens, then one every 3..6 minutes (cleaner-plan.ts, the pure part: where it hangs, the motion).
// Scenery only: it shows no data. Setting 'windowCleaners' (window.CWFun) off: the gondola goes at once and none comes.
// Reduced motion: none (it stays still on the roof, which is to say it never appears). Idle, it does nothing per frame
// but count down; while a round runs it moves one small group.
import * as THREE from 'three';
import { reduced } from '../common/dom.js';
import type { OfficeState } from './state.js';
import { GONDOLA, DURATION, at, firstRound, nextRound, BH } from './cleaner-plan.js';

export interface WindowCleaners {
  frame: (dt: number) => void;
  /** Start a round now on a closed office; false when one is on, the setting is off, reduced motion, or no office is closed. */
  start: () => boolean;
  stats: () => { on: boolean; running: boolean; office: string | null; t: number; next: number; rounds: number };
  dispose: () => void;
}

const fun = (k: string) => { try { return window.CWFun ? window.CWFun.get(k) !== false : true; } catch (e) { return true; } };

export function makeWindowCleaners(OS: OfficeState): WindowCleaners {
  const { bx, cy, merge, mesh } = OS;
  const geo = merge([
    bx(GONDOLA.w, .12, GONDOLA.d, 0, 0, 0, '#c9a227'),                                  // floor
    bx(GONDOLA.w, .55, .06, 0, .33, GONDOLA.d / 2, '#d8d8d8'), bx(.06, .55, GONDOLA.d, -GONDOLA.w / 2, .33, 0, '#d8d8d8'), bx(.06, .55, GONDOLA.d, GONDOLA.w / 2, .33, 0, '#d8d8d8'),
    bx(GONDOLA.w, .55, .06, 0, .33, -GONDOLA.d / 2, '#d8d8d8'),
    cy(.015, 2.6, -GONDOLA.w / 2 + .1, 1.4, 0, '#222', 6), cy(.015, 2.6, GONDOLA.w / 2 - .1, 1.4, 0, '#222', 6), // the cables
    bx(.32, .5, .22, -.4, .43, 0, '#e07a1f'), bx(.2, .2, .2, -.4, .88, 0, '#e0b48a'), bx(.24, .06, .24, -.4, 1.02, 0, '#f2c200'), // worker, head, helmet
    bx(.1, .1, .6, -.4, .75, .36, '#e07a1f'), bx(.3, .06, .06, -.4, .75, .68, '#3a8fd0'),                           // arm and squeegee
    bx(.3, .25, .3, .8, .2, 0, '#3a8fd0'),                                                 // bucket
  ]);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .7, metalness: .1 });
  const g = new THREE.Group(); g.visible = false; g.add(mesh(geo, mat));
  const arm = g.children[0];
  let host: any = null, id: string | null = null, t = 0, running = false, wait = firstRound(Math.random()), rounds = 0;

  const detach = () => { if (host && host.g) host.g.remove(g); host = null; id = null; running = false; g.visible = false; };
  const pick = () => { const L = [...OS.bldgs.values()].filter((F: any) => F.g && F.open < .5); return L.length ? L[Math.floor(Math.random() * L.length)] : null; };
  const go = () => {
    const F = pick(); if (!F) return false;
    host = F; id = F.id; t = 0; running = true; rounds++; F.g.add(g); g.position.set(GONDOLA.x, BH + .45, GONDOLA.z); g.scale.setScalar(.001); g.visible = true; return true;
  };
  const stop = () => { detach(); wait = nextRound(Math.random()); };

  return {
    frame(dt) {
      if (!fun('windowCleaners') || reduced) { if (running) detach(); return; }
      if (!running) { wait -= dt; if (wait <= 0) { if (!go()) wait = 20; } return; }
      if (OS.bldgs.get(id!) !== host || host.open >= .5) { stop(); return; }
      t += dt; if (t >= DURATION) { stop(); return; }
      const s = at(t); g.position.y = s.y; g.scale.setScalar(Math.max(.001, s.k));
      arm.rotation.y = s.stop ? Math.sin(s.swing) * .05 : 0;
    },
    start() { if (running || !fun('windowCleaners') || reduced) return false; return go(); },
    stats: () => ({ on: fun('windowCleaners') && !reduced, running, office: id, t, next: Math.max(0, wait), rounds }),
    dispose() { detach(); geo.dispose(); mat.dispose(); },
  };
}
