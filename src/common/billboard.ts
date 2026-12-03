// A roadside billboard: a board on two posts with its face drawn on a canvas (title, a big number, a sub line). It stands in the
// scene beside a building, so the totals never hang over the buildings like an HTML sign. The scene places, turns and picks it.
import * as THREE from 'three';

export interface Billboard { g: THREE.Group; board: THREE.Mesh; set(title: string, big: string, sub: string): void; }

const css = (v: string, d: string) => (typeof document !== 'undefined' && getComputedStyle(document.documentElement).getPropertyValue(v).trim()) || d;

/** w, h: the board in metres; post: its height above the ground; edge: the frame colour (CSS); posts: false for a board hung on a wall */
export function makeBillboard(w = 6, h = 2.6, post = 2.2, edge = '#f2c94c', posts = true): Billboard {
  const g = new THREE.Group(), CW = 768, CH = Math.round(CW * h / w), cv = document.createElement('canvas'); cv.width = CW; cv.height = CH;
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const dark = new THREE.MeshStandardMaterial({ color: '#2a2f38', roughness: .7, metalness: .3 });
  // the posts stand behind the back plate (it ends at z -.03), never through the face
  if (posts) for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(.22, post + h * .5, .22), dark); p.position.set(s * w * .34, (post + h * .5) / 2, -.28); p.castShadow = true; g.add(p); }
  const back = new THREE.Mesh(new THREE.BoxGeometry(w + .2, h + .2, .14), dark); back.position.set(0, post + h / 2, -.1); back.castShadow = true; g.add(back);
  const board = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })); board.position.set(0, post + h / 2, -.02); g.add(board);
  const UI = css('--font-ui', 'sans-serif'), MONO = css('--font-mono', 'monospace');
  let key = '', last: [string, string, string] = ['', '', ''];
  const draw = () => { const [title, big, sub] = last, x = cv.getContext('2d')!;
    x.fillStyle = '#12161c'; x.fillRect(0, 0, CW, CH); x.strokeStyle = edge; x.lineWidth = 10; x.strokeRect(5, 5, CW - 10, CH - 10);
    x.textBaseline = 'middle'; x.textAlign = 'left'; const fit = (s: string, max: number) => { while (s.length > 3 && x.measureText(s).width > max) s = s.slice(0, -2) + '…'; return s; };
    x.font = `500 ${Math.round(CH * .12)}px ${MONO}`; x.fillStyle = '#a3a9b4'; x.fillText(fit(title, CW - 70), 34, CH * .2);
    x.font = `800 ${Math.round(CH * .4)}px ${UI}`; x.fillStyle = '#f4f1ea'; x.fillText(fit(big, CW - 70), 30, CH * .53);
    x.font = `500 ${Math.round(CH * .1)}px ${MONO}`; x.fillStyle = '#a3a9b4'; x.fillText(fit(sub, CW - 70), 34, CH * .84);
    tex.needsUpdate = true; };
  document.fonts?.ready.then(() => { if (key) draw(); });
  return { g, board, set(title, big, sub) { const k = title + '|' + big + '|' + sub; if (k === key) return; key = k; last = [title, big, sub]; draw(); } };
}
