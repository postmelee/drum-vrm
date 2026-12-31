import { ExtrudeGeometry, Mesh, MeshStandardMaterial, Shape, Vector3 } from 'three';
import type { Surfaces } from '../skin-fit';

export const thickness = 0.001;
const outline = new Shape();
outline.moveTo(0, 0);
outline.quadraticCurveTo(-0.022, 0.02, -0.012, 0.026);
outline.quadraticCurveTo(0.007, 0.034, 0.013, 0.025);
outline.quadraticCurveTo(0.015, 0.018, 0, 0);

export function plectrum() {
  const geometry = new ExtrudeGeometry(outline, { depth: thickness, bevelEnabled: false });
  // Keep the 1 mm edge readable against pale fingertips and a light pickguard.
  const face = new MeshStandardMaterial({ color: 0xffa734, roughness: 0.33 });
  const rim = new MeshStandardMaterial({ color: 0xa9490c, roughness: 0.42 });
  return new Mesh(geometry, [face, rim]);
}

// The two faces lie in XY, with the tip at the origin. Use the same
// clockwise contour as the mesh. A pad can miss a small pick even when
// its joint reaches the computed bearing at the centre of the blade.
const points = outline.getPoints(12);
const edges = points.slice(1).map((b, i) => {
  const a = points[i], x = b.y - a.y, y = a.x - b.x;
  return { x, y, constant: a.x * x + a.y * y };
});

// Clip projected skin triangles against the blade. Distance to its face
// varies linearly over the remaining polygon, so test just the vertices.
export function bladeContact() {
  const slots = () => Array.from({ length: edges.length + 3 }, () => new Vector3());
  let a = slots(), b = slots();
  const point = new Vector3();
  return (faces: Surfaces[number], side: 'thumb' | 'index') => {
    let gap = Infinity, exposed = Infinity;
    const top = side === 'thumb';
    for (const [u, v, w] of faces) {
      if (Math.min(u.y, v.y, w.y) > 0.032 || Math.max(u.y, v.y, w.y) < 0 ||
          Math.min(u.x, v.x, w.x) > 0.016 || Math.max(u.x, v.x, w.x) < -0.016) continue;
      a[0].copy(u);
      a[1].copy(v);
      a[2].copy(w);
      let n = 3;
      for (const { x, y, constant } of edges) {
        let prev = a[n - 1];
        let last = x * prev.x + y * prev.y - constant;
        let size = 0;
        for (let j = 0; j < n; j++) {
          const p = a[j];
          const d = x * p.x + y * p.y - constant;
          if ((d < 0) !== (last < 0)) b[size++].lerpVectors(prev, p, last / (last - d));
          if (d >= 0) b[size++].copy(p);
          prev = p;
          last = d;
        }
        n = size;
        if (!n) break;
        const swap = a;
        a = b;
        b = swap;
      }
      for (let j = 0; j < n; j++) {
        const p = a[j];
        const distance = top ? -p.z : p.z - thickness;
        exposed = Math.min(exposed, p.y);
        if (distance < gap) {
          gap = distance;
          point.copy(p);
        }
      }
    }
    return { gap, exposed, point: Number.isFinite(gap) ? point.clone() : undefined };
  };
}
