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
  along: number;
  arc: number;
}

export interface Elbow {
  upper: Influence;
  lower: Influence;
  centre: Vector3;
  axis: Vector3;
  length: number;
  size: number;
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
      upper, lower: distal, length, size, points: [],
      centre: centre.clone().applyMatrix4(inverse),
      axis: axis.clone().transformDirection(inverse),
    };
    const include = (vertex: Vertex) => {
      if (bend.points.length > 2400) return;
      const low = forearm(vertex);
      if (low + upperArm(vertex) <= .999) return;
      const p = bind(vertex);
      const radial = p.distanceTo(centre) / size;
      if (!(radial < .91)) return;
      let d = Infinity;
      for (const q of edge) d = Math.min(d, p.distanceToSquared(q));
      const distance = Math.sqrt(d) / size;
      const u = p.sub(centre).dot(axis) / size;
      // Interpolate around the outside of the sleeve. Keep the inner
      // arm and the cap inside a hollow sleeve out of the turn.
      const width = p.addScaledVector(axis, -u * size).length() / size;
      const arc = MathUtils.smoothstep(width, .09, .15) * (1 - MathUtils.smoothstep(radial, .55, .91));
      if (!arc && (distance >= .50 || radial >= .70)) return;
      // Carry the fabric around the hinge. Narrow its support down
      // the forearm so the turn does not invert the next row of cloth.
      const fade = radial >= .70 ? 0 : 1 - MathUtils.lerp(
        MathUtils.smoothstep(distance, .24, .46),
        MathUtils.smoothstep(distance, .17, .38),
        MathUtils.smoothstep(u, .06, .16),
      );
      const limit = length * (.24 - .04 * MathUtils.smoothstep(distance, .06, .20));
      const w = MathUtils.clamp(.5 + (u - .04) / 1.10, 0, 1);
      const shift = (w - low) * fade;
      const mobility = MathUtils.smoothstep(Math.abs(u), 0, .10)
        * (1 - MathUtils.smoothstep(radial, .45, .70)) * (1 - MathUtils.smoothstep(distance, .34, .50));
      bend.points.push({ vertex, shift, weight: low + shift, radius: .05 * fade, limit, along: u, arc,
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
      && p.centre.equals(q.centre) && p.axis.equals(q.axis)
      && p.length === q.length && p.size === q.size && p.points.length === q.points.length
      && p.points.every((v, j) => {
        const w = q.points[j];
        return v.vertex.index === w.vertex.index && v.shift === w.shift && v.weight === w.weight && v.radius === w.radius
          && v.along === w.along && v.arc === w.arc && v.side === w.side && v.mobility === w.mobility && v.limit === w.limit;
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
  private readonly lateral = new Vector3();
  private readonly tip = new Vector3();
  private readonly base = new Vector3();
  private readonly shift = new Vector3();
  private sine = 0;
  private cosine = 0;
  private arc = 0;
  private flex = 0;

  pose({ upper, lower, centre, axis, length }: Elbow) {
    const { pivot, across, inward } = this;
    pivot.copy(centre).applyMatrix4(upper.matrix);
    // The bisector points into the crook. Use the perpendicular to
    // separate the two sides. Fade out at either singularity.
    const up = across.copy(axis).transformDirection(upper.matrix).negate();
    const down = this.target.copy(axis).transformDirection(lower.matrix);
    const cosine = up.dot(down);
    this.flex = MathUtils.smoothstep(cosine, -.10, .40) * (1 - MathUtils.smoothstep(cosine, .94, 1));
    // A helper bone can translate independently of the real elbow.
    // Keep the local fold where the transforms no longer share a hinge.
    const mismatch = this.base.copy(centre).applyMatrix4(lower.matrix).distanceTo(pivot) / length;
    this.arc = MathUtils.smoothstep(cosine, -.995, -.965) * (1 - MathUtils.smoothstep(cosine, .94, 1))
      * (1 - MathUtils.smoothstep(mismatch, .01, .06));
    this.sine = Math.sqrt(Math.max(0, (1 + cosine) / 2));
    this.cosine = Math.sqrt(Math.max(0, (1 - cosine) / 2));
    inward.addVectors(down, up).normalize();
    across.subVectors(down, up).normalize();
    this.lateral.crossVectors(inward, across).normalize();
  }

  correct(bend: Elbow, sample: BendSample, rest: Vector3, current: Vector3, skin: Matrix4, move: Vector3) {
    const mix = this.arc * sample.arc;
    if (mix < 1) this.ease(bend, sample, rest, current, skin, move);
    else move.set(0, 0, 0);
    if (mix) move.lerp(this.round(bend, sample, rest), mix);
  }

  // In the bend plane the two arm axes are mirror images about
  // "across". Undo each half turn before blending the twist of the
  // two radial vectors. Otherwise the inside of the tube turns back
  // through itself long before the two bones touch.
  private round(bend: Elbow, sample: BendSample, rest: Vector3) {
    const { along: u, weight, shift } = sample;
    const { upper, lower, length } = bend;
    const { pivot, base, tip, lateral, inward, across, cosine: c, sine: s } = this;
    base.copy(rest).applyMatrix4(upper.matrix).sub(pivot);
    tip.copy(rest).applyMatrix4(lower.matrix).sub(pivot);
    const t = MathUtils.smoothstep(u, -.47, .47);
    const r0 = base.dot(inward) * c + base.dot(across) * s;
    const r1 = tip.dot(inward) * c - tip.dot(across) * s;
    const h0 = base.dot(lateral), h1 = tip.dot(lateral);
    let r = MathUtils.lerp(r0, r1, t), h = MathUtils.lerp(h0, h1, t);
    const radius = Math.sqrt(r * r + h * h);
    const restore = MathUtils.lerp(1, Math.min(2.5, Math.sqrt(r0 * r0 + h0 * h0) / Math.max(1e-10, radius)), .60);
    r *= restore;
    h *= restore;
    // Slow the turn at the inside seam so consecutive rows keep
    // their order even with a strong twist about the forearm axis.
    const v = MathUtils.clamp(u / .47, -1, 1);
    const q = v * (.8 + .2 * v * v);
    const along = c * base.dot(across) - s * base.dot(inward);
    const x = along * q * s + r * (c + .60 * (1 - c) * (1 - q * q));
    const z = along * c - q * r * s;
    // Preserve ordering along the sleeve even in the deepest folds.
    const gap = Math.sign(u) * Math.max(.11 * Math.abs(along), Math.sign(u) * z);
    const posed = base.lerp(tip, weight - shift);
    return this.shift.copy(inward).multiplyScalar(x).addScaledVector(lateral, h)
      .addScaledVector(across, gap).sub(posed).clampLength(0, .28 * length);
  }

  private ease(bend: Elbow, sample: BendSample, rest: Vector3, current: Vector3, skin: Matrix4, move: Vector3) {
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
