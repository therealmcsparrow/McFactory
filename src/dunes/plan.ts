// The Dunes town's ministories and guard beats, as pure data (no imports, so test/ can load the built module on its own;
// the terrain's buildings, spots and router are passed in). Ministories are small looping scenes that play in front of
// a building, in the building's own frame: x to its right, z out of its front (toward the town centre), face = yaw (0
// faces out, PI faces the building, +PI/2 faces +x). stories.ts draws and animates them; guards.ts walks the beats.

export type Look = 0 | 1 | 2; // human, robed, bulb-headed alien
export type Anim = 'idle' | 'eat' | 'drink' | 'polish' | 'sweep' | 'gesture' | 'argue' | 'shake' | 'hand' | 'browse' | 'sway' | 'toast' | 'push';
export interface Actor { x: number; z: number; face: number; look: Look; anim: Anim; sit?: boolean; hold?: 'mug' | 'broom' | 'coin'; ph: number; y?: number }
export interface Prop { k: 'table' | 'bar'; x: number; z: number; face: number; w?: number }
export interface StorySpec { id: string; kind: 'home' | 'shop' | 'bar'; actors: Actor[]; props: Prop[] }
export interface BldLike { x: number; z: number; k: string; w: number; d: number; a: number; v: number }

const PI = Math.PI;
const A = (x: number, z: number, face: number, anim: Anim, look: Look, o: Partial<Actor> = {}): Actor => ({ x, z, face, look, anim, ph: x * 1.7 + z * 2.3, ...o });

/** The candidate stories for a building, in order of preference (rotated by its variant so neighbours differ). */
export function specsFor(b: BldLike): StorySpec[] {
  const fd = b.k === 'dome' ? b.w / 2 : b.d / 2, w = b.w, s = b.v % 2 ? 1 : -1, v = b.v;
  let out: StorySpec[] = [];
  if (b.k === 'house' || b.k === 'dome') {
    const tx = s * (b.k === 'dome' ? 1.35 : 1.15), tz = fd + .6;
    out = [
      { id: 'home-meal', kind: 'home', props: [{ k: 'table', x: tx, z: tz, face: 0 }], actors: [
        A(tx - .6, tz, PI / 2, 'eat', 0, { sit: true }), A(tx + .6, tz, -PI / 2, 'eat', 1, { sit: true, ph: 1.1 }), A(tx, tz + .6, PI, 'eat', 0, { sit: true, ph: 2.3 })] },
      { id: 'home-sweep', kind: 'home', props: [], actors: [A(-s * .8, fd + .5, 0, 'sweep', v % 3 === 0 ? 1 : 0, { hold: 'broom' })] },
      { id: 'home-quarrel', kind: 'home', props: [], actors: [A(s * 1.0, fd + .85, PI / 2 + .2, 'argue', 0), A(s * 1.7, fd + .85, -PI / 2, 'argue', v % 2 ? 2 : 1, { ph: 1.9 })] },
      { id: 'home-gossip', kind: 'home', props: [], actors: [A(s * 1.0, fd + .85, PI / 2, 'gesture', 1), A(s * 1.65, fd + .85, -PI / 2 + .2, 'gesture', 0, { ph: 2.4 })] },
    ];
  } else if (b.k === 'shop') {
    const cx = w * .12, kx = w * .5 + .05, cz = fd + 1.0, kface = -PI / 2 - .4;
    out = [
      { id: 'shop-serve', kind: 'shop', props: [], actors: [A(kx, fd + .3, kface, 'hand', 0, { hold: 'coin' }), A(cx - .1, cz, PI, 'hand', 1, { ph: 2 })] },
      { id: 'shop-haggle', kind: 'shop', props: [], actors: [A(kx, fd + .3, kface, 'argue', 1), A(cx - .1, cz, PI, 'shake', v % 2 ? 2 : 0)] },
      { id: 'shop-sweep', kind: 'shop', props: [], actors: [A(-w * .05, fd + 1.6, 0, 'sweep', 0, { hold: 'broom' }), A(w * .3, cz, PI, 'browse', 2), A(kx, fd + .3, kface, 'idle', 1)] },
      { id: 'shop-browse', kind: 'shop', props: [], actors: [A(cx - .3, cz, PI, 'browse', 0), A(cx + .4, cz, PI, 'gesture', 1, { ph: 1 }), A(kx, fd + .3, kface, 'hand', 0)] },
    ];
  } else if (b.k === 'bar') { // the bartender in the doorway, drinkers on the stools round the two tables out front (world.ts)
    const ta = -w * .3, tb = w * .3, tz = fd + .95, st = (x: number, face: number, anim: Anim, look: Look, ph = 0): Actor => A(x, tz, face, anim, look, { sit: true, y: .12, hold: 'mug', ph });
    const tender = A(0, fd + .12, 0, 'polish', 1, { hold: 'mug' });
    const A2 = [st(ta - .62, PI / 2, 'drink', 0), st(ta + .62, -PI / 2, 'drink', 2, 1.8)];
    out = [
      { id: 'bar-drinks', kind: 'bar', props: [], actors: [tender, ...A2, st(tb - .62, PI / 2, 'toast', 0), st(tb + .62, -PI / 2, 'toast', 1)] },
      { id: 'bar-brawl', kind: 'bar', props: [], actors: [tender, ...A2, A(tb - .45, fd + 1.9, PI / 2, 'push', 0), A(tb + .45, fd + 1.9, -PI / 2, 'argue', 1, { ph: 1.3 })] },
      { id: 'bar-drunk', kind: 'bar', props: [], actors: [tender, st(ta - .62, PI / 2, 'toast', 0), st(ta + .62, -PI / 2, 'toast', 1), A(tb, fd + 1.9, PI, 'sway', 2, { hold: 'mug' }), A(tb + .6, fd + 1.9, -PI / 2 - .3, 'gesture', 0, { ph: 2 })] },
    ];
  } else if (b.k === 'cantina') {
    const bar: StorySpec = { id: 'bar-counter', kind: 'bar', props: [{ k: 'bar', x: 1.5, z: fd + .75, face: 0, w: 1.4 }], actors: [
      A(1.5, fd + .22, PI, 'polish', 1, { hold: 'mug' }), A(1.1, fd + 1.45, PI, 'drink', 0, { hold: 'mug' }), A(1.9, fd + 1.45, PI, 'drink', v % 2 ? 2 : 0, { hold: 'mug', ph: 1.7 })] };
    const tx = -1.45, tz = fd + 1.1;
    const tables: StorySpec[] = [
      { id: 'bar-toast', kind: 'bar', props: [{ k: 'table', x: tx, z: tz, face: 0 }], actors: [
        A(tx, tz - .55, 0, 'toast', 0, { sit: true, hold: 'mug', ph: 0 }), A(tx + .55, tz, -PI / 2, 'toast', 1, { sit: true, hold: 'mug', ph: 0 }), A(tx, tz + .6, PI, 'toast', 2, { sit: true, hold: 'mug', ph: 0 })] },
      { id: 'bar-quarrel', kind: 'bar', props: [], actors: [A(tx - .3, fd + 1.4, PI / 2, 'push', 0), A(tx + .5, fd + 1.4, -PI / 2, 'argue', 1, { ph: 1.3 })] },
      { id: 'bar-drunk', kind: 'bar', props: [], actors: [A(tx - .2, fd + 1.4, PI / 2, 'sway', 2, { hold: 'mug' }), A(tx + .45, fd + 1.4, -PI / 2, 'gesture', 0, { ph: 2 })] },
    ];
    out = [bar, ...tables.slice(v % 3), ...tables.slice(0, v % 3)];
  }
  return out;
}

/** The inputs the planner needs from terrain.ts. */
export interface PlanDeps { inside(o: never, x: number, z: number, m?: number): boolean; fixed: unknown[]; streets: number[]; streetHw: number; maxR: number }
export interface Placed { bi: number; spec: StorySpec; pts: [number, number][] }
type Inside = (o: unknown, x: number, z: number, m?: number) => boolean;

/** World [x, z] of a building-local point. */
export function worldPt(b: BldLike, lx: number, lz: number): [number, number] { const c = Math.cos(b.a), s = Math.sin(b.a); return [b.x + lx * c + lz * s, b.z - lx * s + lz * c]; }
const bodyOf = (b: BldLike) => b.k === 'dome' || b.k === 'tank' ? { x: b.x, z: b.z, r: b.w / 2 } : { x: b.x, z: b.z, ux: Math.cos(b.a), uz: -Math.sin(b.a), hx: b.w / 2, hz: b.d / 2 };

/** Every story that fits: one per home, shop and bar (a bar gets its counter and a table scene), clear of the other
 * buildings, the hall, the bays and the garrison, the streets and each other, and inside the town. */
export function planStories(blds: BldLike[], deps: PlanDeps): Placed[] {
  const inside = deps.inside as unknown as Inside, bodies = blds.map(bodyOf), placed: Placed[] = [], taken: [number, number][] = [];
  const ok = (bi: number, pts: [number, number][]) => pts.every(([x, z]) => {
    if (Math.hypot(x, z) > deps.maxR || deps.fixed.some(o => inside(o, x, z, .3))) return false;
    for (const sa of deps.streets) { const c = Math.cos(sa), s = Math.sin(sa); if (x * c + z * s > 0 && Math.abs(-x * s + z * c) < deps.streetHw - .7) return false; }
    if (taken.some(([tx, tz]) => Math.hypot(tx - x, tz - z) < .45)) return false;
    return !blds.some((o, i) => i !== bi && Math.hypot(o.x - x, o.z - z) < 6 && inside(bodies[i], x, z, .3));
  });
  blds.forEach((b, bi) => {
    let cands = specsFor(b); // a cantina keeps its counter first; the others rotate so neighbours differ
    if (b.k !== 'cantina') { const r = (bi * 3 + b.v) % Math.max(1, cands.length); cands = [...cands.slice(r), ...cands.slice(0, r)]; }
    let want = b.k === 'cantina' ? 2 : 1;
    for (const spec of cands) {
      if (!want) break;
      const pts = [...spec.actors, ...spec.props].map(p => worldPt(b, p.x, p.z));
      if (!ok(bi, pts)) continue;
      placed.push({ bi, spec, pts: spec.actors.map(a => worldPt(b, a.x, a.z)) }); taken.push(...pts); want--;
    }
  });
  return placed;
}

/** The stories as obstacles for whoever walks the town (folk.ts, guards.ts): a circle round each figure, each table, and
 * along each counter. */
export function storyObs(plan: Placed[], blds: BldLike[]): { x: number; z: number; r: number }[] {
  const out: { x: number; z: number; r: number }[] = [];
  for (const p of plan) {
    const b = blds[p.bi];
    for (const a of p.spec.actors) { const [x, z] = worldPt(b, a.x, a.z); out.push({ x, z, r: a.anim === 'sweep' ? .4 : .3 }); }
    for (const q of p.spec.props) {
      if (q.k === 'table') { const [x, z] = worldPt(b, q.x, q.z); out.push({ x, z, r: .45 }); continue; }
      const w = q.w ?? 1.4, n = Math.ceil(w / .5); // a counter, across the building's front
      for (let i = 0; i <= n; i++) { const [x, z] = worldPt(b, q.x - w / 2 + w * i / n, q.z); out.push({ x, z, r: .3 }); }
    }
  }
  return out;
}

/** The spots nobody should be sent to stand on: those within m of a story's figure, table or counter (a body is .2 round). */
export function clearOfStories<S extends readonly number[]>(spots: S[], sobs: { x: number; z: number; r: number }[], inside: (o: { x: number; z: number; r: number }, x: number, z: number, m?: number) => boolean, m = .25): S[] {
  return spots.filter(s => !sobs.some(o => inside(o, s[0], s[1], m)));
}

// ── guard beats
export interface Stop { x: number; z: number; wait: number }
export interface Beat { stops: Stop[] }
const angDiff = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
/** n beats from the garrison, fanned round the town: an outer lane, a middle lane, a pause at the plaza and back by an
 * inner lane. Stops are town spots (clear of every obstacle). Beat i starts to the side of the garrison and sweeps on. */
export function planBeats(spots: [number, number, number][], door: [number, number], ga: number, n: number): Beat[] {
  const near = (th: number, R: number) => {
    let best = spots[0], bd = Infinity;
    for (const s of spots) { const r = Math.hypot(s[0], s[1]), d = angDiff(Math.atan2(s[1], s[0]), th) * Math.max(r, 6) + Math.abs(r - R) * 1.2; if (d < bd) { bd = d; best = s; } }
    return best;
  };
  const beats: Beat[] = [];
  for (let i = 0; i < n; i++) {
    const th = ga + (i + .5) * (Math.PI * 2 / n), pick: [number, number, number][] = [[th - .2, 26, 3.5], [th, 20, 4], [th + .05, 8.7, 9], [th + .25, 16, 3]];
    const stops: Stop[] = [];
    for (const [t, R, wait] of pick) { const s = near(t, R), last = stops[stops.length - 1]; if (last && last.x === s[0] && last.z === s[1]) continue; stops.push({ x: s[0], z: s[1], wait }); }
    beats.push({ stops });
  }
  void door;
  return beats;
}
/** The full walk of a beat: waypoints from the door through every stop and back to the door, and the index of each stop. */
export function beatPath(route: (ax: number, az: number, bx: number, bz: number) => [number, number][], door: [number, number], beat: Beat): { path: [number, number][]; stopIdx: number[] } {
  const path: [number, number][] = [[door[0], door[1]]], stopIdx: number[] = [];
  let cur: [number, number] = door;
  for (const s of beat.stops) { path.push(...route(cur[0], cur[1], s.x, s.z)); stopIdx.push(path.length - 1); cur = [s.x, s.z]; }
  path.push(...route(cur[0], cur[1], door[0], door[1]));
  return { path, stopIdx };
}
