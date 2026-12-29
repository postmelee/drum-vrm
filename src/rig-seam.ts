import { Box3, MathUtils, Ray, Vector3, type BufferGeometry, type Matrix4, type Object3D, type SkinnedMesh } from 'three';
import type { VRMHumanoid } from '@pixiv/three-vrm';
import { garmentLayers, type LayerField } from './rig-layers';
import { forEachSkinRange } from './body-geometry';

type Joint = { matrix: Matrix4; weight: number };
export type Influence = Joint & { bone: number };

export interface SeamVertex {
  index: number;
  copies: number[];
  joints: Influence[];
  trunk: number;
  clavicle: number;
  leftUpper: number;
  rightUpper: number;
  support?: { shift: Vector3; deferred: boolean };
}

interface Point {
  vertex: SeamVertex;
  bind: Vector3;
  arm: number;
}

interface Face {
  sleeve: boolean;
  points: Point[];
  box: Box3;
}

// Some FBX meshes reference descendants of the mapped arm bones. Use the
// closest descendant in the same skeleton and its original inverse bind.
function pivot(mesh: SkinnedMesh, node: Object3D | null) {
  if (!node) return;
  let joint = -1, depth = Infinity;
  mesh.skeleton.bones.forEach((bone, i) => {
    let n = 0;
    for (let p: Object3D | null = bone; p && n < depth; p = p.parent, n++) {
      if (p === node) { joint = i; depth = n; break; }
    }
  });
  const inverse = mesh.skeleton.boneInverses[joint];
  if (inverse && inverse.determinant() !== 0) return new Vector3().setFromMatrixPosition(inverse.clone().invert());
}

const MAX_SHIFT = .06;
const MAX_POINTS = 2400;
const MAX_FACES = 2 * MAX_POINTS;

// Exporters can emit the same face twice for a two-sided panel. Count
// unique complete faces, keeping a separate bound on the input stream.
function localFaces(mesh: SkinnedMesh, points: Point[]) {
  const map = new Map<number, Point>();
  for (const p of points) for (const i of p.vertex.copies) map.set(i, p);
  const index = mesh.geometry.index;
  const at = (i: number) => map.get(index ? index.getX(i) : i);
  const faces: Face[] = [];
  const seen = new Set<string>();
  let count = 0;
  forEachSkinRange(mesh, (start, end) => {
    for (let i = start; i + 2 < end; i += 3) {
      const a = at(i), b = at(i + 1), c = at(i + 2);
      if (!a || !b || !c) continue;
      if (++count >= MAX_FACES * 2 || faces.length >= MAX_FACES) return;
      const key = [a.vertex.index, b.vertex.index, c.vertex.index].sort((x, y) => x - y).join('/');
      if (seen.has(key)) continue;
      seen.add(key);
      const sleeve = a.arm + b.arm + c.arm > 1.5;
      faces.push({ sleeve, points: [a, b, c], box: new Box3().setFromPoints([a.bind, b.bind, c.bind]) });
    }
  });
  if (faces.length >= MAX_FACES || count >= 2 * MAX_FACES) return;
  return { faces, repeated: count >= MAX_FACES };
}

// A crossing that joins the sleeve to the jacket needs support from
// both panels. A sparse patch alone cannot safely separate such a draw.
function anchors(faces: Face[], length: number) {
  const panel = new Set<Point>();
  for (const f of faces) if (!f.sleeve) for (const p of f.points) panel.add(p);
  const eps = length * 1e-5;
  const ray = new Ray(), hit = new Vector3();
  const cuts = (u: Point[], v: Point[]) => {
    for (let i = 0; i < 3; i++) {
      const a = u[i].bind, b = u[(i + 1) % 3].bind;
      ray.origin.copy(a);
      ray.direction.subVectors(b, a).normalize();
      if (ray.intersectTriangle(v[0].bind, v[1].bind, v[2].bind, false, hit)
        && hit.distanceTo(a) > eps && hit.distanceTo(a) < a.distanceTo(b) - eps) return true;
    }
    return false;
  };
  const pinned = new Set<Point>();
  faces.sort((a, b) => a.box.min.x - b.box.min.x);
  for (let i = 0; i < faces.length; i++) {
    const a = faces[i];
    for (let j = i + 1; j < faces.length; j++) {
      const b = faces[j];
      if (b.box.min.x > a.box.max.x) break;
      if (!(a.sleeve || b.sleeve) || !a.box.intersectsBox(b.box)) continue;
      if (a.points.some(s => b.points.some(t => s.bind.distanceToSquared(t.bind) < eps * eps))) continue;
      if (!cuts(a.points, b.points) && !cuts(b.points, a.points)) continue;
      // Preserve trim sewn through the sleeve. If it also borders the
      // torso, there is no distinct seam for this correction to follow.
      if (a.sleeve !== b.sleeve) return;
      for (const point of [...a.points, ...b.points]) {
        if (panel.has(point)) return;
        pinned.add(point);
      }
    }
  }
  return [...pinned];
}

export interface SeamFold {
  vertex: SeamVertex;
  strength: number;
  limit: number;
  shifts: { index: number; shift: Vector3; weight: number }[];
  joints: Joint[];
}

function support(v: SeamVertex) {
  return v.support ??= { shift: new Vector3(), deferred: false };
}

function patch(center: Point, points: Point[], radius: number, fade: number, limit: number) {
  const near: { point: Point; distance: number }[] = [];
  for (const point of points) {
    const distance = center.bind.distanceToSquared(point.bind) / (radius * radius);
    if (distance < 1) near.push({ point, distance });
  }
  near.sort((a, b) => a.distance - b.distance);
  near.length = Math.min(near.length, 32);
  let sum = 0, arm = 0;
  for (const { point, distance } of near) {
    const w = (1 - distance) ** 2;
    sum += w;
    arm += point.arm * w;
  }
  const fraction = arm / sum;
  // A collar rides with the clavicle. Keep panels anchored to the ribs
  // from being drawn through the sleeve by a few arm-weighted points.
  const threshold = .05 + .10 * MathUtils.smoothstep(center.vertex.trunk, .7, .9);
  const strength = fade * MathUtils.smoothstep(Math.min(fraction, 1 - fraction), 0, threshold);
  if (near.length < 2 || strength < .00001) return;

  // Transport each neighbour's rotation to the centre before averaging.
  // Combine the matrix coefficients once, including the original centre
  // with a negative sign, so a rigidly moving patch has zero correction.
  const coefficients = new Map<Matrix4, number>();
  const accumulate = (v: SeamVertex, factor: number) => {
    for (const { matrix, weight } of v.joints) {
      const w = v.joints.length === 1 ? 1 : weight;
      coefficients.set(matrix, (coefficients.get(matrix) ?? 0) + factor * w);
    }
  };
  accumulate(center.vertex, -1);
  const shifts = near.map(({ point, distance }) => {
    const weight = (1 - distance) ** 2 / sum;
    accumulate(point.vertex, weight);
    return { index: point.vertex.index, shift: support(point.vertex).shift, weight };
  });
  support(center.vertex).deferred = true;
  const joints = Array.from(coefficients, ([matrix, weight]) => ({ matrix, weight }));
  return { vertex: center.vertex, strength, limit, shifts, joints };
}

export function shoulderFolds(mesh: SkinnedMesh, humanoid: VRMHumanoid, vertices: SeamVertex[], lengths: number[]): { folds: SeamFold[]; layers?: LayerField } {
  const candidates: { shoulder: Vector3; size: number; length: number; points: Point[]; pinned?: Point[] }[] = [];
  let repeated = false;
  const geo: BufferGeometry = mesh.geometry;
  for (const [l, side] of (['left', 'right'] as const).entries()) {
    const shoulder = pivot(mesh, humanoid.getRawBoneNode(`${side}UpperArm`));
    const elbow = pivot(mesh, humanoid.getRawBoneNode(`${side}LowerArm`));
    if (!shoulder || !elbow || !(lengths[l] > 0) || !Number.isFinite(lengths[l])) continue;
    const size = shoulder.distanceTo(elbow);
    if (!(size > 1e-8) || !Number.isFinite(size)) continue;
    const points: Point[] = [];
    for (const v of vertices) {
      const arm = l === 0 ? v.leftUpper : v.rightUpper;
      if (v.trunk + v.clavicle + arm < .94) continue;
      const bind = new Vector3().fromBufferAttribute(geo.attributes.position, v.index).applyMatrix4(mesh.bindMatrix);
      if (bind.distanceToSquared(shoulder) < (1.14 * size) ** 2) points.push({ vertex: v, bind, arm });
    }
    if (!points.some(p => p.arm > .5)) continue;
    // Preserve both panels of a layered garment. Check both sides before
    // registering support, as they may share points across the chest.
    if (points.length > MAX_POINTS) return { folds: [] };
    const local = localFaces(mesh, points);
    if (!local) return { folds: [] };
    repeated ||= local.repeated;
    const pinned = anchors(local.faces, size);
    candidates.push({ shoulder, size, length: lengths[l], points, pinned });
  }

  const folds: SeamFold[] = [];
  const layered = candidates.some(c => !c.pinned);
  const layers = garmentLayers(mesh, candidates, layered);
  if (layers || layered || repeated) return { folds, layers };

  for (const { shoulder, size, length, points, pinned } of candidates) {
    const limit = MAX_SHIFT * length;
    for (const point of points) {
      if (point.vertex.support?.deferred) continue;
      const u = point.bind.distanceTo(shoulder) / size;
      const fade = 1 - MathUtils.smoothstep(u, .61, .88);
      if (!fade) continue;
      // Ease away from the fixed corners over one displacement budget.
      let distance = Infinity;
      for (const pin of pinned!) distance = Math.min(distance, point.bind.distanceToSquared(pin.bind));
      const free = MathUtils.smoothstep(Math.sqrt(distance) / size, 0, MAX_SHIFT);
      if (!free) continue;
      const fold = patch(point, points, .24 * size, fade * free, limit * free);
      if (fold) folds.push(fold);
    }
  }
  return { folds };
}

/** All inputs come from the same pose, before any neighbour is adjusted. */
export function relaxFold(fold: SeamFold, rest: Vector3, move: Vector3) {
  const shift = fold.vertex.support!.shift;
  move.copy(shift).negate();
  for (const n of fold.shifts) move.addScaledVector(n.shift, n.weight);
  const { x, y, z } = rest;
  for (const { matrix, weight } of fold.joints) {
    const m = matrix.elements;
    move.x += weight * (x * m[0] + y * m[4] + z * m[8] + m[12]);
    move.y += weight * (x * m[1] + y * m[5] + z * m[9] + m[13]);
    move.z += weight * (x * m[2] + y * m[6] + z * m[10] + m[14]);
  }
  move.multiplyScalar(fold.strength).clampLength(0, fold.limit).add(shift);
}
