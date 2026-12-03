// Night-sky scenery: now and then a shooting star streaks across the view, and a campfire burns on open ground outside the
// cantina with a few folk sitting round it. The fire's spot (campfire-spot.ts) is clear of the streets, pavements,
// buildings and stories, and the townsfolk and guards walk round the circle it and its folk take up. Scenery: it shows no
// data. Off with the "Night sky" setting; with reduced motion the flames stand still and no stars fall.
import * as THREE from 'three';
import type { SceneCtx } from '../common/types.js';
import { G, mat, part } from './models.js';
import { heightAt } from './terrain.js';
import { CAMP } from './scenery-plan.js';
import { campfire } from './campfire-spot.js';

const CLOTHES = ['#8a6d4c', '#b8481f', '#5b6f7a', '#6d8a3a', '#7a4a5e'], SKIN = ['#e0b48f', '#c99b76', '#9c6b4a', '#f0cfb0'];
const pick = <T,>(a: T[], i: number) => a[i % a.length];

/** One folk sitting on a log, facing +z: a torso, head and arms held out to the fire. */
function sitter(i: number) {
  const g = new THREE.Group(), cloth = mat(pick(CLOTHES, i + 1), { roughness: .95 });
  const log = part(G.cyl8, mat('#5a4630', { roughness: 1 }), .17, .9, .17, 0, .17, 0); log.rotation.z = Math.PI / 2; g.add(log); // the log, across
  g.add(part(G.box, cloth, .34, .46, .22, 0, .66, 0));
  g.add(part(G.box, mat('#3a3028'), .3, .16, .46, 0, .38, .18)); // the knees
  g.add(part(G.sph, mat(pick(SKIN, i)), .12, .13, .12, 0, 1.05, .02));
  for (const s of [-1, 1]) { const a = part(G.box, cloth, .08, .08, .4, s * .22, .7, .2); a.rotation.x = -.3; g.add(a); }
  return g;
}

export function makeNightSky(ctx: SceneCtx, on: () => boolean) {
  const { scene, camera, reduced } = ctx;
  const spot = campfire(), root = new THREE.Group(); root.visible = false; scene.add(root);
  // the fire: a ring of stones, crossed logs, three flames and a light (always in the scene, so switching it on never recompiles shaders)
  const flameM = new THREE.MeshBasicMaterial({ color: '#ffb347' }), coreM = new THREE.MeshBasicMaterial({ color: '#fff0b0' });
  const flames = [[0, 0, .4, 1.1], [.18, .1, .3, .8], [-.16, -.1, .28, .7]].map(([x, z, r, h]) => { const f = part(G.cone, flameM, r, h, r, x, h / 2 + .15, z, false); root.add(f); return { f, h, ph: Math.random() * 6 }; });
  const core = part(G.cone, coreM, .18, .55, .18, 0, .45, 0, false); root.add(core);
  for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; root.add(part(G.sph, mat('#7d6b5a', { roughness: 1 }), .17, .12, .17, Math.cos(a) * .62, .08, Math.sin(a) * .62)); }
  for (const a of [.3, 1.9]) { const l = part(G.cyl8, mat('#4a3a2c', { roughness: 1 }), .08, .9, .08, 0, .2, 0); l.rotation.set(0, a, Math.PI / 2 - .25); root.add(l); }
  const light = new THREE.PointLight('#ff9a4a', 0, 11, 1.7); root.add(light); light.position.set(0, 1.2, 0);
  for (let i = 0; i < 4; i++) { // the folk round it, facing the flames
    const a = i / 5 * Math.PI * 2 + .3, s = sitter(i); s.position.set(Math.cos(a) * CAMP.seat, 0, Math.sin(a) * CAMP.seat); s.rotation.y = Math.atan2(-Math.cos(a), -Math.sin(a)); root.add(s);
  }
  if (spot) root.position.set(spot[0], heightAt(spot[0], spot[1]), spot[1]);
  // sparks: a few embers rising off the fire
  const N = 14, sp = new Float32Array(N * 3), sd = Array.from({ length: N }, () => Math.random() * 3);
  const sparkGeo = new THREE.BufferGeometry(); sparkGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  const sparks = new THREE.Points(sparkGeo, new THREE.PointsMaterial({ color: '#ffc46a', size: .22, transparent: true, opacity: .9, depthWrite: false, blending: THREE.AdditiveBlending })); sparks.frustumCulled = false; root.add(sparks);

  // shooting stars: a thin bright streak over the view, along a screen direction, for under a second
  const ortho = camera as THREE.OrthographicCamera;
  const streak = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: '#cfeeff', transparent: true, opacity: 0, depthWrite: false, depthTest: false, fog: false }));
  streak.visible = false; streak.renderOrder = 10; streak.frustumCulled = false; scene.add(streak);
  let star = -1, sx = 0, sy = 0, sang = 0, wait = 15 + Math.random() * 20, shown = 0;
  const v = new THREE.Vector3(), up = new THREE.Vector3(), right = new THREE.Vector3(), q = new THREE.Quaternion(), qz = new THREE.Quaternion();
  const inView = (x: number, z: number) => { v.set(x, 1, z).project(camera); return Math.abs(v.x) < 1.2 && Math.abs(v.y) < 1.2; };
  const SPAN = 1.1, DUR = .9; // how much of the view's height it crosses; how long
  /** Down and to one side (never straight down, which reads as a beam), starting on the other side of the view. */
  function launch() {
    const left = Math.random() < .5, a = Math.PI * (1.12 + Math.random() * .22);
    star = 0; sang = left ? a : 3 * Math.PI - a; sx = (.1 + Math.random() * .5) * (left ? 1 : -1); sy = .3 + Math.random() * .5;
  }
  function frame(dt: number, t: number) {
    const ok = on();
    root.visible = ok && !!spot && inView(root.position.x, root.position.z);
    if (root.visible) {
      const flick = reduced ? 0 : 1;
      for (const F of flames) F.f.scale.set(1 + Math.sin(t * 11 + F.ph) * .12 * flick, 1 + Math.sin(t * 7 + F.ph * 2) * .2 * flick, 1 + Math.cos(t * 9 + F.ph) * .12 * flick);
      light.intensity = 5 + (reduced ? 0 : Math.sin(t * 13) * .8 + Math.sin(t * 5.3) * .6);
      if (!reduced) {
        for (let i = 0; i < N; i++) { sd[i] += dt * (.5 + (i % 3) * .2); if (sd[i] > 3) sd[i] = 0; const k = sd[i]; sp[i * 3] = Math.sin(i * 2.3 + k * 2) * .35 * k; sp[i * 3 + 1] = .5 + k * .9; sp[i * 3 + 2] = Math.cos(i * 1.7 + k * 2) * .35 * k; }
        sparkGeo.attributes.position.needsUpdate = true;
      }
      sparks.visible = !reduced;
    } else light.intensity = 0;
    if (reduced || !ok) { streak.visible = false; star = -1; return; }
    if (star < 0) { wait -= dt; if (wait <= 0) { launch(); wait = 12 + Math.random() * 25; } else return; }
    star += dt; const k = star / DUR; if (k >= 1) { star = -1; streak.visible = false; return; }
    // placed on a plane in front of the camera, so it always lies over the picture however the view is turned
    const h = (ortho.top - ortho.bottom) / ortho.zoom, w = (ortho.right - ortho.left) / ortho.zoom, L = h * .16;
    camera.matrixWorld.extractBasis(right, up, v); // (v is the view's back axis here)
    const dx = Math.cos(sang), dy = Math.sin(sang), m = k * SPAN * h * .5;
    const px = sx * w / 2 + dx * m, py = sy * h / 2 + dy * m;
    streak.position.copy(camera.position).addScaledVector(right, px).addScaledVector(up, py).addScaledVector(v, -50);
    q.copy(camera.quaternion); qz.setFromAxisAngle(new THREE.Vector3(0, 0, 1), sang); streak.quaternion.copy(q).multiply(qz);
    streak.scale.set(L * (.4 + k), h * .009, 1); (streak.material as THREE.MeshBasicMaterial).opacity = Math.sin(k * Math.PI) * .95; streak.visible = true; shown++;
  }
  /** A shooting star now (probes). */
  const force = () => { if (reduced || !on() || star >= 0) return false; launch(); return true; };
  const stats = () => ({ campfire: !!spot, star: star >= 0, stars: shown });
  return { frame, stats, force, spot };
}
