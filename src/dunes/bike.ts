// A hover-bike with its rider, for the herder (herd.ts) and the racers (race.ts): a slim body on a glowing lift pad,
// facing +z, riding a hand above the ground. Scenery: no data.
import * as THREE from 'three';
import { G, mat, part, own } from './models.js';

export interface BikeParts { g: THREE.Group; lean: THREE.Group; pad: THREE.MeshStandardMaterial }
/** color: the bike's paint; rider: the rider's clothes. */
export function hoverBike(color: string, rider: string, helmet = '#e8e2d4'): BikeParts {
  const g = new THREE.Group(), lean = new THREE.Group(); g.add(lean);
  const body = mat(color, { metalness: .4, roughness: .45 }), dark = mat('#3a3631', { roughness: .7 }), pad = own('#9fe8ff', { emissive: '#4fc8ff', emissiveIntensity: 1.1 });
  lean.add(part(G.box, body, .42, .22, 1.7, 0, .42, 0));
  const nose = part(G.cone, body, .2, .5, .2, 0, .42, 1.05); nose.rotation.x = Math.PI / 2; lean.add(nose);
  lean.add(part(G.box, dark, .8, .06, .06, 0, .74, .55, false)); // the bars
  lean.add(part(G.box, dark, .36, .12, .5, 0, .58, -.35, false)); // the seat
  for (const z of [.55, -.6]) lean.add(part(G.cyl, pad, .26, .05, .26, 0, .22, z, false)); // the lift pads
  lean.add(part(G.box, mat(rider, { roughness: .95 }), .3, .5, .2, 0, .98, -.3)); // the rider
  lean.add(part(G.sph, mat('#c99b76'), .1, .1, .1, 0, 1.34, -.2));
  lean.add(part(G.sph, mat(helmet, { roughness: .4 }), .125, .1, .125, 0, 1.4, -.22, false));
  return { g, lean, pad };
}
