import { MathUtils, Matrix3, Vector3, type Matrix4, type SkinnedMesh } from 'three';
import { forEachSkinRange } from './body-geometry';
import type { Influence, SeamVertex } from './rig-seam';
import { pleatOffsets, trimOffsets, type Panel } from './rig-trim';

interface Shoulder {
  shoulder: Vector3;
  size: number;
  length: number;
  pinned?: { vertex: SeamVertex; bind: Vector3 }[];
  points: { vertex: SeamVertex; bind: Vector3; arm: number }[];
}

interface Cell {
  index: number;
  mass: number;
  joints: Map<Matrix4, number>;
}

interface Sample {
  vertex: SeamVertex;
  bind: Vector3;
  distance: number;
  side: number;
  start: number;
  end: number;
}

interface LayerFold {
  vertex: SeamVertex;
  strength: number;
  free: number;
  limit: number;
  sample: Sample;
  joints: { matrix: Matrix4; weight: number }[];
  offset?: Vector3;
}

// Fade out the reference spacing when the sleeve and body move rigidly
// together, including a neutral bind or a rigid turn of the whole rig.
class Hinge {
  constructor(readonly arm: Influence, readonly body: Influence) {}
  amount() {
    const a = this.arm.matrix.elements, b = this.body.matrix.elements;
    let d = 0, scale = 0;
    for (let i = 0; i < 12; i++) {
      if (i % 4 === 3) continue;
      d += (a[i] - b[i]) ** 2;
      scale += a[i] ** 2 + b[i] ** 2;
    }
    return scale ? MathUtils.smoothstep(d / scale, .00005, .0008) : 0;
  }
}

export interface LayerField {
  samples: Sample[];
  indices: Uint32Array;
  weights: Float64Array;
  mass: Float64Array;
  shifts: Float64Array;
  folds: LayerFold[];
  hinges: (Hinge | undefined)[];
  spacing: number;
}

function hinge(side: Shoulder) {
  let arm = 0, torso = 0, sleeve: Influence | undefined, body: Influence | undefined;
  for (const p of side.points) {
    for (const joint of p.vertex.joints) {
      const { weight } = joint;
      if (p.arm * weight > arm) { arm = p.arm * weight; sleeve = joint; }
      if (p.vertex.trunk * weight > torso) { torso = p.vertex.trunk * weight; body = joint; }
    }
  }
  if (sleeve && body) return new Hinge(sleeve, body);
}

// A quadratic B-spline covers three cells on each axis. The same smooth
// weights are used to collect and return motion. Never average positions.
function kernel(x: number) {
  const u = Math.abs(x);
  return u < .5 ? .75 - u * u : .5 * (1.5 - u) ** 2;
}

function deposit(samples: Sample[], spacing: number) {
  const grid = new Map<string, Cell>();
  // At most 27 links per point. Keep the hot loop in two flat arrays.
  const indices = new Uint32Array(samples.length * 27);
  const weights = new Float64Array(indices.length);
  let cursor = 0;
  for (const sample of samples) {
    sample.start = cursor;
    const p = sample.bind.clone().divideScalar(spacing);
    const a = Math.round(p.x), b = Math.round(p.y), c = Math.round(p.z);
    for (let i = a - 1; i <= a + 1; i++) for (let j = b - 1; j <= b + 1; j++) for (let k = c - 1; k <= c + 1; k++) {
      const w = kernel(p.x - i) * kernel(p.y - j) * kernel(p.z - k);
      if (w < 1e-10) continue;
      const key = i + '/' + j + '/' + k;
      let cell = grid.get(key);
      if (!cell) {
        cell = { index: grid.size, mass: 0, joints: new Map() };
        grid.set(key, cell);
      }
      cell.mass += w;
      const { joints } = sample.vertex;
      for (const { matrix, weight } of joints) {
        cell.joints.set(matrix, (cell.joints.get(matrix) ?? 0) + w * (joints.length === 1 ? 1 : weight));
      }
      if (cell.joints.size > 64) return;
      indices[cursor] = cell.index;
      weights[cursor++] = w;
    }
    sample.end = cursor;
  }
  const cells = [...grid.values()];
  const mass = Float64Array.from(cells, c => c.mass);
  return { indices, weights, cells, mass };
}

function panelsOf(mesh: SkinnedMesh, samples: Sample[]) {
  const map = new Map<number, number>();
  samples.forEach(({ distance, vertex }, k) => {
    if (distance < .94) for (const index of vertex.copies) map.set(index, k);
  });
  const index = mesh.geometry.index;
  const at = (i: number) => map.get(index ? index.getX(i) : i);
  const seen = new Set<string>();
  const panels: Panel[][] = [[], [], []];
  forEachSkinRange(mesh, (start, end) => {
    for (let i = start; i + 2 < end; i += 3) {
      const a = at(i), b = at(i + 1), c = at(i + 2);
      if (a === undefined || b === undefined || c === undefined || a === b || a === c || b === c) continue;
      const corners = [a, b, c], key = [...corners].sort((u, v) => u - v).join('/');
      if (seen.has(key)) continue;
      seen.add(key);
      let body = 0, left = 0, right = 0;
      for (const k of corners) {
        const v = samples[k].vertex;
        body += v.trunk + v.clavicle;
        left += v.leftUpper;
        right += v.rightUpper;
      }
      const high = Math.max(body, left, right);
      if (high < 1.45) continue;
      const group = high === body ? 0 : high === left ? 1 : 2;
      panels[group].push({ corners, sleeve: group !== 0 });
    }
  });
  if (panels[0].length < 32 || panels[1].length + panels[2].length < 32) return;
  return panels.flat();
}

export function garmentLayers(mesh: SkinnedMesh, sides: Shoulder[], layered: boolean): LayerField | undefined {
  const det = mesh.bindMatrix.determinant();
  if (!sides.length || !Number.isFinite(det) || det === 0) return;
  const origin = new Vector3();
  let size = 0;
  for (const s of sides) { origin.add(s.shoulder); size += s.size; }
  size /= sides.length;
  origin.divideScalar(sides.length);
  const unique = new Map<SeamVertex, Sample>();
  sides.forEach(({ shoulder, size: length, points }, side) => {
    for (const { vertex, bind } of points) {
      const distance = bind.distanceTo(shoulder) / length;
      const old = unique.get(vertex);
      if (old && old.distance <= distance) continue;
      unique.set(vertex, { vertex, bind: bind.clone().sub(origin).divideScalar(size), distance, side, start: 0, end: 0 });
    }
  });
  const samples = [...unique.values()];
  const panels = panelsOf(mesh, samples);
  if (!panels) return;
  const bind = samples.map(s => s.bind);
  const edges = panels.filter(p => p.sleeve).map(({ corners }) => Math.max(
    ...corners.map((k, i) => bind[k].distanceTo(bind[corners[(i + 1) % 3]])),
  )).sort((a, b) => a - b);

  const pins = layered ? [] : sides.flatMap(s => s.pinned ?? []).map(p => unique.get(p.vertex)!.bind);
  const offsets = layered ? trimOffsets(bind, panels) : pleatOffsets(bind, panels);
  const spacing = layered ? (offsets ? .36 : .29) : MathUtils.clamp(edges[Math.floor(edges.length / 2)], .12, .18);
  const hinges = sides.map(hinge);
  const inverse = new Matrix3().setFromMatrix4(mesh.bindMatrix).invert();
  const grid = deposit(samples, spacing);
  if (!grid) return;
  const { cells, indices, weights, mass } = grid;
  const folds: LayerFold[] = [];
  samples.forEach((sample, i) => {
    const { vertex, side } = sample;
    let distance = Infinity;
    for (const pin of pins) distance = Math.min(distance, sample.bind.distanceToSquared(pin));
    // Most of the pin's influence ends at the stitch. Let the sleeve
    // carry a smaller part farther so the adjacent trim follows as well.
    const near = Math.sqrt(distance);
    const free = MathUtils.lerp(MathUtils.smoothstep(near, 0, .06), MathUtils.smoothstep(near, 0, .16),
      .2 * (vertex.leftUpper + vertex.rightUpper));
    // A lapel carried by the clavicle should keep its profile when
    // the sleeve reaches forward. Leave support at the neck and ribs.
    const d = sample.distance;
    const collar = layered ? 0 : MathUtils.smoothstep(vertex.clavicle, .03, .27)
      * (1 - MathUtils.smoothstep(vertex.leftUpper + vertex.rightUpper, 0, .22))
      * MathUtils.smoothstep(d, .30, .42) * (1 - MathUtils.smoothstep(d, .42, .56));
    const strength = (1 - .9 * collar) * (1 - MathUtils.smoothstep(d, .59, .92));
    vertex.support = { shift: new Vector3(), deferred: strength > 0 };
    if (!strength) return;
    // Bake rotation and translation coefficients once. Only the
    // underarm displacement needs to pass through the grid each pose.
    const blend = new Map<Matrix4, number>();
    // A sewn corner keeps its own drape and rotation. The small gap
    // between its layers follows that rotation as part of the pattern.
    if (free < 1) for (const { matrix, weight } of vertex.joints) {
      blend.set(matrix, (blend.get(matrix) ?? 0) + (1 - free) * (vertex.joints.length === 1 ? 1 : weight));
    }
    for (let k = sample.start; k < sample.end; k++) {
      const cell = cells[indices[k]];
      for (const [m, w] of cell.joints) blend.set(m, (blend.get(m) ?? 0) + free * weights[k] * w / cell.mass);
    }
    const joints = Array.from(blend, ([matrix, weight]) => ({ matrix, weight }));
    const offset = offsets?.[i].lengthSq() ? offsets[i].multiplyScalar(size).applyMatrix3(inverse) : undefined;
    const limit = sides[side].length * (layered ? .34 : .15);
    folds.push({ vertex, strength, free, limit, joints, sample, offset });
  });
  const shifts = new Float64Array(mass.length * 3);
  return { samples, indices, weights, mass, shifts, folds, hinges, spacing };
}

// The vertex checks in matchCorners also compare the underlying skin
// indices and weights. Check all extra inputs, including support-only
// points and any different contacts induced by a camera's draw mask.
export function sameLayers(a?: LayerField, b?: LayerField) {
  if (!a || !b) return a === b;
  if (a.spacing !== b.spacing || a.samples.length !== b.samples.length || a.folds.length !== b.folds.length) return false;
  if (a.hinges.length !== b.hinges.length || a.hinges.some((h, i) =>
    h?.arm.bone !== b.hinges[i]?.arm.bone || h?.body.bone !== b.hinges[i]?.body.bone)) return false;
  return a.samples.every((p, i) => {
    const q = b.samples[i];
    return p.vertex.index === q.vertex.index && p.side === q.side && p.bind.equals(q.bind) && p.distance === q.distance;
  }) && a.folds.every((f, i) => {
    const g = b.folds[i];
    return f.limit === g.limit && f.free === g.free && f.vertex.index === g.vertex.index && f.strength === g.strength
      && (f.offset ? !!g.offset && f.offset.equals(g.offset) : !g.offset);
  });
}

export function collectLayers(field: LayerField) {
  // Both shoulders support a single garment. Keep the spacing when
  // one arm briefly passes through its bind angle during a stroke.
  let amount = 0;
  for (const hinge of field.hinges) if (hinge) amount = Math.max(amount, hinge.amount());
  const { shifts, weights, indices, mass } = field;
  shifts.fill(0);
  for (const { vertex, start, end } of field.samples) {
    const { x, y, z } = vertex.support!.shift;
    for (let k = start; k < end; k++) {
      const j = indices[k] * 3, w = weights[k];
      shifts[j] += x * w;
      shifts[j + 1] += y * w;
      shifts[j + 2] += z * w;
    }
  }
  for (let i = 0; i < mass.length; i++) {
    const j = 3 * i, w = 1 / mass[i];
    shifts[j] *= w;
    shifts[j + 1] *= w;
    shifts[j + 2] *= w;
  }
  return amount;
}

export function relaxLayer(field: LayerField, f: LayerFold, rest: Vector3, skin: Matrix4,
  move: Vector3, target: Vector3, amount: number) {
  const shift = f.vertex.support!.shift;
  target.copy(rest);
  if (f.offset) target.addScaledVector(f.offset, amount);
  const { x, y, z } = target;
  move.copy(rest).applyMatrix4(skin).addScaledVector(shift, f.free).negate();
  for (const { matrix, weight } of f.joints) {
    const m = matrix.elements;
    move.x += weight * (x * m[0] + y * m[4] + z * m[8] + m[12]);
    move.y += weight * (x * m[1] + y * m[5] + z * m[9] + m[13]);
    move.z += weight * (x * m[2] + y * m[6] + z * m[10] + m[14]);
  }
  const { indices, shifts, weights } = field;
  for (let k = f.sample.start; k < f.sample.end; k++) {
    const j = 3 * indices[k], w = weights[k] * f.free;
    move.x += shifts[j] * w;
    move.y += shifts[j + 1] * w;
    move.z += shifts[j + 2] * w;
  }
  move.clampLength(0, f.limit).multiplyScalar(f.strength).add(shift);
}
