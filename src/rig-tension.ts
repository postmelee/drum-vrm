import { MathUtils, Matrix4, Vector3, type SkinnedMesh } from 'three';
import { forEachSkinRange } from './body-geometry';
import type { Elbow } from './rig-elbow-fold';
import type { LayerField } from './rig-layers';
import type { SeamVertex } from './rig-seam';

const { smoothstep: ramp } = MathUtils;

interface Knot {
  vertex: SeamVertex;
  bind: Vector3;
  slot: number;
  panel: number;
  turn: number;
  mount: number;
  give: number;
  limit: number;
  core: number;
}

interface Edge {
  a: number;
  b: number;
  rest: number;
  share: number;
  guard: number;
  minimum: number;
}

interface Badge {
  points: number[];
  base: number[];
  normal: Vector3;
  spacing: number;
  direction: number;
}

export interface Tension {
  knots: Knot[];
  edges: Edge[];
  pulls: Edge[];
  guards: Edge[];
  active: Knot[];
  moving: Knot[];
  badges: Badge[];
  size: number;
  anchors: (SeamVertex | undefined)[];
  position: Vector3[];
  initial: Vector3[];
  delta: Vector3[];
}

// A small appliqué should follow the current surface beneath it. Select
// a backing face once, in the bind. Ignore a pieced seam, an incomplete
// island or a detail already sewn through the shirt.
function backing(knots: Knot[], points: number[], faces: number[][], size: number) {
  if (points.length < 3 || points.length > 32) return;
  const centre = new Vector3();
  for (const i of points) {
    const p = knots[i];
    if (p.vertex.trunk < .99) return;
    centre.add(p.bind);
  }
  centre.divideScalar(points.length);
  if (points.some(i => knots[i].bind.distanceTo(centre) > .06 * size)) return;
  const normal = new Vector3(), v = new Vector3(), w = new Vector3(), d = new Vector3();
  let best: Badge | undefined, nearest = .028 * size;
  for (const base of faces) {
    const [a, b, c] = base;
    if (knots[a].panel === knots[points[0]].panel) continue;
    const origin = knots[a].bind;
    v.subVectors(knots[b].bind, origin);
    w.subVectors(knots[c].bind, origin);
    normal.crossVectors(v, w);
    const area = normal.length();
    if (area < .002 * size * size) continue;
    normal.divideScalar(area);
    d.subVectors(centre, origin);
    const height = normal.dot(d);
    if (Math.abs(height) >= nearest) continue;
    const x = normal.dot(w.crossVectors(d, w)) / area;
    const y = normal.dot(v.cross(d)) / area;
    if (x < 0 || y < 0 || x + y > 1) continue;
    const direction = Math.sign(height);
    let gap = Infinity;
    for (const i of points) gap = Math.min(gap, direction * normal.dot(d.subVectors(knots[i].bind, origin)));
    if (gap < .001 * size) continue;
    nearest = Math.abs(height);
    best = { points, base, direction, spacing: Math.min(.003 * size, .5 * gap), normal: new Vector3() };
  }
  return best;
}

// Only a connected band around a measured elbow participates. Inner
// arm geometry, trim and unrelated pieces can share the same weights.
export function sleeveTension(mesh: SkinnedMesh, field: LayerField, bends: Elbow[]): Tension | undefined {
  if (!bends.length) return;
  const position = mesh.geometry.attributes.position;
  const size = bends.reduce((s, b) => s + b.size, 0) / bends.length;
  const length = bends.reduce((s, b) => s + b.length, 0) / bends.length;
  const scale = length / size;
  if (!(scale > 0 && Number.isFinite(scale))) return;
  const axes = bends.map(b => ({
    size: b.size,
    axis: b.axis.clone().transformDirection(mesh.bindMatrix),
    centre: b.centre.clone().applyMatrix4(mesh.bindMatrix),
  }));
  const free = new Map(field.folds.map(f => [f.vertex, f.free]));
  const anchors: (SeamVertex | undefined)[] = [undefined, undefined];
  const strength = (p: SeamVertex) => Math.max(p.leftUpper, p.rightUpper);
  for (const { vertex: p, free } of field.folds) {
    if (free || strength(p) <= .5) continue;
    const side = p.leftUpper > p.rightUpper ? 0 : 1;
    const old = anchors[side];
    if (!old || strength(p) > strength(old)) anchors[side] = p;
  }
  const arcs = new Map<SeamVertex, number>(bends.flatMap(b => b.points.map(p => [p.vertex, p.arc] as const)));
  const candidates = new Set([...arcs.keys(), ...field.samples.map(s => s.vertex)]);
  const knots: Knot[] = [], slots = new Map<number, number>();
  const hinges = new Set<number>();
  const relative = new Vector3();
  for (const vertex of candidates) {
    const bind = new Vector3().fromBufferAttribute(position, vertex.index).applyMatrix4(mesh.bindMatrix);
    let axis = axes[0];
    for (const a of axes) if (bind.distanceToSquared(a.centre) < bind.distanceToSquared(axis.centre)) axis = a;
    relative.subVectors(bind, axis.centre).divideScalar(axis.size);
    const u = relative.dot(axis.axis);
    if (!(u > -1.19 && u < .74)) continue;
    const radius = relative.addScaledVector(axis.axis, -u).length();
    const arc = arcs.get(vertex) ?? 0;
    const arm = strength(vertex), room = free.get(vertex) ?? 1;
    const seam = (1 - ramp(u, -.59, -.36)) * ramp(u, -1.06, -.79)
      * ramp(radius, .24, .35) * ramp(arm, .10, .28);
    const fold = arc * (.08 + .92 * ramp(Math.abs(u), .09, .29)) * (1 - ramp(u, .57, .71));
    // Keep the two sides of the underarm fold apart. In the band
    // where the sleeve gives way to the torso, both pulls can point
    // across the fold even when each edge is getting shorter.
    const blend = ramp(arm, .18, .34) * (1 - ramp(arm, .42, .82));
    const turn = Math.max(seam * (.35 + .65 * ramp(arm, .25, .58)), fold) * room;
    const edge = ramp(radius, .20, .33) * (1 - ramp(u, -.65, -.38)) * ramp(u, -1.19, -.94);
    // The inner rows shorten on a real fold. Give the rigidly weighted
    // upper band more room to move than the narrower forearm cap.
    const core = arc * (1 - ramp(Math.abs(u), .12, .32)) * (1 - .25 * ramp(u, -.05, .07));
    const give = room * Math.max(core, room < 1 ? 1 : edge * (1 - .8 * blend));
    const slot = knots.length;
    if (arc && Math.abs(u) < .05) hinges.add(slot);
    for (const i of vertex.copies) slots.set(i, slot);
    knots.push({ vertex, bind, slot, panel: slot, core, turn, give, limit: .07 * length * turn,
      mount: arm > .5 ? (1 - room) ** .81 : 0 });
  }
  if (!hinges.size || knots.length > 6400) return;

  const root = (i: number) => {
    while (knots[i].panel !== i) {
      knots[i].panel = knots[knots[i].panel].panel;
      i = knots[i].panel;
    }
    return i;
  };
  const faces: number[][] = [], boundary = new Set<number>();
  const index = mesh.geometry.index;
  const at = (i: number) => slots.get(index ? index.getX(i) : i) ?? -1;
  let count = 0;
  forEachSkinRange(mesh, (start, end) => {
    for (let i = start; i + 2 < end; i += 3) {
      const a = at(i), b = at(i + 1), c = at(i + 2);
      if (a < 0 || b < 0 || c < 0) {
        if (a >= 0) boundary.add(a);
        if (b >= 0) boundary.add(b);
        if (c >= 0) boundary.add(c);
        continue;
      }
      if (++count > 24_000) return;
      if (a === b || b === c || c === a) continue;
      const k = root(a);
      knots[root(b)].panel = k;
      knots[root(c)].panel = k;
      faces.push([a, b, c]);
    }
  });
  if (count > 24_000) return;
  const main = new Set(Array.from(hinges, root));
  const open = new Set(Array.from(boundary, root));
  const islands = new Map<number, number[]>();
  for (const p of knots) {
    const panel = p.panel = root(p.slot);
    if (main.has(panel)) continue;
    p.give = p.turn = 0;
    if (open.has(panel)) continue;
    const points = islands.get(panel) ?? [];
    points.push(p.slot);
    islands.set(panel, points);
  }
  const sheet = faces.filter(f => main.has(knots[f[0]].panel));
  const badges: Badge[] = [];
  if (sheet.length * islands.size <= 200_000) for (const points of islands.values()) {
    const badge = backing(knots, points, sheet, size);
    if (badge) {
      badge.spacing *= scale;
      badges.push(badge);
    }
  }

  const mass = new Float64Array(knots.length);
  const edges: Edge[] = [];
  const done = new Set<number>();
  for (const f of sheet) for (let k = 0; k < 3; k++) {
    const a = Math.min(f[k], f[(k + 1) % 3]), b = Math.max(f[k], f[(k + 1) % 3]);
    const u = knots[a], v = knots[b];
    if (!(u.turn || u.give || v.turn || v.give)) continue;
    const key = a * knots.length + b;
    if (done.has(key)) continue;
    done.add(key);
    const span = u.bind.distanceTo(v.bind) / size;
    if (!(span > .01 && Number.isFinite(span))) continue;
    const share = (span / .1) ** -1.25;
    mass[a] += share;
    mass[b] += share;
    edges.push({ a, b, rest: span * length, share, guard: Math.sqrt(.1 / span),
      minimum: (u.core || v.core ? .32 : .4) * span * length });
  }
  if (!edges.length || edges.length > 9600) return;
  const mobile = new Set(badges.flatMap(b => b.points));
  const used = new Set(badges.flatMap(b => b.base));
  for (const p of knots) {
    if (mass[p.slot]) p.turn /= mass[p.slot];
    else p.turn = p.give = 0;
    if (p.turn || p.give || p.mount) mobile.add(p.slot);
  }
  const pulls = edges.filter(({ a, b }) => knots[a].turn || knots[b].turn);
  const guards = edges.filter(({ a, b }) => knots[a].give || knots[b].give);
  const moving = knots.filter(p => mobile.has(p.slot));
  const active = knots.filter(p => mobile.has(p.slot) || used.has(p.slot) || mass[p.slot]);
  const scratch = () => knots.map(() => new Vector3());
  return { knots, edges, pulls, guards, active, moving, size: length, badges, anchors,
    position: scratch(), initial: scratch(), delta: scratch() };
}

export function sameTension(a?: Tension, b?: Tension) {
  if (!a || !b) return a === b;
  return a.size === b.size && a.knots.length === b.knots.length
    && a.edges.length === b.edges.length && a.badges.length === b.badges.length
    && a.anchors.every((v, i) => v?.index === b.anchors[i]?.index)
    && a.knots.every(({ vertex, turn, give, mount, limit }, i) => vertex.index === b.knots[i].vertex.index
      && limit === b.knots[i].limit && turn === b.knots[i].turn && give === b.knots[i].give && mount === b.knots[i].mount)
    && a.edges.every((e, i) => {
      const other = b.edges[i];
      return e.a === other.a && e.b === other.b && e.rest === other.rest && e.minimum === other.minimum
        && e.share === other.share && e.guard === other.guard;
    })
    && a.badges.every(({ points, base, direction, spacing }, i) => {
      const other = b.badges[i];
      return other.direction === direction && other.spacing === spacing && points.length === other.points.length
        && points.every((v, j) => v === other.points[j]) && base.every((v, j) => v === other.base[j]);
    });
}

// The first sweeps share corrections simultaneously. Let short edges
// carry more of the pull. Reversing the last sweeps distributes any
// remaining strain over the transition to the shoulder.
export class ClothFrame {
  private readonly first = new Vector3();
  private readonly second = new Vector3();
  private readonly mounts = [new Matrix4(), new Matrix4()];

  private tension(field: Tension) {
    const { position: p, initial, delta, moving, pulls } = field;
    const d = this.first;
    for (let j = 0; j < 6; j++) {
      for (const d of delta) d.set(0, 0, 0);
      for (const { a, b, rest, share } of pulls) {
        const length = d.subVectors(p[b], p[a]).length();
        if (length < 1e-10 || (length <= 1.1 * rest && length >= .8 * rest)) continue;
        const force = length > rest ? 1.55 * (1 - 1.1 * rest / length) : .4 * (1 - .8 * rest / length);
        d.multiplyScalar(force * share);
        delta[a].add(d);
        delta[b].sub(d);
      }
      for (const { slot: i, turn, limit } of moving) if (turn) {
        p[i].addScaledVector(delta[i], turn).sub(initial[i]).multiplyScalar(.97)
          .clampLength(0, limit).add(initial[i]);
      }
    }
  }

  private guard(field: Tension) {
    const { position: p, initial, knots, moving, guards, size } = field;
    const d = this.first;
    for (const { slot: i, give } of moving) if (give) initial[i].copy(p[i]);
    for (let j = 0; j < 4; j++) {
      for (let k = 0; k < guards.length; k++) {
        const { a, b, rest, guard, minimum } = guards[j % 2 ? guards.length - 1 - k : k];
        const length = d.subVectors(p[b], p[a]).length();
        if (length < 1e-10 || (length <= 1.6 * rest && length >= minimum)) continue;
        const force = length > rest ? .65 * (1 - 1.6 * rest / length) : .55 * (1 - minimum / length);
        d.multiplyScalar(.5 * guard * force);
        p[a].addScaledVector(d, knots[a].give);
        p[b].addScaledVector(d, -knots[b].give);
      }
      for (const { slot: i, give } of moving) if (give) {
        p[i].sub(initial[i]).clampLength(0, .022 * size * give).add(initial[i]);
      }
    }
  }

  solve(field: Tension, load: (v: SeamVertex, p: Vector3) => void,
    blend: (v: SeamVertex) => Matrix4, rest: (v: SeamVertex, p: Vector3) => void) {
    const { active, moving, position, initial, anchors } = field;
    for (const { slot: i, vertex } of active) {
      load(vertex, position[i]);
      initial[i].copy(position[i]);
    }
    this.tension(field);
    // The two sides of a sewn buckle can have different skin weights.
    // Keep the join on the strongest sleeve transform, then fade along
    // the neighbouring panel using the original stitch influence.
    for (const [s, anchor] of anchors.entries()) if (anchor) this.mounts[s].copy(blend(anchor));
    for (const { slot: i, vertex, mount } of moving) {
      const s = vertex.leftUpper > vertex.rightUpper ? 0 : 1;
      if (mount && anchors[s]) {
        rest(vertex, this.first);
        this.first.applyMatrix4(this.mounts[s]).sub(position[i]).clampLength(0, .08 * field.size);
        position[i].addScaledVector(this.first, mount);
      }
    }
    this.guard(field);
    for (const { points, base, spacing, direction, normal } of field.badges) {
      const [a, b, c] = base;
      normal.crossVectors(this.first.subVectors(position[b], position[a]), this.second.subVectors(position[c], position[a]));
      if (normal.lengthSq() < 1e-16) continue;
      normal.normalize().multiplyScalar(direction);
      let gap = Infinity;
      for (const i of points) gap = Math.min(gap, normal.dot(this.first.subVectors(position[i], position[a])));
      const shift = MathUtils.clamp(spacing - gap, 0, .018 * field.size);
      if (shift) for (const i of points) position[i].addScaledVector(normal, shift);
    }
  }
}
