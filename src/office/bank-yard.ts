// The bank yard: its layout (fences, bays, lanes, the bank's plinth) and the armoured cars' one-way loop round the bank.
// A car comes in at the east gate (bank:in), drives north up the east side, west along the back lane behind the bank to the
// unload stop (STAR), where the guard carries its drives in through the back door. From there it drives on: south down the
// west side and out (bank:out), into a row's in lane (eastbound) to stop east of its bay and reverse in, or into the garage
// door on the bank's back wall. No imports: test/bank-yard.test.js loads the built file on its own.
import type { P2 } from '../common/types.js';

const BKX = 27.4, BKZ = -10, BOX = 15, BIX = BOX + 24.6, LZ = BKZ - 9.5;
export const YARD = {
  BKX, BKZ, BOX, BIX, BFX: BIX + 3.1, BFW: BOX - 2.9, BFZ: 14.75, BBZ: BKZ - 13.8, // bank; out road (west side), in road (east side); fences: east, west, front, back
  AZ: 11.6, BZ: 13.9, BAYZ: 8.2, BAYN: 8, BAYD: 9, BAYW: 2, BAYR: 2.6,                 // row 0's out and in lane, its bays; bays a row, row pitch, bay width, reverse radius from the west
  BAYRE: 1.9, TR: 2.5, LZ,                                                             // reverse radius from the east (the last bay's stop clears the east side), corner radius, back lane
  STAR: [BKX, LZ] as P2, BACKDOOR: [BKX, BKZ - 6] as P2, GARAGE: [BKX - 4.5, BKZ - 6] as P2, // the unload stop, the back door, the garage door
  PLINTH: [BKX - 8.5, BKX + 8.5, BKZ - 6.5, BKZ + 6.5] as [number, number, number, number], // x0, x1, z0, z1
};
const { AZ, BZ, BAYZ, BAYN, BAYD, BAYW, BAYRE, TR, STAR, GARAGE } = YARD;

/** Points on a circle round (cx, cz) from angle a0 to a1 (as roads.ts arc). */
export function arc(cx: number, cz: number, r: number, a0: number, a1: number, n = 10): P2[] {
  return Array.from({ length: n + 1 }, (_, i): P2 => { const t = a0 + (a1 - a0) * i / n; return [cx + r * Math.cos(t), cz + r * Math.sin(t)]; });
}
export const rowOf = (i: number) => Math.floor(i / BAYN), bayX = (i: number) => BOX + 5.6 + (i % BAYN) * BAYW, bayZ = (i: number) => BAYZ - rowOf(i) * BAYD;
export const outZ = (i: number) => AZ - rowOf(i) * BAYD, inZ = (i: number) => BZ - rowOf(i) * BAYD;

// west along the back lane and round the north-west corner onto the west side (ends at (BOX, LZ + TR))
const westCorner = (): P2[] => arc(BOX + TR, LZ + TR, TR, -Math.PI / 2, -Math.PI, 6);
/** bank:in → north up the east side → west along the back lane → the unload stop. */
export const toStar = (): P2[] => [[BIX, BZ], ...arc(BIX - TR, LZ + TR, TR, 0, -Math.PI / 2, 6), STAR];
/** The unload stop → round the north-west corner → south down the west side → bank:out. */
export const starToOut = (): P2[] => [STAR, ...westCorner(), [BOX, AZ]];
/** The unload stop → down the west side → left into bay i's in lane (eastbound) → the stop just east of the bay. */
export const starToBay = (i: number): P2[] => { const z = inZ(i); return [STAR, ...westCorner(), ...arc(BOX + TR, z - TR, TR, Math.PI, Math.PI / 2, 6), [bayX(i) + BAYRE, z]]; };
/** The reverse from the stop east of bay i into the bay (nose south). */
export const bayRevE = (i: number): P2[] => [...arc(bayX(i) + BAYRE, inZ(i) - BAYRE, BAYRE, Math.PI / 2, Math.PI, 6), [bayX(i), bayZ(i)]];
/** The unload stop → west along the back lane → left (south) up to the garage door. */
export const starToGarage = (): P2[] => [STAR, ...arc(GARAGE[0] + TR, LZ + TR, TR, -Math.PI / 2, -Math.PI, 6)];
