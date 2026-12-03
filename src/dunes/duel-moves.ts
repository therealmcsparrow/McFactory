// The blade duel's moves (duel.ts plays them), pure: no imports, so a test can load it. A move poses both fighters at progress
// p (0..1): where they stand, how high they are in the air, how they turn about their middle (flips, cartwheels, spins), how
// low they crouch and where the sword arm aims. Every move starts and ends on the sand, upright, at fighting distance.

/** What a move moves on a fighter (duel.ts's Fighter has these as three.js groups). */
export interface Body {
  x: number; z: number; th: number; rz: number; lockYaw: number | null;
  air: { position: { y: number } }; pivot: { rotation: { x: number; y: number; z: number } }; inner: { scale: { y: number } };
}
/** Where a move starts: the attacker X and defender Y, u the unit vector from X to Y, n square to it (u turned left). */
export interface Set0<F extends Body = Body> { X: F; Y: F; x0: number; z0: number; y0x: number; y0z: number; ux: number; uz: number; nx: number; nz: number; side: number }
/** A move: how long, what it does to both at progress p (0..1), and when blades meet (progress, height; 'ground': the
 * attacker's blade bites the sand in front of them). */
export interface Move { name: string; dur: number; /** when the defender aims a parry at the attacker's blade (progress from, to) */ parry: [number, number] | null; /** the attacker's blade bites the sand */ ground?: number; run(p: number, s: Set0, t: number): void }

export const TAU = Math.PI * 2;
export const ease = (p: number) => { const q = Math.min(1, Math.max(0, p)); return q * q * (3 - 2 * q); };
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const at = (F: Body, x: number, z: number) => { F.x = x; F.z = z; };
const clamp = (p: number) => Math.min(1, Math.max(0, p));
/** A hop over the stretch a..b of the move: 0 outside it, h at its middle. */
const hop = (p: number, a: number, b: number, h: number) => h * Math.sin(clamp((p - a) / (b - a)) * Math.PI);

export const MOVES: Move[] = [
  { name: 'combo', dur: 1.35, parry: [0, .97], run(p, s) {
    // three quick strikes high, across, low; the other gives ground parrying each
    const k = ease(p * 1.3); at(s.X, s.x0 + s.ux * .55 * k, s.z0 + s.uz * .55 * k); at(s.Y, s.y0x + s.ux * .45 * k, s.y0z + s.uz * .45 * k);
    const i = Math.min(2, Math.floor(p * 3)), q = p * 3 - i, side = [.85, -.85, .25][i];
    s.X.th = q < .4 ? lerp(-1.2, -2.4, q / .4) : lerp(-2.4, -.7, (q - .4) / .6); s.X.rz = side;
    s.Y.th = [-2.0, -1.6, -1.05][i]; s.Y.rz = -side * .8;
  } },
  { name: 'leap', dur: 1.3, parry: [.2, .7], run(p, s) {
    // a flip clean over the other's head, striking down at the top; the other crouches with the blade up overhead
    const k = ease(p); at(s.X, lerp(s.x0, s.y0x + s.ux * 1.7, k), lerp(s.z0, s.y0z + s.uz * 1.7, k));
    s.X.air.position.y = 2.5 * Math.sin(p * Math.PI); s.X.pivot.rotation.x = TAU * k; s.X.lockYaw = Math.atan2(s.ux, s.uz);
    s.X.th = p < .5 ? lerp(-1, -2.7, p / .5) : lerp(-2.7, -.8, (p - .5) / .5); s.X.rz = 0;
    s.Y.inner.scale.y = 1 - .22 * Math.sin(p * Math.PI); s.Y.th = -2.95; s.Y.rz = 0;
  } },
  { name: 'spin', dur: 1.05, parry: null, run(p, s) {
    // a full spinning slash at waist height; the other backflips out of reach
    at(s.X, s.x0 + s.ux * .5 * Math.sin(p * Math.PI), s.z0 + s.uz * .5 * Math.sin(p * Math.PI));
    s.X.pivot.rotation.y = TAU * ease(p); s.X.th = -1.57; s.X.rz = 1.35;
    const k = ease(p); at(s.Y, s.y0x + s.ux * 1.4 * k, s.y0z + s.uz * 1.4 * k);
    s.Y.air.position.y = 1.35 * Math.sin(p * Math.PI); s.Y.pivot.rotation.x = -TAU * k; s.Y.th = -.6; s.Y.rz = 0;
  } },
  { name: 'bind', dur: 2.1, parry: [0, .84], run(p, s, t) {
    // blades locked, the pair sliding round together while sparks pour off the cross, then both push off with a hop
    const mx = (s.x0 + s.y0x) / 2, mz = (s.z0 + s.y0z) / 2, k = ease(p / .15), e = ease((p - .82) / .18), gap = .55 + 1.3 * e;
    const sl = .45 * Math.sin(Math.min(p, .82) / .82 * TAU * 1.5) * (1 - e), ox = s.nx * sl, oz = s.nz * sl;
    at(s.X, lerp(s.x0, mx - s.ux * gap + ox, k), lerp(s.z0, mz - s.uz * gap + oz, k));
    at(s.Y, lerp(s.y0x, mx + s.ux * gap + ox, k), lerp(s.y0z, mz + s.uz * gap + oz, k));
    const tr = Math.sin(t * 43) * .04; s.X.th = -1.75 + tr; s.X.rz = .5; s.Y.th = -1.75 - tr; s.Y.rz = -.5;
    for (const F of [s.X, s.Y]) F.air.position.y = .55 * Math.sin(e * Math.PI);
  } },
  { name: 'roll', dur: 1.15, parry: null, ground: .55, run(p, s) {
    // a two-handed overhead blow; the other cartwheels sideways clear of it and the blade bites the sand
    const k = ease(p * 1.6); at(s.X, s.x0 + s.ux * .55 * k, s.z0 + s.uz * .55 * k);
    s.X.th = p < .4 ? lerp(-1, -2.9, p / .4) : lerp(-2.9, -.3, ease((p - .4) / .2)); s.X.rz = 0;
    const r = ease(p / .85); at(s.Y, s.y0x + s.nx * s.side * 1.6 * r, s.y0z + s.nz * s.side * 1.6 * r);
    s.Y.pivot.rotation.z = -s.side * TAU * r; s.Y.air.position.y = .25 * Math.sin(r * Math.PI); s.Y.th = -.4; s.Y.rz = 0;
  } },
  { name: 'charge', dur: 1.55, parry: [.35, .8], run(p, s) {
    // both give ground, then rush in, clash in the middle and run on past each other
    const b = ease(p / .3), q = ease((p - .3) / .7), off = .45 * Math.sin(q * Math.PI);
    const ax = s.x0 - s.ux * .8 * b, az = s.z0 - s.uz * .8 * b, bx = s.y0x + s.ux * .8 * b, bz = s.y0z + s.uz * .8 * b;
    at(s.X, lerp(ax, s.y0x + s.ux * .6, q) + s.nx * off, lerp(az, s.y0z + s.uz * .6, q) + s.nz * off);
    at(s.Y, lerp(bx, s.x0 - s.ux * .6, q) - s.nx * off, lerp(bz, s.z0 - s.uz * .6, q) - s.nz * off);
    if (p > .3) { s.X.lockYaw = Math.atan2(s.ux, s.uz); s.Y.lockYaw = Math.atan2(-s.ux, -s.uz); }
    const sw = p < .5 ? -1.2 : -1.6; s.X.th = sw; s.X.rz = p < .55 ? -.4 : 1.1; s.Y.th = sw; s.Y.rz = p < .55 ? .4 : -1.1;
  } },
  { name: 'sweep', dur: 1.25, parry: null, run(p, s) {
    // dropping into a crouch, a full spinning slash at shin height; the other jumps it, tucked, with a full twist in the air
    const k = ease(p); at(s.X, s.x0 + s.ux * .35 * Math.sin(p * Math.PI), s.z0 + s.uz * .35 * Math.sin(p * Math.PI));
    // the arm hangs and swings out, which lays the blade flat a hand above the sand
    s.X.inner.scale.y = 1 - .38 * Math.sin(p * Math.PI); s.X.pivot.rotation.y = TAU * k; s.X.th = -.2; s.X.rz = .95;
    const j = ease((p - .18) / .64); at(s.Y, s.y0x + s.ux * .35 * j, s.y0z + s.uz * .35 * j);
    s.Y.air.position.y = hop(p, .18, .82, 1.3); s.Y.pivot.rotation.y = -TAU * j; s.Y.th = -2.6; s.Y.rz = 0;
  } },
  { name: 'aerial', dur: 1.45, parry: [.38, .64], run(p, s) {
    // both run in and leap at once, the blades meet at the top, and each lands on the other's side with a corkscrew
    const q = ease(p), off = .5 * Math.sin(q * Math.PI), h = hop(p, .22, .86, 1.7);
    at(s.X, lerp(s.x0, s.y0x + s.ux * .4, q) + s.nx * off, lerp(s.z0, s.y0z + s.uz * .4, q) + s.nz * off);
    at(s.Y, lerp(s.y0x, s.x0 - s.ux * .4, q) - s.nx * off, lerp(s.y0z, s.z0 - s.uz * .4, q) - s.nz * off);
    s.X.air.position.y = s.Y.air.position.y = h;
    if (p > .22) { s.X.lockYaw = Math.atan2(s.ux, s.uz); s.Y.lockYaw = Math.atan2(-s.ux, -s.uz); }
    const c = ease((p - .55) / .3); s.X.pivot.rotation.y = TAU * c; s.Y.pivot.rotation.y = -TAU * c;
    s.X.th = p < .55 ? -2.3 : -1.2; s.X.rz = .6; s.Y.th = -1.9; s.Y.rz = -.6;
  } },
  { name: 'handspring', dur: 1.7, parry: null, run(p, s) {
    // two lunging thrusts; the other gets away with two back handsprings, one after the other
    const k = ease(p); at(s.X, s.x0 + s.ux * 1.5 * k, s.z0 + s.uz * 1.5 * k);
    const i = p < .5 ? 0 : 1, f = clamp((p - [.04, .5][i]) / .44), r = ease(f), back = 1.25 * (i + r);
    at(s.Y, s.y0x + s.ux * back, s.y0z + s.uz * back);
    s.Y.air.position.y = .95 * Math.sin(f * Math.PI); s.Y.pivot.rotation.x = -TAU * (i + r); s.Y.th = -.5; s.Y.rz = 0;
    // a thrust: the arm drives forward and the blade points level at the other (a hanging arm already holds it level)
    const l = Math.sin(clamp(p / .5 - i) * Math.PI); s.X.th = -.25 - .5 * l; s.X.rz = [.15, -.15][i];
  } },
  { name: 'orbit', dur: 1.4, parry: [.45, .95], run(p, s) {
    // an aerial cartwheel round the other to their flank and a cut from there; the other turns and parries
    const c = ease(p / .62), a = c * Math.PI / 2, r = lerp(Math.hypot(s.y0x - s.x0, s.y0z - s.z0), 1.6, c);
    at(s.X, s.y0x + (-s.ux * Math.cos(a) + s.nx * s.side * Math.sin(a)) * r, s.y0z + (-s.uz * Math.cos(a) + s.nz * s.side * Math.sin(a)) * r);
    s.X.pivot.rotation.z = s.side * TAU * c; s.X.air.position.y = hop(p, 0, .62, .8);
    s.X.th = p < .62 ? -1.0 : lerp(-2.6, -.9, ease((p - .62) / .3)); s.X.rz = -s.side * .5;
    s.Y.th = -1.5; s.Y.rz = 0;
  } },
];
