import { Box3, MathUtils, Vector3, type SkinnedMesh } from 'three';
import { forEachSkinRange } from './body-geometry';
import { Separator } from './rig-trim';
import type { SeamVertex } from './rig-seam';

const { smoothstep: ramp } = MathUtils;

export interface Strand {
  vertex: SeamVertex;
  bind: Vector3;
  rear: number;
  flank: number;
  spacing?: Vector3;
}

interface Panel {
  corners: number[];
  box: Box3;
  normal: Vector3;
  sheet: number;
  outer: boolean;
  rear: number;
  flank: number;
}

// In a split fan the ends have the same skin influences but do not
// coincide. Open each fan toward its own incident faces, leaving real
// texture seams welded and all other neighbours alone.
function easeEnds(points: Strand[], sheets: number[], neighbours: Set<number>[], shifts: Vector3[]) {
  const order = points.map((_, i) => i).sort((i, j) => points[i].bind.x - points[j].bind.x);
  const close = new Set<number>();
  let budget = 80000;
  for (let i = 0; i < order.length; i++) {
    const a = order[i], p = points[a];
    for (let j = i + 1; j < order.length; j++) {
      const b = order[j], q = points[b];
      if (q.bind.x - p.bind.x > .001) break;
      if (--budget < 0) return;
      const d = p.bind.distanceToSquared(q.bind);
      if (sheets[a] !== sheets[b] || d < 1e-10 || d > 1e-6 || neighbours[a].has(b)) continue;
      const u = p.vertex.joints, v = q.vertex.joints;
      if (u.length !== v.length || u.some((t, k) => t.bone !== v[k].bone || t.weight !== v[k].weight)) continue;
      close.add(a);
      close.add(b);
    }
  }
  for (const i of close) {
    const p = points[i].bind, d = new Vector3();
    let limit = .0006;
    for (const j of neighbours[i]) {
      limit = Math.min(limit, .02 * p.distanceTo(points[j].bind));
      d.add(points[j].bind).sub(p);
    }
    shifts[i].add(d.setLength(limit));
  }
}

// Bind coordinates are in upper-arm lengths in the head frame.
// Classify detached cover locks by connectivity, not by draw name.
export function separateLocks(mesh: SkinnedMesh, points: Strand[], sheets: number[]) {
  if (points.length > 12000 || !points.some(p => p.rear > .5)) return;
  const inner = new Set<number>();
  points.forEach((p, i) => { if (p.bind.z > -.20) inner.add(sheets[i]); });
  const slots = new Map<number, number>();
  points.forEach(({ vertex }, i) => { for (const k of vertex.copies) slots.set(k, i); });
  const neighbours = points.map(() => new Set<number>());
  const index = mesh.geometry.index;
  const at = (i: number) => slots.get(index ? index.getX(i) : i);
  const bind = points.map(p => p.bind), panels: Panel[] = [];
  const seen = new Set<number>();
  const v = new Vector3();
  forEachSkinRange(mesh, (start, end) => {
    for (let i = start; i + 2 < end; i += 3) {
      if (seen.size > 24000) return;
      const a = at(i), b = at(i + 1), c = at(i + 2);
      if (a === undefined || b === undefined || c === undefined || a === b || a === c || b === c) continue;
      const corners = [a, b, c], n = points.length;
      const [l, m, h] = [...corners].sort((a, b) => a - b);
      const code = (l * n + m) * n + h;
      if (seen.has(code)) continue;
      seen.add(code);
      const normal = new Vector3().subVectors(bind[b], bind[a]).cross(v.subVectors(bind[c], bind[a]));
      if (normal.lengthSq() < 1e-18) continue;
      panels.push({
        corners, box: new Box3().setFromPoints([bind[a], bind[b], bind[c]]), normal: normal.normalize(),
        sheet: sheets[a], outer: !inner.has(sheets[a]),
        rear: points[a].rear + points[b].rear + points[c].rear,
        flank: points[a].flank + points[b].flank + points[c].flank,
      });
      neighbours[a].add(b).add(c);
      neighbours[b].add(a).add(c);
      neighbours[c].add(a).add(b);
    }
  });
  if (seen.size > 24000) return;
  panels.sort((a, b) => a.box.min.x - b.box.min.x);
  const plane = new Separator();
  const relaxed = bind.map(v => v.clone());
  // Gate both corrections by a measured crossing of these particular
  // sheets. A second ponytail or a detached fringe can have the same
  // orientation and spring weights as the one that needs clearance.
  const covers = new Set<number>(), splits = new Set<number>();
  let sweep = 2_000_000, budget = 200_000;
  for (let i = 0; i < panels.length; i++) {
    const f = panels[i];
    for (let j = i + 1; j < panels.length; j++) {
      const g = panels[j];
      if (g.box.min.x > f.box.max.x) break;
      if (--sweep < 0) return;
      if (!f.box.intersectsBox(g.box)) continue;
      if (--budget < 0) return;
      const a = f.corners, b = g.corners;
      if (a.some(u => b.some(w => bind[u].distanceToSquared(bind[w]) < 1e-10))) continue;
      const depth = plane.measure(bind, { a, b, mixed: false, crossing: false }, 0);
      if (depth < 1e-6) continue;
      if (f.outer !== g.outer && f.rear > 1 && g.rear > 1) covers.add(f.sheet).add(g.sheet);
      if (!f.outer && !g.outer && f.rear > 1 && g.rear > 1
        && Math.abs(f.flank / f.rear - g.flank / g.rear) > .5) splits.add(f.sheet).add(g.sheet);
      if (depth > .007 || f.normal.dot(g.normal) > -.95
        || !a.some(u => b.some(w => neighbours[u].has(w)))) continue;
      plane.displace(relaxed, bind, a, -1, .0024, .006, bind);
      plane.displace(relaxed, bind, b, 1, .0024, .006, bind);
    }
  }
  const shifts = relaxed.map((p, i) => p.sub(bind[i]));
  easeEnds(points, sheets, neighbours, shifts);
  points.forEach((p, i) => {
    const d = shifts[i], { x, y } = p.bind, z = -p.bind.z, width = Math.abs(x);
    const cover = covers.has(sheets[i]);
    if (!inner.has(sheets[i])) {
      if (cover) {
        // Share the turn along the free end. Concentrating it at
        // the crossing compresses the rows directly behind it.
        d.z -= .062 * (1 - ramp(y, .08, .38)) * (1 - ramp(z, .50, 1.32));
        const root = .025 * ramp(y, .23, .50) * (1 - ramp(y, .535, .72)) * (1 - ramp(z, .66, .85));
        d.z -= root;
        d.y += .33 * root;
      }
    } else {
      if (splits.has(sheets[i]) && p.rear) {
        const side = p.flank / p.rear;
        // Fan out near the split, then tuck the free rim just inside
        // the stationary side lock instead of pushing through it.
        const spread = side * MathUtils.lerp(.044, -.0006, ramp(width, .20, .63));
        const narrow = .060 * (1 - side) * ramp(width, .17, .43);
        d.x += Math.sign(x) * (spread - narrow) * ramp(p.rear, 0, .72);
      }
      // The inner sheet can continue into a stationary seam on the
      // nape. Leave its base in place as the rear locks move apart.
      if (cover) d.z += .055 * ramp(z, .24, .74) * (1 - ramp(y, .57, .75)) * (1 - ramp(width, .52, .69));
    }
    d.multiplyScalar(ramp(y, -1.22, -.82)).clampLength(0, .10);
    if (d.lengthSq()) p.spacing = d;
  });
}
