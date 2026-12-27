import { MathUtils, Vector3, type Matrix4, type SkinnedMesh } from 'three';
import { forEachSkinRange } from './body-geometry';
import type { Influence } from './rig-seam';
import type { FabricVertex as Vertex } from './rig-skin';

interface BendSample {
  vertex: Vertex;
  shift: number;
  weight: number;
  radius: number;
  side: number;
  mobility: number;
  limit: number;
}

export interface Elbow {
  upper: Influence;
  lower: Influence;
  centre: Vector3;
  axis: Vector3;
  length: number;
  points: BendSample[];
}

// A narrow triangle with one rigid forearm corner and two rigid upper
// arm corners can turn inside out on a fast stroke. Carry nearby cloth
// around the bend together, keeping unrelated panels and long cuffs out.
export function elbowBends(mesh: SkinnedMesh, vertices: Vertex[], lower: Vertex[], lengths: number[]) {
  const bends: Elbow[] = [];
  if (!lower.length) return bends;
  const corners = new Map<number, Vertex>();
  for (const v of vertices) {
    if (v.leftUpper > .999 || v.rightUpper > .999) {
      for (const i of v.copies) corners.set(i, v);
    }
  }
  if (corners.size < 2) return bends;
  for (const v of lower) for (const i of v.copies) corners.set(i, v);
  const bind = (v: Vertex) =>
    new Vector3().fromBufferAttribute(mesh.geometry.attributes.position, v.index).applyMatrix4(mesh.bindMatrix);
  const sides = [new Set<Vertex>(), new Set<Vertex>()];
  const add = (tip: Vertex, a: Vertex, b: Vertex) => {
    const side = tip.leftLower > .999 && a.leftUpper > .999 && b.leftUpper > .999 ? 0
      : tip.rightLower > .999 && a.rightUpper > .999 && b.rightUpper > .999 ? 1 : -1;
    if (side < 0 || a === b) return;
    const group = sides[side];
    if (group.size > 96 || (group.has(tip) && group.has(a) && group.has(b))) return;
    const origin = bind(tip);
    if (bind(a).sub(origin).cross(bind(b).sub(origin)).lengthSq() > 0) group.add(tip).add(a).add(b);
  };
  const index = mesh.geometry.index;
  const at = (i: number) => corners.get(index ? index.getX(i) : i);
  forEachSkinRange(mesh, (start, end) => {
    for (let i = start; i + 2 < end; i += 3) {
      const a = at(i), b = at(i + 1), c = at(i + 2);
      if (!a || !b || !c) continue;
      add(a, b, c);
      add(b, c, a);
      add(c, a, b);
    }
  });
  for (const [side, group] of sides.entries()) {
    const length = lengths[side];
    if (!group.size || group.size > 96 || !(length > 0) || !Number.isFinite(length)) continue;
    const forearm = (v: Vertex) => side ? v.rightLower : v.leftLower;
    const upperArm = (v: Vertex) => side ? v.rightUpper : v.leftUpper;
    const anchors = [...group];
    const strongest = (w: (v: Vertex) => number) => anchors.filter(v => w(v) > .999)
      .flatMap(v => v.joints).reduce((a, b) => b.weight > a.weight ? b : a);
    const upper = strongest(upperArm), distal = strongest(forearm);
    const pivot = (i: number) => {
      const inverse = mesh.skeleton.boneInverses[i], det = inverse.determinant();
      if (det && Number.isFinite(det)) return new Vector3().setFromMatrixPosition(inverse.clone().invert());
    };
    const shoulder = pivot(upper.bone), centre = pivot(distal.bone);
    if (!shoulder || !centre) continue;
    const axis = centre.clone().sub(shoulder);
    const size = axis.length();
    if (!(size > 1e-8) || !Number.isFinite(size)) continue;
    axis.divideScalar(size);
    const edge = anchors.map(bind);
    if (!edge.every(q => q.distanceTo(centre) < .50 * size)) continue;
    const inverse = mesh.bindMatrix.clone().invert();
    const bend: Elbow = {
      upper, lower: distal, length, points: [],
      centre: centre.clone().applyMatrix4(inverse),
      axis: axis.clone().transformDirection(inverse),
    };
    const include = (vertex: Vertex) => {
      if (bend.points.length > 2400) return;
      const low = forearm(vertex);
      if (low + upperArm(vertex) <= .999) return;
      const p = bind(vertex);
      const radial = p.distanceTo(centre) / size;
      if (!(radial < .70)) return;
      let d = Infinity;
      for (const q of edge) d = Math.min(d, p.distanceToSquared(q));
      const distance = Math.sqrt(d) / size;
      if (!(distance < .50)) return;
      const u = p.sub(centre).dot(axis) / size;
      // Carry the fabric around the hinge. Narrow its support down
      // the forearm so the turn does not invert the next row of cloth.
      const fade = 1 - MathUtils.lerp(
        MathUtils.smoothstep(distance, .24, .46),
        MathUtils.smoothstep(distance, .17, .38),
        MathUtils.smoothstep(u, .06, .16),
      );
      const limit = length * (.24 - .04 * MathUtils.smoothstep(distance, .06, .20));
      const w = MathUtils.clamp(.5 + (u - .04) / 1.10, 0, 1);
      const shift = (w - low) * fade;
      const mobility = MathUtils.smoothstep(Math.abs(u), 0, .10)
        * (1 - MathUtils.smoothstep(radial, .45, .70)) * (1 - MathUtils.smoothstep(distance, .34, .50));
      bend.points.push({ vertex, shift, weight: low + shift, radius: .05 * fade, limit,
        side: MathUtils.clamp(.25 * u, -.10, .10), mobility });
    };
    vertices.forEach(include);
    const n = bend.points.length;
    lower.forEach(include);
    if (bend.points.length > 2400) continue;
    for (let i = n; i < bend.points.length; i++) vertices.push(bend.points[i].vertex);
    bends.push(bend);
  }
  return bends;
}

export function sameBends(a: Elbow[], b: Elbow[]) {
  return a.length === b.length && a.every((p, i) => {
    const q = b[i];
    return p.upper.bone === q.upper.bone && p.lower.bone === q.lower.bone
      && p.centre.equals(q.centre) && p.axis.equals(q.axis) && p.length === q.length && p.points.length === q.points.length
      && p.points.every((v, j) => {
        const w = q.points[j];
        return v.vertex.index === w.vertex.index && v.shift === w.shift && v.weight === w.weight && v.radius === w.radius
          && v.side === w.side && v.mobility === w.mobility && v.limit === w.limit;
      });
  });
}

// Scratch for a single posed elbow. Evaluate the whole bend from the
// current skin matrices and drape, including after a seek or a camera cut.
export class ElbowFrame {
  private readonly pivot = new Vector3();
  private readonly across = new Vector3();
  private readonly inward = new Vector3();
  private readonly target = new Vector3();
  private flex = 0;

  pose({ upper, lower, centre, axis }: Elbow) {
    const { pivot, across, inward } = this;
    pivot.copy(centre).applyMatrix4(upper.matrix);
    // The bisector points into the crook. Use the perpendicular to
    // separate the two sides. Fade out at either singularity.
    const up = across.copy(axis).transformDirection(upper.matrix).negate();
    const down = this.target.copy(axis).transformDirection(lower.matrix);
    const cosine = up.dot(down);
    this.flex = MathUtils.smoothstep(cosine, -.10, .40) * (1 - MathUtils.smoothstep(cosine, .94, 1));
    inward.addVectors(down, up).normalize();
    across.subVectors(down, up).normalize();
  }

  correct(bend: Elbow, sample: BendSample, rest: Vector3, current: Vector3, skin: Matrix4, move: Vector3) {
    const { upper, lower, length } = bend;
    const { shift, weight, radius, side, mobility, limit } = sample;
    const { target, pivot, across, inward, flex } = this;
    // Move toward a graded blend, restoring part of the radius lost
    // where two rotations compress the same patch of cloth.
    target.copy(rest).applyMatrix4(upper.matrix);
    move.copy(rest).applyMatrix4(lower.matrix).sub(target);
    const reach = target.distanceTo(pivot);
    target.addScaledVector(move, weight).sub(pivot);
    const r = target.length();
    move.multiplyScalar(shift);
    if (r > 1e-8) move.addScaledVector(target, (reach / r - 1) * radius);
    move.clampLength(0, limit);
    if (!flex || !mobility) return;
    // Only the inside of a bent elbow needs room across the fold.
    // Stop at its own side of the plane and share one travel limit.
    target.copy(current).applyMatrix4(skin).add(move).sub(pivot);
    const gap = side - target.dot(across) / length;
    if (side * gap <= 0) return;
    const inner = MathUtils.smoothstep(target.dot(inward) / length, -.10, .18);
    move.addScaledVector(across, length * MathUtils.clamp(gap, -.125, .125) * mobility * flex * inner);
    move.clampLength(0, limit);
  }
}
