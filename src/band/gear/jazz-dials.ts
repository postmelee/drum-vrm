import * as THREE from 'three';
import { Hardware } from './hardware';

// Original centreline glyphs in half-millimetre units. The skirt and face
// share the dial angle, including the two-digit terminal position.
// prettier-ignore
const paths: Record<string, number[][]> = {
  '0':[[1,0],[2,0],[3,1],[3,4],[2,5],[1,5],[0,4],[0,1],[1,0]],
  '1':[[0,3.6],[1.6,5],[1.6,0]],
  '2':[[0,3.9],[1,5],[2,5],[3,4],[3,3.2],[0,0],[3,0]],
  '3':[[0,5],[3,5],[1.2,2.9],[2,2.9],[3,2],[3,1],[2,0],[.9,0],[0,.9]],
  '4':[[2.5,0],[2.5,5],[0,1.7],[3.2,1.7]],
  '5':[[3,5],[0,5],[0,2.6],[1,3],[2,3],[3,2],[3,1],[2,0],[.9,0],[0,.9]],
  '6':[[3,4],[2,5],[1,5],[0,4],[0,1],[1,0],[2,0],[3,1],[3,2],[2,3],[1,3],[0,2]],
  '7':[[0,5],[3,5],[.5,0]],
  '8':[[1,2.5],[0,3.3],[0,4],[1,5],[2,5],[3,4],[3,3.3],[2,2.5],[1,2.5],[0,1.7],[0,1],[1,0],[2,0],[3,1],[3,1.7],[2,2.5]],
  '9':[[0,1],[1,0],[2,0],[3,1],[3,4],[2,5],[1,5],[0,4],[0,3],[1,2],[2,2],[3,3]],
  V:[[0,5],[1.5,0],[3,5]],
  L:[[0,5],[0,0],[3,0]],
  U:[[0,5],[0,1],[.8,0],[2.2,0],[3,1],[3,5]],
  M:[[0,0],[0,5],[1.5,1.5],[3,5],[3,0]],
  E:[[3,5],[0,5],[0,2.5],[2.5,2.5],[0,2.5],[0,0],[3,0]],
  T:[[0,5],[3,5],[1.5,5],[1.5,0]],
  N:[[0,0],[0,5],[3,0],[3,5]],
};

function dialPrint(label: string, turn: number) {
  const p: number[] = [],
    index: number[] = [];
  function mark(text: string, size: number, radius: number, z: number, angle: number) {
    const cos = Math.cos(angle),
      sin = Math.sin(angle);
    for (let i = 0; i < text.length; i++) {
      const path = paths[text[i] === 'O' ? '0' : text[i]];
      const cx = (i * 4.8 - (text.length * 4.8 - 1.8) / 2) * size,
        cy = radius - 2.5 * size;
      for (let j = 1; j < path.length; j++) {
        const [x, y] = path[j - 1],
          [u, v] = path[j];
        const half = 0.32 / Math.hypot(u - x, v - y),
          dx = (u - x) * half,
          dy = (v - y) * half;
        const a = p.length / 3;
        for (const [sx, sy] of [
          [x - dx + dy, y - dy - dx],
          [u + dx + dy, v + dy - dx],
          [u + dx - dy, v + dy + dx],
          [x - dx - dy, y - dy + dx],
        ]) {
          const px = cx + sx * size,
            py = cy + sy * size;
          p.push(cos * px - sin * py, sin * px + cos * py, z);
        }
        index.push(a, a + 1, a + 2, a, a + 2, a + 3);
      }
    }
  }
  mark(label, 0.46, 0, 13.04, turn);
  for (let i = 1; i <= 10; i++) mark(String(i), 0.41, 10.7, 2.25, turn - (Math.PI * (i - 5)) / 5.4);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}
export function leadDials(h: Hardware, z: number, cream: number) {
  for (const [x, y, label, turn] of [
    [32, -82, 'VOLUME', 0.19],
    [-18, -94, 'TONE', -2.62],
  ] as const) {
    h.disc(x, y, z + 0.35, 12, 0.7, 0x705039, 'satin', 36);
    h.disc(x, y, z + 1.36, 12.9, 1.48, cream, 'trim', 42, 12.44);
    const ridges = new THREE.CylinderGeometry(8.37, 9, 10.1, 96).rotateX(Math.PI / 2);
    const p = ridges.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const f = Math.atan2(p.getY(i), p.getX(i));
      if (Math.cos(48 * f) < 0) p.setXY(i, p.getX(i) * 0.96, p.getY(i) * 0.96);
    }
    ridges.computeVertexNormals();
    h.add(ridges.translate(x, y, z + 7.12), cream, 'trim');
    h.disc(x, y, z + 12.43, 8.37, 0.91, cream, 'trim', 42, 7.74);
    h.add(dialPrint(label, turn).translate(x, y, z), 0x584127, 'satin');
  }
}
