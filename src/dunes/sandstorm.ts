// Now and then a sandstorm: a wall of dust rolls across the planet, wide as the view. The sky turns orange as it comes, the
// townsfolk hurry to the nearest door and go in, and when the wall has passed the light clears and they come out again.
// Scenery: it shows no data. Off with the "Sandstorms" setting, and with reduced motion; the Sandstorm button starts one now.
// The clock (how orange, where the wall is, when folk are indoors) is scenery-plan.ts; this draws it and tints the light.
import * as THREE from 'three';
import type { SceneCtx } from '../common/types.js';
import { STORM, stormK, stormFront, shelterAt } from './scenery-plan.js';

interface Folk { shelter(on: boolean): void }
const DUST = '#d9964f', SKY = '#e08a3c', PUFFS = 220, HALF = 300; // the wall's colour; the storm sky; puffs in the wall; half its width

export function makeSandstorm(ctx: SceneCtx, folk: Folk, on: () => boolean) {
  const { scene, reduced } = ctx;
  // the wall: one instanced mesh of soft dust puffs, laid out once in wall-local coordinates (u behind the front, w across)
  const geo = new THREE.IcosahedronGeometry(1, 1), mt = new THREE.MeshBasicMaterial({ color: DUST, transparent: true, opacity: .5, depthWrite: false, fog: false });
  const wall = new THREE.InstancedMesh(geo, mt, PUFFS); wall.visible = false; wall.frustumCulled = false; scene.add(wall);
  const lay = Array.from({ length: PUFFS }, (_, i) => ({ u: -Math.random() * STORM.depth, w: (i / PUFFS * 2 - 1) * HALF + (Math.random() - .5) * 3, r: 6 + Math.random() * 9, h: 2 + Math.random() * 12, ph: Math.random() * 6 }));
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), ps = new THREE.Vector3();
  // the light, tinted toward orange while the storm is on (found on the first frame; the base values are kept)
  let lights: { l: THREE.Light; c: THREE.Color; i: number }[] | null = null; const orange = new THREE.Color(SKY);
  let bg: THREE.Color | null = null, bg0 = new THREE.Color(), fog: THREE.Color | null = null, fog0 = new THREE.Color();
  function lightsUp() {
    lights = [];
    scene.traverse(o => { if (o instanceof THREE.HemisphereLight || o instanceof THREE.DirectionalLight) lights!.push({ l: o, c: o.color.clone(), i: o.intensity }); });
    if (scene.background instanceof THREE.Color) { bg = scene.background; bg0 = bg.clone(); }
    if (scene.fog) { fog = scene.fog.color; fog0 = fog.clone(); }
  }
  function tint(k: number) {
    if (!lights) lightsUp();
    for (const L of lights!) { L.l.color.copy(L.c).lerp(orange, k * .6); L.l.intensity = L.i * (1 - .3 * k); }
    if (bg) bg.copy(bg0).lerp(orange, k * .8); if (fog) fog.copy(fog0).lerp(orange, k * .8);
  }

  let t = -1, wait = 150 + Math.random() * 150, was = false; // seconds into the storm (-1: none); until the next
  const d = new THREE.Vector3(1, 0, 0), side = new THREE.Vector3(0, 0, 1);
  function start(force: boolean) {
    const a = Math.random() * Math.PI * 2; d.set(Math.cos(a), 0, Math.sin(a)); side.set(-d.z, 0, d.x); t = 0;
    if (force) ctx.flyTo(new THREE.Vector3(0, 0, 0), { zoom: .7 });
  }
  function frame(dt: number) {
    if (t < 0) { if (reduced) return; wait -= dt; if (wait <= 0) { if (on()) start(false); else wait = 30; } return; }
    t += dt;
    // over, or switched off mid-storm (it clears at once: sky back, wall gone, the townsfolk out again)
    if (t >= STORM.total || !on()) { t = -1; wait = 240 + Math.random() * 240; tint(0); wall.visible = false; if (was) { folk.shelter(false); was = false; } return; }
    const k = stormK(t); tint(k);
    const s = shelterAt(t); if (s !== was) { folk.shelter(s); was = s; }
    const front = stormFront(t);
    wall.visible = front - STORM.depth < HALF && front > -HALF * 1.2; // (the wall is off the planet's edge before and after)
    if (!wall.visible) return;
    for (let i = 0; i < PUFFS; i++) {
      const p = lay[i], u = front + p.u, w = p.w, bob = Math.sin(t * 1.3 + p.ph);
      ps.set(d.x * u + side.x * w + bob * 1.5, p.h + bob * .8, d.z * u + side.z * w + bob * 1.5);
      sc.set(p.r * 1.3, p.r * .85, p.r * 1.3); m4.compose(ps, q, sc); wall.setMatrixAt(i, m4);
    }
    wall.instanceMatrix.needsUpdate = true;
  }
  /** Start one now (the Sandstorm button), unless one is on. */
  const force = () => { if (t >= 0) return false; start(true); return true; };
  /** 'idle', or how far along: the sky 'turning', the storm 'raging' or the dust 'clearing' (the button's steps) */
  const phase = () => t < 0 ? 'idle' : t < STORM.rise ? 'turning' : t < STORM.rise + STORM.rage ? 'raging' : 'clearing';
  const stats = () => ({ storm: t >= 0, stormK: +stormK(t).toFixed(2) });
  return { frame, stats, force, phase };
}
