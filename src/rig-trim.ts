import { Box3, Vector3 } from 'three';

// Bind coordinates here are in upper-arm lengths. A face may be part
// of the same connected piece as its opposite panel (a turned hem).
export type Panel = { corners: number[]; sleeve: boolean };
type Pair = { a: number[]; b: number[]; mixed: boolean; crossing: boolean };

const REACH = .022;
const THICKNESS = .011;
const LIMIT = .042;
const PASSES = 24;

// Find a separating plane for two triangles. Prefer facing normals on
// crossed layers, where always taking the shortest route can push a
// ribbon back through the jacket on the next triangle. Never choose a
// direction before checking for an existing gap on every other axis.
export class Separator {
  private readonly edges = Array.from({ length: 6 }, () => new Vector3());
  private readonly normal = new Vector3();
  private readonly cross = new Vector3();
  private readonly first = new Vector3();
  private readonly second = new Vector3();
  private readonly move = new Vector3();
  private score = 0;
  private depth = 0;
  private middle = 0;

  private test(axis: Vector3, x: Vector3[], { a, b }: Pair, gap: number) {
    if (axis.lengthSq() < 1e-18) return true;
    axis.normalize();
    const p = x[a[0]].dot(axis), q = x[a[1]].dot(axis), r = x[a[2]].dot(axis);
    const u = x[b[0]].dot(axis), v = x[b[1]].dot(axis), w = x[b[2]].dot(axis);
    const hi = Math.max(p, q, r), lo = Math.min(u, v, w);
    const back = Math.max(u, v, w), front = Math.min(p, q, r);
    if (lo - hi >= gap || front - back >= gap) return false;
    const alignment = axis.dot(this.normal);
    this.offer(axis, 1, hi - lo, (hi + lo) / 2, alignment);
    this.offer(axis, -1, back - front, -(back + front) / 2, -alignment);
    return true;
  }

  private offer(axis: Vector3, sign: number, depth: number, middle: number, alignment: number) {
    const cost = depth / (1 + Math.max(0, alignment));
    if (cost >= this.score) return;
    this.score = cost;
    this.move.copy(axis).multiplyScalar(sign);
    this.depth = depth;
    this.middle = middle;
  }

  measure(x: Vector3[], pair: Pair, gap: number, preference = 0) {
    const { a, b } = pair, e = this.edges;
    for (let i = 0; i < 3; i++) {
      const k = (i + 1) % 3;
      e[i].subVectors(x[a[k]], x[a[i]]);
      e[3 + i].subVectors(x[b[k]], x[b[i]]);
    }
    this.first.crossVectors(e[0], e[1]);
    this.second.crossVectors(e[3], e[4]);
    if (this.first.lengthSq() < 1e-18 || this.second.lengthSq() < 1e-18) return -Infinity;
    this.normal.subVectors(this.first.normalize(), this.second.normalize()).setLength(preference);
    this.score = Infinity;
    if (!this.test(this.first, x, pair, gap) || !this.test(this.second, x, pair, gap)) return -Infinity;
    for (let i = 0; i < 3; i++) for (let j = 3; j < 6; j++) {
      if (!this.test(this.cross.crossVectors(e[i], e[j]), x, pair, gap)) return -Infinity;
    }
    return this.depth;
  }

  displace(x: Vector3[], bind: Vector3[], corners: number[], sign: number, gap: number, limit = LIMIT, source = x) {
    for (const i of corners) {
      const d = sign * (this.middle - source[i].dot(this.move)) + gap / 2;
      if (d > 0) x[i].addScaledVector(this.move, sign * d).sub(bind[i]).clampLength(0, limit).add(bind[i]);
    }
  }
}

// Compute a small reference offset only on a draw with a real crossing.
// Guard the neighbouring, originally clear folds too. Existing stitches
// within one panel are not a request to pull that whole panel apart.
export function trimOffsets(bind: Vector3[], panels: Panel[]) {
  const plane = new Separator();
  const faces = panels.map(({ corners, sleeve }, order) => ({
    corners, sleeve, order, box: new Box3().setFromPoints(corners.map(i => bind[i])),
  })).sort((a, b) => a.box.min.x - b.box.min.x);
  const near = new Set<number>();
  const contacts: (Pair & { order: number })[] = [];
  const box = new Box3();
  let budget = 200000;
  for (let i = 0; i < faces.length; i++) {
    const f = faces[i];
    box.copy(f.box).expandByScalar(REACH);
    for (let j = i + 1; j < faces.length; j++) {
      const g = faces[j];
      if (g.box.min.x > box.max.x) break;
      if (!box.intersectsBox(g.box)) continue;
      if (--budget < 0) return;
      const [a, b] = f.order < g.order ? [f, g] : [g, f];
      if (a.corners.some(u => b.corners.some(v => bind[u].distanceToSquared(bind[v]) < 1e-10))) continue;
      const mixed = a.sleeve !== b.sleeve;
      const pair = { a: a.corners, b: b.corners, mixed, crossing: false, order: a.order * faces.length + b.order };
      const depth = plane.measure(bind, pair, REACH);
      if (depth <= -REACH) continue;
      if (depth > 1e-6) {
        if (!mixed) continue;
        pair.crossing = true;
        for (const k of [...pair.a, ...pair.b]) near.add(k);
      }
      contacts.push(pair);
    }
  }
  if (!near.size) return;
  const pairs = contacts.filter(p => p.mixed || p.a.some(i => near.has(i)) || p.b.some(i => near.has(i)))
    .sort((a, b) => Number(b.mixed) - Number(a.mixed) || a.order - b.order);
  if (pairs.length > 2048) return;

  // Try a little more and a little less room on the still-clear edges.
  // Keep the lower residual, including any new fold on an adjacent face.
  let best = 0, result: Vector3[] | undefined;
  for (const p of pairs) if (p.crossing) best += 4 * (plane.measure(bind, p, 0) + THICKNESS);
  for (const [preference, clearance] of [[8, .6], [3, 1.4]]) {
    const x = bind.map(v => v.clone());
    for (let k = 0; k < PASSES; k++) {
      let worst = 0;
      for (const p of pairs) {
        const gap = THICKNESS * (p.mixed && !p.crossing ? clearance : 1);
        const d = plane.measure(x, p, gap, p.crossing ? preference : 0) + gap;
        if (d <= 0) continue;
        worst = Math.max(worst, d);
        plane.displace(x, bind, p.a, -1, gap);
        plane.displace(x, bind, p.b, 1, gap);
      }
      if (worst < 1e-7) break;
    }
    let score = 0;
    for (const p of pairs) {
      const d = plane.measure(x, p, 0);
      if (d > 0) score += (p.mixed ? 4 : 1) * (d + THICKNESS);
    }
    if (score < best) { result = x; best = score; }
  }
  return result?.map((v, i) => v.sub(bind[i]));
}

// Ease only a returned fold in one sheet. The faces must be one mesh
// edge apart, almost back-to-back and actually crossing. Keeping their
// winding selects the inside of the fold instead of inverting a hem.
export function pleatOffsets(bind: Vector3[], panels: Panel[]) {
  const near = new Map<number, Set<number>>();
  for (const { corners } of panels) for (const i of corners) {
    const set = near.get(i) ?? new Set<number>();
    for (const j of corners) if (j !== i) set.add(j);
    near.set(i, set);
  }
  const plane = new Separator();
  const normal = ([a, b, c]: number[]) => bind[b].clone().sub(bind[a]).cross(bind[c].clone().sub(bind[a])).normalize();
  const faces = panels.map(({ corners, sleeve }) => ({
    corners, sleeve, n: normal(corners), box: new Box3().setFromPoints(corners.map(i => bind[i])),
  })).sort((a, b) => a.box.min.x - b.box.min.x);
  const offsets = bind.map(() => new Vector3());
  const gap = .008, thickness = .004;
  const separated = bind.map(p => p.clone());
  const box = new Box3();
  let budget = 200000;
  for (let i = 0; i < faces.length; i++) {
    const f = faces[i];
    box.copy(f.box).expandByScalar(thickness);
    for (let j = i + 1; j < faces.length; j++) {
      const g = faces[j];
      if (g.box.min.x > box.max.x) break;
      if (f.sleeve !== g.sleeve || !box.intersectsBox(g.box)) continue;
      if (--budget < 0) return;
      const alignment = f.n.dot(g.n);
      if (f.sleeve ? alignment < .66 : alignment > .5) continue;
      const a = f.corners, b = g.corners;
      if (a.some(u => b.some(v => bind[u].distanceToSquared(bind[v]) < 1e-10))) continue;
      const clearance = f.sleeve ? .003 : thickness;
      const d = plane.measure(bind, { a, b, mixed: false, crossing: false }, clearance);
      if (d <= -clearance) continue;
      // Give an already separated pair a little clearance before it bends.
      // Work from the original sheet for all pairs to avoid creeping.
      if (d < -1e-5) {
        plane.displace(separated, bind, a, -1, clearance, thickness, bind);
        plane.displace(separated, bind, b, 1, clearance, thickness, bind);
        continue;
      }
      if (d < 1e-6 || alignment > -.97 || !a.some(u => b.some(v => near.get(u)!.has(v)))) continue;
      const axis = f.n.clone().sub(g.n).normalize();
      const dot = (k: number) => bind[k].dot(axis);
      const hi = Math.max(...a.map(dot)), lo = Math.min(...b.map(dot));
      if (hi - lo > gap) continue;
      const mid = .5 * (hi + lo);
      for (const k of a) offsets[k].addScaledVector(axis, Math.min(0, mid - dot(k) - gap / 2)).clampLength(0, gap);
      for (const k of b) offsets[k].addScaledVector(axis, Math.max(0, mid - dot(k) + gap / 2)).clampLength(0, gap);
    }
  }
  return offsets.map((v, i) => v.add(separated[i].sub(bind[i])));
}
