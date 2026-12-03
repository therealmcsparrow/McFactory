// Ministories: small looping scenes in front of the town's homes, shops and cantinas (families at a table, a shopkeeper
// serving a customer, a bartender polishing mugs while patrons drink, a quarrel, someone sweeping a doorstep). plan.ts
// decides what plays where; this draws the figures (the same kind of simple folk as the townsfolk, from shared geometry and
// materials) and animates them. A story is built the first time it is near the view and only the nearest few that are
// close enough to see are animated; the rest are hidden. Scenery: no data. Off with the "Ministories" setting.
import * as THREE from 'three';
import type { SceneCtx } from '../common/types.js';
import { G, mat, part } from './models.js';
import { BUILDINGS, TOWN_FIXED, TOWN_STREETS, SETTLE_R, inside } from './terrain.js';
import { planStories, storyObs, type Actor, type Placed, type Prop } from './plan.js';

/** The town's stories (the same on every load), and the room their figures and tables take: townsfolk and guards walk round it. */
let PLAN: Placed[] | null = null;
export const townStories = (): Placed[] => PLAN ??= planStories(BUILDINGS, { inside, fixed: TOWN_FIXED, streets: TOWN_STREETS.radial.map(s => s.a), streetHw: TOWN_STREETS.radial[0].hw, maxR: SETTLE_R - 1 });
export const townStoryObs = () => storyObs(townStories(), BUILDINGS);

const CLOTHES = ['#8a6d4c', '#b8481f', '#d6c29d', '#5b6f7a', '#6d8a3a', '#7a4a5e', '#c9a46a', '#46525e'];
const SKIN = ['#e0b48f', '#c99b76', '#9c6b4a', '#6e4a33', '#f0cfb0'];
const HAIR = ['#2a201a', '#5a3a22', '#c9a46a', '#1a1a1a'];
const MAX_ACTIVE = 14, FLOOR = .13;

interface Fig { g: THREE.Group; body: THREE.Group; head: THREE.Group; armL: THREE.Group; armR: THREE.Group; legs: THREE.Group; a: Actor }

/** A seated or standing figure with pivoting arms and head, facing +z, feet at y 0. */
function figure(a: Actor, seed: number): Fig {
  const g = new THREE.Group(), body = new THREE.Group(), head = new THREE.Group(), legs = new THREE.Group(); g.add(body, legs);
  const cloth = mat(CLOTHES[seed % 8], { roughness: .95 }), cloth2 = mat(CLOTHES[(seed * 3 + 2) % 8], { roughness: .95 });
  const robed = a.look === 1, alien = a.look === 2, hip = robed ? .3 : .62, sh = robed ? 1.02 : 1.12;
  const skin = alien ? mat('#a9b2bb', { roughness: .6 }) : mat(SKIN[(seed >> 1) % 5]);
  for (const x of [-1, 1]) { const l = new THREE.Group(); l.position.set(x * (robed ? .08 : .09), 0, 0); l.add(part(G.box, robed ? mat('#4a3c30') : cloth2, .12, hip, .14, 0, -hip / 2, 0)); legs.add(l); }
  legs.position.y = hip;
  if (robed) { body.add(part(G.cone, cloth, .32, 1.1, .32, 0, .68, 0)); }
  else body.add(part(G.box, cloth, .36, .5, .22, 0, .88, 0));
  const arm = (x: number) => { const p = new THREE.Group(); p.position.set(x, sh, 0); p.add(part(G.box, robed ? cloth : cloth, .09, .42, .1, 0, -.19, 0)); p.add(part(G.sph, skin, .05, .05, .05, 0, -.42, 0, false)); body.add(p); return p; };
  const armL = arm(-.23), armR = arm(.23);
  head.position.set(0, sh + .1, 0); body.add(head);
  if (alien) {
    head.add(part(G.sph, skin, .17, .25, .18, 0, .2, 0));
    for (const s of [-1, 1]) head.add(part(G.sph, mat('#101418', { roughness: .2 }), .06, .035, .03, s * .075, .2, .16, false));
  } else {
    head.add(part(G.sph, skin, .12, .13, .12, 0, .1, .01));
    head.add(part(G.sph, robed ? cloth2 : mat(HAIR[seed % 4]), robed ? .15 : .125, robed ? .15 : .085, robed ? .15 : .125, 0, robed ? .12 : .16, -.03, false));
  }
  if (a.hold === 'mug') armR.add(part(G.cyl8, mat('#c8b27a', { metalness: .3 }), .05, .1, .05, 0, -.42, .06, false));
  else if (a.hold === 'coin') armR.add(part(G.sph, mat('#e8c34a', { metalness: .6, roughness: .3 }), .035, .035, .02, 0, -.44, .05, false));
  else if (a.hold === 'broom') {
    const b = new THREE.Group(); b.position.set(0, -.42, .04); b.rotation.x = .55; armR.add(b);
    b.add(part(G.cyl8, mat('#6e5b45'), .016, 1.2, .016, 0, .1, 0, false)); b.add(part(G.box, mat('#c9a46a'), .16, .22, .05, 0, -.58, 0, false));
  }
  if (a.sit) { const drop = robed ? .2 : .3; body.position.y = -drop; legs.position.y = hip - drop; legs.rotation.x = -1.45; }
  g.position.set(a.x, FLOOR + (a.y || 0), a.z); g.rotation.y = a.face;
  return { g, body, head, armL, armR, legs, a };
}

const bump = (x: number) => { const s = Math.sin(x); return s > 0 ? s * s : 0; };
/** Pose a figure at time t (every pose sets everything it uses, so nothing carries over from the last frame). */
export function pose(F: Fig, t: number) {
  const a = F.a, p = t + a.ph, { armL, armR, body, head } = F;
  body.rotation.set(0, 0, 0); head.rotation.set(0, 0, 0); armL.rotation.set(.05, 0, -.03); armR.rotation.set(.05, 0, .03);
  switch (a.anim) {
    case 'idle': armL.rotation.x = .05 + .04 * Math.sin(p * 1.3); body.rotation.z = .015 * Math.sin(p * 1.1); head.rotation.y = .15 * Math.sin(p * .5); break;
    case 'eat': { const k = bump(p * 2.2); armL.rotation.x = -.7; armR.rotation.x = -.5 - 1.3 * k; head.rotation.x = .1 + .12 * k; break; }
    case 'drink': { const k = bump(p * 1.1); armL.rotation.x = -.3; armR.rotation.x = -.4 - 1.8 * k; head.rotation.x = -.25 * k; break; }
    case 'polish': armL.rotation.x = -1.1; armR.rotation.x = -1 + .3 * Math.sin(p * 6); armR.rotation.z = .2 * Math.sin(p * 6); head.rotation.x = .2; break;
    case 'sweep': armL.rotation.x = -.8; armR.rotation.x = -.9 + .35 * Math.sin(p * 3.4); body.rotation.y = .25 * Math.sin(p * 3.4); body.rotation.x = .15; break;
    case 'gesture': armR.rotation.x = -1 + .6 * Math.sin(p * 4.1); armR.rotation.z = .2; armL.rotation.x = -.6 + .5 * Math.sin(p * 3.3 + 1); head.rotation.y = .25 * Math.sin(p * 2.1); body.rotation.x = .05; break;
    case 'argue': armL.rotation.x = -2 + .5 * Math.sin(p * 9); armL.rotation.z = -.3; armR.rotation.x = -2.2 + .5 * Math.sin(p * 8.3 + 1); armR.rotation.z = .3; body.rotation.x = .12 + .1 * Math.sin(p * 5); head.rotation.y = .35 * Math.sin(p * 7); break;
    case 'shake': head.rotation.y = .6 * Math.sin(p * 5.5); armL.rotation.x = armR.rotation.x = -.3; armL.rotation.z = -.7; armR.rotation.z = .7; break;
    case 'hand': armR.rotation.x = -.3 - 1.2 * (Math.sin(p * 1.4) + 1) / 2; head.rotation.x = .1; break;
    case 'browse': body.rotation.x = .2 + .08 * Math.sin(p * .9); head.rotation.y = .5 * Math.sin(p * .7); armR.rotation.x = -.8 + .2 * Math.sin(p * 1.6); break;
    case 'sway': body.rotation.z = .14 * Math.sin(p * 1.5); body.rotation.x = .05 * Math.sin(p * .9 + 1); head.rotation.x = .15; armR.rotation.x = -1 + .15 * Math.sin(p * 1.5); break;
    case 'toast': { const k = bump(t * 1.9); armR.rotation.x = -.6 - 1.2 * k; armL.rotation.x = -.8; head.rotation.x = .08; break; }
    case 'push': { const k = bump(p * 1.2); body.rotation.x = .1 + .25 * k; armL.rotation.x = armR.rotation.x = -1 - .8 * k; head.rotation.y = .2 * Math.sin(p * 6); break; }
  }
}

function propMesh(p: Prop): THREE.Object3D {
  const g = new THREE.Group(), wood = mat('#8a6d4c'), top = mat('#a98558');
  if (p.k === 'table') {
    g.add(part(G.box, top, .7, .06, .7, 0, .43, 0)); g.add(part(G.cyl8, wood, .05, .4, .05, 0, .2, 0, false));
    for (const [x, z] of [[-.15, .05], [.18, -.12], [.05, .2]]) g.add(part(G.cyl8, mat('#c8b27a', { metalness: .3 }), .04, .08, .04, x, .5, z, false));
  } else {
    const w = p.w || 1.4;
    g.add(part(G.box, wood, w, 1, .5, 0, .5, 0)); g.add(part(G.box, top, w + .08, .06, .58, 0, 1.02, 0));
    for (let i = 0; i < 3; i++) g.add(part(G.cyl8, mat('#d8e4e0', { metalness: .3, roughness: .3 }), .04, .1, .04, (i - 1) * w * .3, 1.1, 0, false));
  }
  g.position.set(p.x, FLOOR, p.z); g.rotation.y = p.face; return g;
}

export function makeStories(ctx: SceneCtx, enabled: () => boolean) {
  const { scene, camera, controls, reduced } = ctx;
  const plan = townStories();
  interface Live { P: Placed; cx: number; cz: number; g: THREE.Group | null; figs: Fig[]; d2: number }
  const lives: Live[] = plan.map(P => { const b = BUILDINGS[P.bi]; return { P, cx: b.x, cz: b.z, g: null, figs: [], d2: 0 }; });
  let shown = 0;
  function build(L: Live) {
    const b = BUILDINGS[L.P.bi], g = new THREE.Group(); g.position.set(b.x, 0, b.z); g.rotation.y = b.a;
    for (const p of L.P.spec.props) g.add(propMesh(p));
    L.P.spec.actors.forEach((a, i) => { const F = figure(a, L.P.bi * 7 + i * 3 + 1); g.add(F.g); L.figs.push(F); });
    scene.add(g); L.g = g;
  }
  /** Animate the stories within sight of the view target: the nearest MAX_ACTIVE that are close enough to read. */
  function frame(_dt: number, t: number) {
    const on = enabled(), tg = controls.target, z = camera.zoom;
    const reach = z < .5 ? 0 : 26 / z + 6, r2 = reach * reach; // too far out to see a story
    let n = 0;
    if (on && reach > 0) {
      for (const L of lives) { const dx = L.cx - tg.x, dz = L.cz - tg.z; L.d2 = dx * dx + dz * dz; }
      const near = lives.filter(L => L.d2 < r2).sort((a, b) => a.d2 - b.d2).slice(0, MAX_ACTIVE), set = new Set(near);
      for (const L of lives) if (L.g && !set.has(L) && L.g.visible) L.g.visible = false;
      for (const L of near) { if (!L.g) build(L); L.g!.visible = true; for (const F of L.figs) pose(F, reduced ? 0 : t); n++; }
    } else for (const L of lives) if (L.g && L.g.visible) L.g.visible = false;
    shown = n;
  }
  const stats = () => ({ stories: plan.length, storiesShown: shown, storyKinds: [...new Set(plan.map(p => p.spec.id))].sort() });
  return { frame, stats, plan };
}
