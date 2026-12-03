// The Dunes view's site plan and ground, as pure math. No imports, so test/ can load the built module on its own.
// The depot settlement sits at the origin. Farms take fixed slots on two rings around it and face outward: the
// homestead and the canister pad are on the depot side, the condenser rows grow away from the depot. The dunes are a
// few crossed, sharp-crested sine ridges, flattened under the settlement and under every farm slot.
// It also holds what keeps anything from walking through anything: the obstacles (settlement buildings, each farm's
// homestead, field and pad), a visibility-graph router for the warden squads, the farmhands' fixed path round the
// homestead to their tower, and the clear spots where sleds park and duels happen.

export const MAXF = 16, MAXROW = 5, CAP = 8, CAN_TOK = 20000, PILE = 250, PADCAP = 36;
/** Farm-local layout (+z points away from the depot): rows, towers in a row, the pad, the homestead. */
export const ROW0 = 1.2, ROWDZ = 3.2, TOWDX = 2.2, PADZ = -12, HOMEZ = -5;
export const FARM_HX = 10, FARM_Z0 = -14, FARM_Z1 = 15.5;
export const SETTLE_R = 44.5, PATROL_R = 84, WALKER_R = 134;

/** A farm slot: centre, outward unit vector f, farm-local +x unit vector p (world), heading angle. */
export interface Slot { x: number; z: number; fx: number; fz: number; px: number; pz: number; a: number }
const RINGS: [number, number, number][] = [[62, 6, 0], [104, 10, .5]]; // radius, slots, angle offset in slots
export const SLOTS: Slot[] = [];
for (const [r, n, off] of RINGS) for (let i = 0; i < n; i++) {
  const a = (i + off) / n * Math.PI * 2 + .4, fx = Math.cos(a), fz = Math.sin(a);
  SLOTS.push({ x: fx * r, z: fz * r, fx, fz, px: fz, pz: -fx, a }); // p = local +x of a group turned by atan2(fx, fz)
}

/** World [x, z] of a farm-local point. */
export function farmToWorld(s: Slot, lx: number, lz: number): [number, number] { return [s.x + lx * s.px + lz * s.fx, s.z + lx * s.pz + lz * s.fz]; }

const sstep = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** 1 on open sand, 0 under the settlement and every farm slot, eased in between. */
export function openAt(x: number, z: number): number {
  let f = sstep(SETTLE_R, SETTLE_R + 8, Math.hypot(x, z));
  const zc = (FARM_Z0 + FARM_Z1) / 2, zh = (FARM_Z1 - FARM_Z0) / 2;
  for (const s of SLOTS) {
    const dx = x - s.x, dz = z - s.z, u = dx * s.px + dz * s.pz, v = dx * s.fx + dz * s.fz;
    const d = Math.hypot(Math.max(Math.abs(u) - FARM_HX, 0), Math.max(Math.abs(v - zc) - zh, 0));
    if (d < 9) f = Math.min(f, sstep(1, 9, d));
  }
  return f;
}
/** The bare dunes (>= 0): sharp crests, round troughs, taller toward the horizon. */
export function duneAt(x: number, z: number): number {
  const w = x + 7 * Math.sin(z * .027);
  const r1 = 1 - Math.abs(Math.sin(w * .07 + z * .03));
  const r2 = 1 - Math.abs(Math.sin(z * .05 - x * .022 + 1.7 + 2 * Math.sin(x * .013)));
  const ripple = .5 + .5 * Math.sin(x * .23 + z * .17);
  const d = Math.hypot(x, z), amp = .7 + .6 * sstep(30, 120, d) + 1.6 * sstep(120, 220, d);
  return amp * (2.4 * r1 * r1 + 1.1 * r2 + .25 * ripple);
}
export const heightAt = (x: number, z: number) => duneAt(x, z) * openAt(x, z);

/** Canister k on a farm pad, relative to the pad centre: [x, y, z] (4 x 3 per layer). */
export function padSpot(k: number): [number, number, number] {
  return [((k % 4) - 1.5) * .42, .22 + .45 * Math.floor(k / 12), (Math.floor(k / 4) % 3 - 1) * .42];
}
const LAYERS: [number, number][] = [[10, 8], [9, 7], [8, 6], [7, 5], [6, 4]]; // 80 + 63 + 48 + 35 + 24 = PILE
/** Canister i in the depot pile, relative to the yard centre: [x, y, z], a stepped pyramid. */
export function pileSpot(i: number): [number, number, number] {
  let L = 0; while (L < LAYERS.length - 1 && i >= LAYERS[L][0] * LAYERS[L][1]) { i -= LAYERS[L][0] * LAYERS[L][1]; L++; }
  const [nx, nz] = LAYERS[L];
  return [((i % nx) - (nx - 1) / 2) * .4, .22 + .44 * L, (Math.floor(i / nx) % nz - (nz - 1) / 2) * .4];
}
/** How many canisters the depot pile shows for the window total (log scale, at least 1 once there is anything). */
export function pileN(tokens: number): number { return tokens > 0 ? Math.max(1, Math.min(PILE, Math.round(PILE * Math.log10(1 + tokens / 1e5) / 4))) : 0; }

// ── the town's buildings (world x, z)
/** The depot hall in the middle of town: a round wall with a roof ring and an open centre; the canister pile stands inside
 * (the yard is the hall's floor) and sleds unload by hovering over the opening. The sleds park on the ring of pads round it. */
export const DEPOT_XZ: [number, number] = [0, 0], YARD_XZ: [number, number] = [0, 0], LAND_R = 11;
export const HALL_R = 6.4, HALL_H = 3.4, HALL_OPEN = 3.7;
/** The town's street plan: six radial streets toward the inner farms (between them six sectors), ring streets round the
 * plaza and through the town, and alleys through the outer blocks in the middle of a sector. Houses stand wall to wall in
 * rows along the streets, their fronts on the street: the bazaar (shops, bars, the cantina) faces the plaza, back to back
 * with a row facing the main street; past the main street two more rows back to back, then the outer street and its row. */
const SECT = (k: number) => k / 6 * Math.PI * 2 + .4, MIDA = (k: number) => SECT(k + .5);
/** Every street has a raised pavement this wide along the buildings (the shop counters, awning poles and bar tables stand
 * on it, and the townsfolk's spots); the sleds keep to the road between them. The plaza side of the first ring has none. */
export const PAVE = 1.4;
export const TOWN_STREETS = {
  /** [inner, outer] radius of each ring street; the first is the plaza's edge, in front of the bazaar */
  rings: [[12.4, 16.8], [23.8, 29.4], [35.2, 40.6]] as [number, number][],
  radial: Array.from({ length: 6 }, (_, k) => ({ a: SECT(k), hw: 3.2, r0: 0 })),
  alleys: [0, 2, 4].map(k => ({ a: MIDA(k), hw: 1.1, r0: 29.4 })),
};
/** The garrison hall: on the town's rim in the middle of a sector, facing the gap between two inner farms, so its squads
 * march straight out. */
const GA = MIDA(2), GR = 42;
export const GARRISON = { x: Math.cos(GA) * GR, z: Math.sin(GA) * GR, a: GA };
export const GARRISON_DOOR: [number, number] = [Math.cos(GA) * (GR + 2.7), Math.sin(GA) * (GR + 2.7)];
export const GARRISON_OUT: [number, number] = [Math.cos(GA) * (SETTLE_R + 5), Math.sin(GA) * (SETTLE_R + 5)];
/** The spaceport bays: round landing pads out on the outer street, in the middle of the other three sectors. */
export const PORT_R = 6.5;
export const PORTS: [number, number][] = [5, 1, 3].map(k => [Math.cos(MIDA(k)) * 37.9, Math.sin(MIDA(k)) * 37.9]);
/** The radio mast: low enough for sleds to cruise over it. */
export const MAST: [number, number, number] = [-7.6, 4.4, 6.5];

/** A town building: centre, kind, width (local x) and depth (local z), yaw; its front (local +z) faces the town centre. */
export interface Bld { x: number; z: number; k: 'house' | 'dome' | 'shop' | 'cantina' | 'bar' | 'tank'; w: number; d: number; a: number; v: number }
const bldObs = (b: Bld): Obs => b.k === 'dome' || b.k === 'tank' ? { x: b.x, z: b.z, r: b.w / 2 } : { x: b.x, z: b.z, ux: Math.cos(b.a), uz: -Math.sin(b.a), hx: b.w / 2, hz: b.d / 2 };
export const BUILDINGS: Bld[] = [];
/** A bar's two round tables out front: their local x (world.ts draws them, terrain keeps folk off them). */
export const BAR_TABLES = (b: Bld) => [-b.w * .3, b.w * .3];
/** Everything in town that nobody walks through (and the sled pads keep clear of). */
export const TOWN_OBS: Obs[] = [];
/** What the sleds keep clear of in town: the buildings with their pavements (a row's pavement runs along its front and its
 * ends, on the radial streets), the hall, the mast, the bays, the garrison. */
export const ROAD_OBS: Obs[] = [];
const paved = (b: Bld): Obs => b.k === 'dome' || b.k === 'tank' ? { x: b.x, z: b.z, r: b.w / 2 + PAVE }
  : { x: b.x, z: b.z, ux: Math.cos(b.a), uz: -Math.sin(b.a), hx: b.w / 2 + PAVE, hz: b.d / 2 + PAVE };
/** The fixed obstacles (hall, mast, bays, garrison). */
export const TOWN_FIXED: Obs[] = [];
{
  let s = 99; const R = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const base: Obs[] = [{ x: 0, z: 0, r: HALL_R + .3 }, { x: MAST[0], z: MAST[1], r: .5 }, ...PORTS.map(([x, z]) => ({ x, z, r: PORT_R + .3 })),
    { x: GARRISON.x, z: GARRISON.z, ux: -Math.sin(GA), uz: Math.cos(GA), hx: 3.6, hz: 2.3 }];
  TOWN_OBS.push(...base); ROAD_OBS.push(...base); TOWN_FIXED.push(...base);
  const add = (b: Bld) => { BUILDINGS.push(b); TOWN_OBS.push(bldObs(b)); ROAD_OBS.push(paved(b)); };
  for (const [px, pz] of PORTS) { // two fuel tanks beside every bay
    const r = Math.hypot(px, pz), tx = -pz / r, tz = px / r;
    for (const k of [-1, 1]) { const x = px + tx * k * (PORT_R + 1.9) + px / r * 1.5, z = pz + tz * k * (PORT_R + 1.9) + pz / r * 1.5; add({ x, z, k: 'tank', w: 1.9, d: 1.9, a: 0, v: 0 }); }
  }
  // the rows: in each band (a ring between two radii) and each sector, buildings wall to wall along the arc, their fronts
  // on the band's street side (out: the front faces away from the centre), clear of the radial streets, the alleys, the
  // bays and the garrison; a run is centred in the room it has
  type Band = { r0: number; r1: number; out: boolean; kinds: Bld['k'][] };
  const BANDS: Band[] = [
    { r0: 16.8, r1: 20.6, out: false, kinds: ['shop'] }, // the bazaar; its bars and the cantina are placed below
    { r0: 21, r1: 23.8, out: true, kinds: ['shop', 'house', 'house'] },
    { r0: 29.4, r1: 32.2, out: false, kinds: ['house', 'house', 'dome', 'shop'] },
    { r0: 32.6, r1: 35.2, out: true, kinds: ['house', 'house', 'dome'] },
    { r0: 40.6, r1: 43.4, out: false, kinds: ['house', 'dome', 'house', 'house'] },
  ];
  const GAP = .3, gone = (k: Bld['k'], w: number, d: number, x: number, z: number, a: number) => {
    const ux = Math.cos(a), uz = -Math.sin(a), fx = Math.sin(a), fz = Math.cos(a), pts: [number, number][] = [[x, z]];
    for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) if (i || j) pts.push([x + i * w / 2 * ux + j * d / 2 * fx, z + i * w / 2 * uz + j * d / 2 * fz]);
    void k; return pts.some(([px, pz]) => TOWN_OBS.some(o => inside(o, px, pz, .9)));
  };
  const size = (k: Bld['k'], D: number): [number, number] => k === 'cantina' ? [5, D] : k === 'bar' ? [4.4, D] : k === 'dome' ? [Math.min(D, 2.5 + R() * .5), 0]
    : k === 'shop' ? [3 + R() * .7, D - R() * .5] : [2.6 + R() * 1, D - R() * .7];
  for (const B of BANDS) for (let s = 0; s < 6; s++) {
    const rIn = B.r0, D = B.r1 - B.r0, alley = B.r0 >= 24 && TOWN_STREETS.alleys.find(al => Math.abs(al.a - MIDA(s)) < .01);
    const RW = TOWN_STREETS.radial[0].hw, AW = TOWN_STREETS.alleys[0].hw;
    const lo = SECT(s) + Math.asin((RW + .15) / rIn), hi = SECT(s + 1) - Math.asin((RW + .15) / rIn);
    const runs: [number, number][] = alley ? [[lo, MIDA(s) - Math.asin((AW + .1) / rIn)], [MIDA(s) + Math.asin((AW + .1) / rIn), hi]] : [[lo, hi]];
    for (const [a0, a1] of runs) {
      const row: { k: Bld['k']; w: number; d: number; da: number }[] = []; let used = 0;
      for (let i = 0; ; i++) {
        let k = B.kinds[Math.floor(R() * B.kinds.length)];
        if (B === BANDS[0] && i === 1) k = s % 2 === 0 ? 'bar' : s === 3 ? 'cantina' : 'shop'; // three bars and the cantina on the plaza
        let [w, d] = size(k, D); if (k === 'dome') d = w;
        const da = 2 * Math.atan(w / 2 / rIn) + GAP / rIn;
        if (used + da > a1 - a0) break;
        row.push({ k, w, d, da }); used += da;
      }
      let a = a0 + (a1 - a0 - used) / 2;
      for (const c of row) {
        const ac = a + c.da / 2; a += c.da;
        // a straight wall on an arc: its corners reach further out than its middle, so the outer wall's corners sit on r1
        const f = Math.sqrt(B.r1 * B.r1 - c.w * c.w / 4); if (c.k !== 'dome' && !B.out) c.d = Math.min(c.d, f - B.r0);
        const rc = c.k === 'dome' ? (B.out ? B.r1 - c.d / 2 : B.r0 + c.d / 2) : B.out ? f - c.d / 2 : B.r0 + c.d / 2, x = Math.cos(ac) * rc, z = Math.sin(ac) * rc;
        const yaw = B.out ? Math.atan2(x, z) : Math.atan2(-x, -z);
        if (gone(c.k, c.w, c.d, x, z, yaw)) continue;
        BUILDINGS.push({ x, z, k: c.k, w: c.w, d: c.d, a: yaw, v: Math.floor(R() * 4) });
      }
    }
  }
  for (const b of BUILDINGS) if (b.k !== 'tank') { TOWN_OBS.push(bldObs(b)); ROAD_OBS.push(paved(b)); }
  // what stands in front of a building (world.ts draws it): shop counters, awning poles, a dome's porch, a bar's tables
  for (const b of BUILDINGS) {
    const ux = Math.cos(b.a), uz = -Math.sin(b.a), fx = Math.sin(b.a), fz = Math.cos(b.a);
    const at = (lx: number, lz: number, hx: number, hz: number): Obs => ({ x: b.x + lx * ux + lz * fx, z: b.z + lx * uz + lz * fz, ux, uz, hx, hz });
    if (b.k === 'shop' || b.k === 'cantina') for (const lx of [-b.w * .44, b.w * .44]) TOWN_OBS.push(at(lx, b.d / 2 + 1.1, .06, .06));
    if (b.k === 'shop') TOWN_OBS.push(at(b.w * .12, b.d / 2 + .3, b.w * .55 / 2, .23));
    if (b.k === 'dome') TOWN_OBS.push(at(0, b.w / 2 - .1, .45, .45));
    if (b.k === 'bar') for (const lx of BAR_TABLES(b)) { const o = at(lx, b.d / 2 + .95, 0, 0); TOWN_OBS.push({ x: o.x, z: o.z, r: .42 }); }
  }
}
/** Where townsfolk go: a shop counter or a door, the plaza round the hall, the edge of a bay: [x, z, yaw to face]. */
export const TOWN_SPOTS: [number, number, number][] = [];
{
  for (const b of BUILDINGS) {
    if (b.k === 'tank') continue;
    const fx = Math.sin(b.a), fz = Math.cos(b.a), o = b.d / 2 + (b.k === 'shop' ? 1.25 : b.k === 'cantina' ? 1.1 : b.k === 'dome' ? 1.05 : .85);
    TOWN_SPOTS.push([b.x + fx * o, b.z + fz * o, Math.atan2(-fx, -fz)]);
  }
  for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 + .2, x = Math.cos(a) * 8.7, z = Math.sin(a) * 8.7; TOWN_SPOTS.push([x, z, Math.atan2(-x, -z)]); }
  for (const [px, pz] of PORTS) { const r = Math.hypot(px, pz); for (const k of [-.5, 0, .5]) { const a = Math.atan2(pz, px) + Math.PI + k, x = px + Math.cos(a) * (PORT_R + 1.3), z = pz + Math.sin(a) * (PORT_R + 1.3); TOWN_SPOTS.push([x, z, Math.atan2(px - x, pz - z)]); } void r; }
  for (let i = TOWN_SPOTS.length - 1; i >= 0; i--) { const [x, z] = TOWN_SPOTS[i]; if (TOWN_OBS.some(o => inside(o, x, z, .6)) || Math.hypot(x, z) > SETTLE_R) TOWN_SPOTS.splice(i, 1); }
}

/** An obstacle on the ground: a circle, or a rectangle with half sizes hx along unit axis u and hz along (-uz, ux). */
export type Obs = { x: number; z: number; r: number } | { x: number; z: number; ux: number; uz: number; hx: number; hz: number };
type Rect = Extract<Obs, { ux: number }>;
export const SETTLE_OBS: Obs[] = TOWN_OBS;
function toLocal(o: Rect, x: number, z: number): [number, number] { const dx = x - o.x, dz = z - o.z; return [dx * o.ux + dz * o.uz, -dx * o.uz + dz * o.ux]; }
/** Is the point within m of the obstacle? */
export function inside(o: Obs, x: number, z: number, m = 0): boolean {
  if ('r' in o) return Math.hypot(x - o.x, z - o.z) < o.r + m;
  const [lx, lz] = toLocal(o, x, z); return Math.abs(lx) < o.hx + m && Math.abs(lz) < o.hz + m;
}
/** Does the segment a-b pass within m of the obstacle? (For rectangles, m grows the box.) */
export function segHits(o: Obs, ax: number, az: number, bx: number, bz: number, m = 0): boolean {
  if ('r' in o) {
    const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz, t = L ? Math.max(0, Math.min(1, ((o.x - ax) * dx + (o.z - az) * dz) / L)) : 0;
    return Math.hypot(ax + dx * t - o.x, az + dz * t - o.z) < o.r + m;
  }
  const [px, pz] = toLocal(o, ax, az), [qx, qz] = toLocal(o, bx, bz); let t0 = 0, t1 = 1;
  for (const [p, d, h] of [[px, qx - px, o.hx + m], [pz, qz - pz, o.hz + m]]) {
    if (Math.abs(d) < 1e-12) { if (Math.abs(p) >= h) return false; continue; }
    let a = (-h - p) / d, b = (h - p) / d; if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, b); if (t0 >= t1 - 1e-9) return false;
  }
  return true;
}

// ── a farm's obstacles, its guard posts and the sled's loading spot (farm-local x, z)
export const FIELD_ZC = ROW0 + (MAXROW - 1) * ROWDZ / 2, FIELD_HX = (CAP * TOWDX + 1.4) / 2, FIELD_HZ = (MAXROW * ROWDZ + .6) / 2;
/** Where a sled hovers to load, beside the pad; where farmhands go in and out; the lane outside the field. */
export const LOAD: [number, number] = [-3.3, PADZ - .4], DOOR_Z = HOMEZ - 4.9, LANE_X = 10.3;
/** Where the k-th sled waiting for a farm's pad holds (world): on the pad's own side (farm-local -x, the side of the avenue's
 * out lane), in a line from beside the pad away from town; never where a loaded sled pulls away from the pad for town. */
export const holdSpot = (s: Slot, k: number): [number, number] => farmToWorld(s, LOAD[0] - 5.8, LOAD[1] + k * 3.2);
export function farmObs(s: Slot): Obs[] {
  const [hx, hz] = farmToWorld(s, 0, HOMEZ), [fx, fz] = farmToWorld(s, 0, FIELD_ZC), [px, pz] = farmToWorld(s, -1.6, PADZ - .3);
  return [{ x: hx, z: hz, r: 4.8 }, { x: fx, z: fz, ux: s.px, uz: s.pz, hx: FIELD_HX, hz: FIELD_HZ }, { x: px, z: pz, ux: s.px, uz: s.pz, hx: 2.9, hz: 1.5 }];
}
/** Guard post i (0..3): a line beside the pad, in front of the homestead door; world [x, z]. */
export const postSpot = (s: Slot, i: number) => farmToWorld(s, 2.8 + i * .9, HOMEZ - 6.4);
/** Where a duel may happen: the open sand on the outskirts, halfway between the town's edge and the inner farms, in the gaps
 * between those farms (not the garrison's gap). Three gaps have a landing bay in town straight in from them: the fighters
 * never come in from the town side, see duelEnds. */
const DUEL_R = (SETTLE_R + RINGS[0][0]) / 2;
export const DUEL_SPOTS: [number, number][] = [0, 1, 3, 4, 5].map(i => { const a = (i + .5) / 6 * Math.PI * 2 + .4; return [Math.cos(a) * DUEL_R, Math.sin(a) * DUEL_R]; });
/** Where the two fighters of a duel at this spot walk in from: 9 m either side of it, across the gap (never along the radius). */
export const duelEnds = ([x, z]: [number, number]): [[number, number], [number, number]] => { const r = Math.hypot(x, z), ux = -z / r * 9, uz = x / r * 9; return [[x - ux, z - uz], [x + ux, z + uz]]; };
/** Obstacles for walkers, for the farms in these slots: one circle round the whole settlement, the farms, the duel grounds. */
export const walkObs = (slots: number[]): Obs[] => [{ x: 0, z: 0, r: SETTLE_R + 1 }, ...DUEL_SPOTS.map(([x, z]) => ({ x, z, r: 3 })), ...slots.flatMap(i => farmObs(SLOTS[i]))];

/** A farmhand's path from the homestead door to its spot behind tower (tx, tz), farm-local: out of the door, round the
 * dome on the tower's side, up the lane outside the field and along the aisle behind the tower's row. */
export function handPath(tx: number, tz: number): [number, number][] {
  const s = tx < 0 ? -1 : 1, az = tz + 1.6, fz = ROW0 - 2.4;
  return [[0, DOOR_Z], [s * 3.4, DOOR_Z - .3], [s * 5.4, HOMEZ - 2.2], [s * 5.4, fz], [s * LANE_X, fz], [s * LANE_X, az], [tx + .75, az], [tx + .75, tz + .6]];
}
/** The length of a path through its points. */
export function pathLen(p: [number, number][]): number { let L = 0; for (let i = 1; i < p.length; i++) L += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); return L; }
/** The point at distance s along a path (clamped to its ends). */
export function pathAt(p: [number, number][], s: number): [number, number] {
  if (s <= 0 || p.length < 2) return p[0];
  for (let i = 1; i < p.length; i++) {
    const l = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
    if (s <= l) { const k = l ? s / l : 1; return [p[i - 1][0] + (p[i][0] - p[i - 1][0]) * k, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * k]; }
    s -= l;
  }
  return p[p.length - 1];
}

/** The sleds' roads through town, so two never meet head on. Each avenue (radial street) has a lane each way, kept to the right
 * (out: SLED_LANE along +(-sin a, cos a); in: the other side); the plaza ring is one-way, round the hall against the angle, so a
 * sled leaves the ring for an avenue's out lane before it passes that avenue's in lane, and nobody crosses. The narrow ring
 * streets further out carry no sleds. Past the town's edge (SLED_MOUTH) the sleds find their own way over the sand. */
export const SLED_RING = 13.9, SLED_LANE = .9, SLED_INNER = 16.4, SLED_MOUTH = SETTLE_R + 1.5;
export const SLED_DA = Math.asin(SLED_LANE / SLED_RING); // where an avenue's lanes meet the ring, either side of its middle
export const polarAt = (a: number, r: number, off = 0): [number, number] => [Math.cos(a) * r - Math.sin(a) * off, Math.sin(a) * r + Math.cos(a) * off];
/** Points along avenue k's out lane (away from the hall) or in lane, from radius r0 to r1 (the first point is one step on). */
export function avenueLane(k: number, out: boolean, r0: number, r1: number): [number, number][] {
  const a = TOWN_STREETS.radial[k].a, n = Math.max(1, Math.ceil(Math.abs(r1 - r0) / 5)), pts: [number, number][] = [];
  for (let i = 1; i <= n; i++) pts.push(polarAt(a, r0 + (r1 - r0) * i / n, out ? SLED_LANE : -SLED_LANE));
  return pts;
}
/** The angle a1 is reached at going one-way round the ring from a0 (never more than a turn below a0). */
export const ringTo = (a0: number, a1: number) => { while (a1 > a0 + 1e-6) a1 -= Math.PI * 2; while (a1 < a0 - Math.PI * 2 + 1e-6) a1 += Math.PI * 2; return a1; };
/** Points on the plaza ring, one-way from angle a0 round to a1 (the first point is one step on). */
export function ringArc(a0: number, a1: number): [number, number][] {
  const b = ringTo(a0, a1), n = Math.ceil((a0 - b) / .3), pts: [number, number][] = [];
  for (let i = 1; i <= n; i++) pts.push(polarAt(a0 + (b - a0) * i / n, SLED_RING));
  return pts;
}

/** The sleds' parking spots on the landing ring, clear of every building and at least 3.2 apart. */
export const PARK: [number, number][] = [];
for (let k = 0; k < 126 && PARK.length < 14; k++) { // room for a sled per spot when the farms are busy (haul.ts)
  const a = -.9 + k * .05, x = DEPOT_XZ[0] + Math.cos(a) * LAND_R, z = DEPOT_XZ[1] + Math.sin(a) * LAND_R;
  if (SETTLE_OBS.some(o => inside(o, x, z, 1.5)) || inside({ x: MAST[0], z: MAST[1], r: .3 }, x, z, 1.5) || PARK.some(([px, pz]) => Math.hypot(px - x, pz - z) < 3.2)) continue;
  PARK.push([x, z]);
}

/** A router over a fixed set of obstacles: a visibility graph on points just outside each one (margin m). route()
 * returns the waypoints after a, ending at b; an obstacle that a or b stands in is ignored for that end. */
export function makeNav(obs: Obs[], m = .7) {
  const pts: [number, number][] = [];
  for (const o of obs) {
    if ('r' in o) { const n = 10, R = (o.r + m + .15) / Math.cos(Math.PI / n); for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; pts.push([o.x + Math.cos(a) * R, o.z + Math.sin(a) * R]); } }
    else for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const lx = sx * (o.hx + m + .15), lz = sz * (o.hz + m + .15); pts.push([o.x + lx * o.ux - lz * o.uz, o.z + lx * o.uz + lz * o.ux]); }
  }
  const nodes = pts.filter(([x, z]) => !obs.some(o => inside(o, x, z, m)));
  // each obstacle's bounding circle (plus the margin): a segment that passes outside it can't hit, without the exact test
  const BR = obs.map(o => ('r' in o ? o.r : Math.hypot(o.hx, o.hz)) + m + 1e-6);
  const clear = (ax: number, az: number, bx: number, bz: number, skip?: Set<number>) => {
    const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz;
    for (let i = 0; i < obs.length; i++) {
      if (skip && skip.has(i)) continue;
      const o = obs[i], t = L ? Math.max(0, Math.min(1, ((o.x - ax) * dx + (o.z - az) * dz) / L)) : 0, ex = ax + dx * t - o.x, ez = az + dz * t - o.z;
      if (ex * ex + ez * ez >= BR[i] * BR[i]) continue;
      if (segHits(o, ax, az, bx, bz, m)) return false;
    }
    return true;
  };
  const n = nodes.length, adj: number[][] = nodes.map(() => []);
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (clear(nodes[i][0], nodes[i][1], nodes[j][0], nodes[j][1])) { adj[i].push(j); adj[j].push(i); }
  const inObs = (x: number, z: number) => new Set(obs.map((o, i) => inside(o, x, z, m) ? i : -1).filter(i => i >= 0));
  function route(ax: number, az: number, bx: number, bz: number): [number, number][] {
    const sa = inObs(ax, az), sb = inObs(bx, bz);
    if (clear(ax, az, bx, bz, new Set([...sa, ...sb]))) return [[bx, bz]];
    const dist = new Array<number>(n).fill(Infinity), prev = new Array<number>(n).fill(-1), done = new Array<boolean>(n).fill(false);
    for (let i = 0; i < n; i++) if (clear(ax, az, nodes[i][0], nodes[i][1], sa)) dist[i] = Math.hypot(nodes[i][0] - ax, nodes[i][1] - az);
    for (;;) {
      let u = -1; for (let i = 0; i < n; i++) if (!done[i] && dist[i] < Infinity && (u < 0 || dist[i] < dist[u])) u = i;
      if (u < 0) break; done[u] = true;
      for (const v of adj[u]) { const d = dist[u] + Math.hypot(nodes[v][0] - nodes[u][0], nodes[v][1] - nodes[u][1]); if (d < dist[v]) { dist[v] = d; prev[v] = u; } }
    }
    let best = -1, bd = Infinity;
    for (let i = 0; i < n; i++) if (dist[i] < Infinity) { const d = dist[i] + Math.hypot(bx - nodes[i][0], bz - nodes[i][1]); if (d < bd && clear(nodes[i][0], nodes[i][1], bx, bz, sb)) { bd = d; best = i; } }
    if (best < 0) return [[bx, bz]];
    const out: [number, number][] = [[bx, bz]]; for (let i = best; i >= 0; i = prev[i]) out.unshift([nodes[i][0], nodes[i][1]]);
    return out;
  }
  return { route, nodes, clear };
}

// ── the streets and pavements, for walkers: where the pavements are (world.ts draws the same), and the roadway between them
const RADW = TOWN_STREETS.radial[0].hw, ANG0 = SECT(0), SIXTH = Math.PI / 3, STREET_END = SETTLE_R - 1;
/** The radial streets' pavement strips run along the avenues between the ring streets: [from radius, to radius]. */
const PAVE_SPANS: [number, number][] = [[TOWN_STREETS.rings[0][1], TOWN_STREETS.rings[1][0]], [TOWN_STREETS.rings[1][1], TOWN_STREETS.rings[2][0]], [TOWN_STREETS.rings[2][1], STREET_END]];
/** The ring streets' pavements: arcs between the avenues, [inner radius, outer radius, the radius that sets where the arc ends]. The plaza side of the first ring has none. */
const PAVE_ARCS: [number, number, number][] = TOWN_STREETS.rings.flatMap(([r0, r1], i): [number, number, number][] => i ? [[r1 - PAVE, r1, r1], [r0, r0 + PAVE, r0 + PAVE]] : [[r1 - PAVE, r1, r1]]);
/** Along and across the avenue nearest the angle of (x, z). */
function avenueAt(x: number, z: number): [number, number] {
  const a = SECT(Math.round((Math.atan2(z, x) - ANG0) / SIXTH)), c = Math.cos(a), s = Math.sin(a);
  return [x * c + z * s, -x * s + z * c];
}
/** Is (x, z) on a pavement (within tol of one)? */
export function paveAt(x: number, z: number, tol = 0): boolean {
  const r = Math.hypot(x, z), [al, off] = avenueAt(x, z), ao = Math.abs(off);
  if (ao >= RADW - PAVE - tol && ao <= RADW + tol && PAVE_SPANS.some(([a, b]) => al >= a - tol && al <= b + tol)) return true;
  if (r < 1e-6) return false;
  const dl = Math.abs(Math.atan2(off, al));
  return PAVE_ARCS.some(([lo, hi, out]) => r >= lo - tol && r <= hi + tol && dl >= Math.asin(RADW / out) - tol / r);
}
/** Is (x, z) on a street's roadway: in a ring street or an avenue, and not on a pavement (within tol of one)? */
export function roadAt(x: number, z: number, tol = 0): boolean {
  const r = Math.hypot(x, z), [al, off] = avenueAt(x, z);
  return (TOWN_STREETS.rings.some(([a, b]) => r >= a && r <= b) || (al >= TOWN_STREETS.rings[0][0] && al <= STREET_END && Math.abs(off) < RADW)) && !paveAt(x, z, tol);
}
/** Where a walker may cross a street: corridors straight across it, one every CROSS_STEP: across a ring street along a radius,
 * across an avenue at right angles to it. */
const CROSS_STEP = 2.4, CROSS_HALF = .45;
function crossAt(x: number, z: number): boolean {
  const r = Math.hypot(x, z), [al, off] = avenueAt(x, z);
  if (Math.abs(off) < RADW && al >= TOWN_STREETS.rings[0][0] && al <= STREET_END && Math.abs((((al % CROSS_STEP) + CROSS_STEP) % CROSS_STEP) - CROSS_STEP / 2) <= CROSS_HALF) return true;
  for (const [a, b] of TOWN_STREETS.rings) if (r >= a && r <= b) {
    const sa = CROSS_STEP / ((a + b) / 2), t = (Math.atan2(z, x) - ANG0) / sa;
    if (Math.abs(t - Math.round(t)) * sa * r <= CROSS_HALF) return true;
    const ang = Math.atan2(z, x); // and straight across from every spot beside the street (its front faces the street along a radius)
    for (const [sx, sz] of TOWN_SPOTS) {
      const sr = Math.hypot(sx, sz); if (sr < a - 3 || sr > b + 3) continue;
      let d = ang - Math.atan2(sz, sx); d = Math.abs(Math.atan2(Math.sin(d), Math.cos(d)));
      if (d * r <= CROSS_HALF) return true;
    }
  }
  return false;
}

/** A router for townsfolk that keeps to the pavements: a grid of 0.5 m cells where somebody may stand (not within m of an
 * obstacle, not on the roadway, except along a crossing corridor), an 8-way shortest path over it, then pulled straight.
 * So a path runs along the pavements (and over the plaza and open ground), and crosses a street only straight across.
 * route() gives the waypoints after a, ending at b, or null when there is no way. */
export function makeStreetNav(obs: Obs[], m = .26) {
  const H = .5, X0 = -SETTLE_R - 1, W = Math.ceil((SETTLE_R * 2 + 2) / H), TOL = .15, EX = 1.6, B = 4;
  const bound = (o: Obs) => 'r' in o ? o.r : Math.hypot(o.hx, o.hz);
  const bucket = new Map<number, number[]>(), key = (x: number, z: number) => Math.floor(x / B) * 4096 + Math.floor(z / B);
  obs.forEach((o, i) => {
    const R = bound(o) + m + 1.6;
    for (let x = Math.floor((o.x - R) / B); x <= Math.floor((o.x + R) / B); x++) for (let z = Math.floor((o.z - R) / B); z <= Math.floor((o.z + R) / B); z++) {
      const k = x * 4096 + z, l = bucket.get(k); if (l) l.push(i); else bucket.set(k, [i]);
    }
  });
  const near = (x: number, z: number) => bucket.get(key(x, z)) ?? [];
  const spot = (x: number, z: number) => !near(x, z).some(i => inside(obs[i], x, z, m));
  const hits = (ax: number, az: number, bx: number, bz: number, skip?: Set<number>) => {
    const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / 1.5)), seen = new Set<number>();
    for (let k = 0; k <= n; k++) for (const i of near(ax + (bx - ax) * k / n, az + (bz - az) * k / n)) {
      if (seen.has(i) || (skip && skip.has(i))) continue; seen.add(i);
      if (segHits(obs[i], ax, az, bx, bz, m)) return true;
    }
    return false;
  };
  const stand = (x: number, z: number) => !roadAt(x, z, TOL) || crossAt(x, z);
  const valid = new Uint8Array(W * W), cx = (i: number) => X0 + (i + .5) * H;
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { const x = cx(i), z = cx(j); valid[j * W + i] = Math.hypot(x, z) < SETTLE_R + .5 && stand(x, z) && spot(x, z) ? 1 : 0; }
  const nodes: [number, number][] = []; for (let k = 0; k < W * W; k++) if (valid[k]) nodes.push([cx(k % W), cx(Math.floor(k / W))]);
  // the shortest-path search
  const dist = new Float64Array(W * W), prev = new Int32Array(W * W), stamp = new Int32Array(W * W); let run = 0;
  const heap: [number, number][] = [];
  const push = (d: number, k: number) => { let i = heap.length; heap.push([d, k]); while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= d) break; heap[i] = heap[p]; i = p; } heap[i] = [d, k]; };
  const pop = (): [number, number] => {
    const top = heap[0], last = heap.pop()!; if (heap.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= last[0]) break; heap[i] = heap[c]; i = c; } heap[i] = last; }
    return top;
  };
  /** The cells near (x, z) one can walk to in a straight line, nearest first: [cell, distance]. */
  function attach(x: number, z: number, skip: Set<number>): [number, number][] {
    for (const rad of [1.2, 2.6, 5]) {
      const out: [number, number][] = [], n = Math.ceil(rad / H), i0 = Math.floor((x - X0) / H), j0 = Math.floor((z - X0) / H);
      for (let j = j0 - n; j <= j0 + n; j++) for (let i = i0 - n; i <= i0 + n; i++) {
        if (i < 0 || j < 0 || i >= W || j >= W || !valid[j * W + i]) continue;
        const d = Math.hypot(cx(i) - x, cx(j) - z); if (d <= rad && !hits(x, z, cx(i), cx(j), skip)) out.push([j * W + i, d]);
      }
      if (out.length) return out.sort((p, q) => p[1] - q[1]).slice(0, 8);
    }
    return [];
  }
  const inObs = (x: number, z: number) => new Set(near(x, z).filter(i => inside(obs[i], x, z, m)));
  function route(ax: number, az: number, bx: number, bz: number): [number, number][] | null {
    const sa = inObs(ax, az), sb = inObs(bx, bz), skip = new Set([...sa, ...sb]);
    // a segment that is clear of every obstacle and on the walkable ground (except within EX of either end, which may stand off it)
    const okSeg = (px: number, pz: number, qx: number, qz: number) => {
      if (hits(px, pz, qx, qz, skip)) return false;
      const L = Math.hypot(qx - px, qz - pz), n = Math.ceil(L / .2);
      for (let k = 0; k <= n; k++) { const x = px + (qx - px) * k / n, z = pz + (qz - pz) * k / n; if (!stand(x, z) && Math.hypot(x - ax, z - az) > EX && Math.hypot(x - bx, z - bz) > EX) return false; }
      return true;
    };
    if (okSeg(ax, az, bx, bz)) return [[bx, bz]];
    const from = attach(ax, az, sa), to = attach(bx, bz, sb); if (!from.length || !to.length) return null;
    run++; heap.length = 0;
    for (const [k, d] of from) { dist[k] = d; prev[k] = -1; stamp[k] = run; push(d, k); }
    const goal = new Map(to); let best = Infinity, bk = -1;
    while (heap.length) {
      const [d, u] = pop(); if (d > dist[u] || d >= best) continue;
      const g = goal.get(u); if (g !== undefined && d + g < best) { best = d + g; bk = u; }
      const ui = u % W, uj = (u - ui) / W;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue; const vi = ui + di, vj = uj + dj; if (vi < 0 || vj < 0 || vi >= W || vj >= W) continue;
        const v = vj * W + vi; if (!valid[v] || (di && dj && !(valid[uj * W + vi] && valid[vj * W + ui]))) continue;
        const nd = d + (di && dj ? H * Math.SQRT2 : H); if (stamp[v] === run && dist[v] <= nd) continue;
        if (hits(cx(ui), cx(uj), cx(vi), cx(vj))) continue;
        stamp[v] = run; dist[v] = nd; prev[v] = u; push(nd, v);
      }
    }
    if (bk < 0) return null;
    const cells: number[] = []; for (let k = bk; k >= 0; k = prev[k]) cells.unshift(k);
    let pts: [number, number][] = [[ax, az], ...cells.map(k => [cx(k % W), cx(Math.floor(k / W))] as [number, number]), [bx, bz]];
    pts = pts.filter((p, i) => { // drop the cells in a straight run
      if (i === 0 || i === pts.length - 1) return true; const q = pts[i - 1], n = pts[i + 1];
      return Math.abs((p[0] - q[0]) * (n[1] - p[1]) - (p[1] - q[1]) * (n[0] - p[0])) > 1e-6;
    });
    const out: [number, number][] = []; let i = 0; // pull it straight: from each point on to the furthest one that is in view
    while (i < pts.length - 1) {
      let j = pts.length - 1; while (j > i + 1 && !okSeg(pts[i][0], pts[i][1], pts[j][0], pts[j][1])) j--;
      out.push(pts[j]); i = j;
    }
    return out;
  }
  return { route, nodes };
}

/** Greedy nearest pairing: for each target, the index of the source sent there (-1 if none left). */
export function assignNearest(from: [number, number][], to: [number, number][]): number[] {
  const pairs: [number, number, number][] = [];
  for (let i = 0; i < from.length; i++) for (let j = 0; j < to.length; j++) pairs.push([Math.hypot(from[i][0] - to[j][0], from[i][1] - to[j][1]), i, j]);
  pairs.sort((a, b) => a[0] - b[0]);
  const out = to.map(() => -1), used = new Set<number>();
  for (const [, i, j] of pairs) if (out[j] < 0 && !used.has(i)) { out[j] = i; used.add(i); }
  return out;
}
