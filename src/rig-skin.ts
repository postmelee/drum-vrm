import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Matrix3, Matrix4, Mesh, Quaternion,
  SkinnedMesh, Vector3, type Object3D } from 'three';
import type { VRMHumanoid } from '@pixiv/three-vrm';
import { elbowBends, ElbowFrame, sameBends, type Elbow } from './rig-elbow-fold';
import { ClothFrame, sameTension, sleeveTension, type Tension } from './rig-tension';
import { headLocks, type HairDrape } from './rig-hair';
import { collectLayers, relaxLayer, sameLayers, type LayerField } from './rig-layers';
import { relaxFold, shoulderFolds, type SeamFold, type SeamVertex } from './rig-seam';
import { drawnSkinVertices, skinClassifier } from './body-geometry';

export interface FabricWeight {
  torso: number;
  leftUpper: number;
  rightUpper: number;
  leftLower: number;
  rightLower: number;
}

export type FabricVertex = FabricWeight & SeamVertex;

interface Surface {
  mesh: SkinnedMesh;
  source: BufferGeometry;
  display: BufferGeometry;
  vertices: FabricVertex[];
  rest: Float32Array;
  normals?: Float32Array;
  joints: Map<number, Matrix4>;
  hasMorph: boolean;
  folds: SeamFold[];
  bends: Elbow[];
  drapeCount: number;
  layers?: LayerField;
  hair?: HairDrape;
  tension?: Tension;
  reused?: boolean;
  twin?: { first: Surface; offsets: Uint32Array };
}

export interface FabricField {
  deform(point: Vector3, weights: FabricWeight, turn: Quaternion): void;
}

// Keep the original (including shared glTF position arrays) for direct
// playback, calibration and disposal. Reuse immutable attributes, indices
// and the existing expression bindings even on a first-person duplicate.
function displayCopy(source: BufferGeometry, normals: boolean) {
  const copy = new BufferGeometry();
  copy.name = source.name;
  copy.index = source.index;
  copy.groups = source.groups;
  copy.drawRange = source.drawRange;
  copy.morphAttributes = source.morphAttributes;
  copy.morphTargetsRelative = source.morphTargetsRelative;
  copy.userData = source.userData;
  copy.attributes = { ...source.attributes };
  for (const name of normals ? ['position', 'normal'] : ['position']) {
    const attr = source.getAttribute(name);
    if (!attr) continue;
    const output = new BufferAttribute(new Float32Array(attr.count * 3), 3).setUsage(DynamicDrawUsage);
    for (let i = 0; i < attr.count; i++) output.setXYZ(i, attr.getX(i), attr.getY(i), attr.getZ(i));
    copy.setAttribute(name, output);
  }
  return copy;
}

// A mask can omit a neighbour, a piece of trim or an entire panel. The
// remaining corners may have identical skin weights but different folds.
function sameFold(a: SeamFold, b: SeamFold) {
  return a.vertex.index === b.vertex.index && a.strength === b.strength && a.limit === b.limit
    && a.shifts.length === b.shifts.length
    && a.shifts.every(({ index, weight }, i) => index === b.shifts[i].index && weight === b.shifts[i].weight);
}

// First-person masking can copy a complete skin and remove some triangles.
// Accept a subset only if each corner has the same inputs and was actually
// drawn on the first mesh. A head or expression morph cannot be shared here.
function matchCorners(first: Surface, next: Surface) {
  if (!sameLayers(first.layers, next.layers)) return;
  if (!sameTension(first.tension, next.tension)) return;
  if (!sameBends(first.bends, next.bends)) return;
  if (first.folds.length !== next.folds.length || next.folds.some((f, i) => !sameFold(f, first.folds[i]))) return;
  for (const i of next.joints.keys()) {
    if (first.mesh.skeleton.bones[i] !== next.mesh.skeleton.bones[i] || !first.joints.has(i)) return;
  }
  if (next.normals && !first.normals) return;
  const a = first.source.attributes, b = next.source.attributes;
  const different = (name: string, i: number) => a[name].getX(i) !== b[name].getX(i)
    || a[name].getY(i) !== b[name].getY(i) || a[name].getZ(i) !== b[name].getZ(i);
  const drawn = new Uint8Array(first.rest.length / 3);
  for (const v of first.vertices) for (const i of v.copies) drawn[i] = 1;
  const offsets = new Uint32Array(next.vertices.reduce((n, v) => n + v.copies.length, 0));
  let at = 0;
  for (const v of next.vertices) for (const i of v.copies) {
    if (!drawn[i] || different('position', i) || (next.normals && different('normal', i))) return;
    for (let j = 0; j < 4; j++) {
      if (a.skinIndex.getComponent(i, j) !== b.skinIndex.getComponent(i, j)
        || a.skinWeight.getComponent(i, j) !== b.skinWeight.getComponent(i, j)) return;
    }
    offsets[at++] = 3 * i;
  }
  return { first, offsets };
}

// Use only fresh results from this call. Different mesh transforms or
// inverse binds can separate two otherwise identical views at any pose.
function copyTwin(surface: Surface) {
  if (!surface.twin) return false;
  const { first, offsets } = surface.twin;
  for (const [i, matrix] of surface.joints) if (!matrix.equals(first.joints.get(i)!)) return false;
  for (const name of surface.normals ? ['position', 'normal'] : ['position']) {
    const a = first.display.attributes[name].array, b = surface.display.attributes[name].array;
    for (const k of offsets) {
      b[k] = a[k]; b[k + 1] = a[k + 1]; b[k + 2] = a[k + 2];
    }
  }
  return true;
}

const MAX_VERTICES = 60000;
const MAX_BUFFER_POINTS = 350000;

function prepare(source: Object3D, humanoid: VRMHumanoid, cuffs: boolean, lengths?: number[], springs?: ReadonlySet<Object3D>) {
  const classify = skinClassifier(humanoid), surfaces: Surface[] = [];
  const lower = new WeakMap<Surface, FabricVertex[]>();
  const locks = new Map<SkinnedMesh, { hair: HairDrape; joints: Map<number, Matrix4> }>();
  // Separately bound candidate storage, including rejected head draws.
  let active = 0, budget = 0, headBudget = 0;
  source.traverse(mesh => {
    if (!(mesh instanceof SkinnedMesh) || active > MAX_VERTICES || budget > MAX_BUFFER_POINTS) return;
    const geo: BufferGeometry = mesh.geometry, { position, skinWeight, skinIndex } = geo.attributes;
    if (!position || position.itemSize !== 3 || skinWeight?.itemSize !== 4 || skinIndex?.itemSize !== 4
      || skinWeight.count !== position.count || skinIndex.count !== position.count
      || (geo.morphAttributes.position?.length && !geo.morphTargetsRelative)) return;
    if (position.count > MAX_BUFFER_POINTS) { budget = Infinity; return; }
    const regions = mesh.skeleton.bones.map(classify);
    const shared = new Map<string, FabricVertex>(), pending: FabricVertex[] = [];
    const head: SeamVertex[] = [];
    const vertices: FabricVertex[] = [], joints = new Map<number, Matrix4>();
    for (const index of drawnSkinVertices(mesh)) {
      const v: FabricVertex = { index, copies: [index], joints: [], trunk: 0, clavicle: 0, torso: 0, leftUpper: 0, rightUpper: 0, leftLower: 0, rightLower: 0 };
      let sum = 0;
      for (let j = 0; j < 4; j++) {
        const k = skinIndex.getComponent(index, j), weight = skinWeight.getComponent(index, j);
        if (weight === 0) continue;
        if (!Number.isFinite(weight) || weight < 0 || !Number.isInteger(k) || !mesh.skeleton.bones[k] || !mesh.skeleton.boneInverses[k]) {
          sum = 0; break;
        }
        const matrix = joints.get(k) ?? new Matrix4();
        joints.set(k, matrix);
        v.joints.push({ matrix, weight, bone: k });
        sum += weight;
        switch (regions[k]) {
          // A clavicle carries both the yoke and the sleeve.
          case 'clavicle': v.torso += .65 * weight; v.clavicle += weight; break;
          case 'torso': v.torso += weight; v.trunk += weight; break;
          case 'leftUpperArm': v.leftUpper += weight; break;
          case 'rightUpperArm': v.rightUpper += weight; break;
          case 'leftLowerArm': v.leftLower += weight; break;
          case 'rightLowerArm': v.rightLower += weight; break;
        }
      }
      if (Math.abs(sum - 1) > .00001) continue;
      const forearm = v.leftLower + v.rightLower;
      const passive = v.torso + v.leftUpper + v.rightUpper + (cuffs ? forearm : 0) < .03;
      if (passive && (cuffs || !lengths || Math.max(v.leftUpper + v.leftLower, v.rightUpper + v.rightLower) <= .999)) {
        if (springs?.size && lengths && headBudget <= MAX_BUFFER_POINTS && v.joints.every(j => !regions[j.bone])
          && !geo.morphAttributes.position?.some(p => p.getX(index) || p.getY(index) || p.getZ(index))) {
          head.push(v);
          headBudget++;
        }
        continue;
      }
      // Non-indexed triangle corners often describe one physical point.
      // Keep morphing corners separate and retain each authored normal.
      if (!geo.morphAttributes.position?.some(p => p.getX(index) || p.getY(index) || p.getZ(index))) {
        let key = position.getX(index) + '/' + position.getY(index) + '/' + position.getZ(index);
        for (let k = 0; k < 4; k++) key += '/' + skinIndex.getComponent(index, k) + '/' + skinWeight.getComponent(index, k);
        const previous = shared.get(key);
        if (previous) { previous.copies.push(index); continue; }
        shared.set(key, v);
        if (passive) { pending.push(v); continue; }
      } else if (passive) continue;
      vertices.push(v);
      if (++active > MAX_VERTICES) return;
    }
    if (head.length && springs && headBudget <= MAX_BUFFER_POINTS) {
      const hair = headLocks(mesh, humanoid, springs, head);
      if (hair) locks.set(mesh, { hair, joints });
    }
    if (!vertices.length) return;
    budget += position.count;
    if (budget > MAX_BUFFER_POINTS) return;
    const rotate = cuffs && geo.attributes.normal?.itemSize === 3 && geo.attributes.normal.count === position.count;
    const display = displayCopy(geo, rotate);
    const rest = new Float32Array(display.attributes.position.array);
    const normals = rotate ? new Float32Array(display.attributes.normal.array) : undefined;
    // Every unique point without a position morph has an entry in shared.
    const hasMorph = shared.size !== vertices.length + pending.length;
    const surface: Surface = { mesh, source: geo, display, vertices, joints, rest, normals, hasMorph, folds: [], bends: [], drapeCount: vertices.length };
    if (pending.length) lower.set(surface, pending);
    surfaces.push(surface);
  });
  // Avoid partially moving an outfit if the complete skin cannot be updated.
  if (active > MAX_VERTICES || budget > MAX_BUFFER_POINTS) return [];
  // Narrow the search cheaply. Only the exact checks above permit reuse.
  const seen = new Map<string, Surface>();
  for (const s of surfaces) {
    if (s.hasMorph) continue;
    if (lengths) Object.assign(s, shoulderFolds(s.mesh, humanoid, s.vertices, lengths));
    if (s.layers && lengths) {
      s.bends = elbowBends(s.mesh, s.vertices, lower.get(s) ?? [], lengths);
      active += s.vertices.length - s.drapeCount;
      s.tension = sleeveTension(s.mesh, s.layers, s.bends);
      if (active > MAX_VERTICES) return [];
    }
    const key = [s.mesh.skeleton.bones[0]?.id, s.rest.length, s.vertices[0].index].join('/');
    const first = seen.get(key);
    if (first) s.twin = matchCorners(first, s);
    else seen.set(key, s);
  }
  // Hair is optional. Reserve its buffers only after the complete
  // garment has fitted, and never evict the garment to make room.
  if (!locks.size || headBudget > MAX_BUFFER_POINTS || !surfaces.some(s => s.layers)) return surfaces;
  const clothes = new Map(surfaces.map(s => [s.mesh, s]));
  for (const [mesh, { hair }] of locks) {
    active += hair.count;
    if (!clothes.has(mesh)) budget += mesh.geometry.attributes.position.count;
  }
  if (active > MAX_VERTICES || budget > MAX_BUFFER_POINTS) return surfaces;
  for (const [mesh, { hair, joints }] of locks) {
    const existing = clothes.get(mesh);
    if (existing) existing.hair = hair;
    else {
      const source = mesh.geometry, display = displayCopy(source, false);
      surfaces.push({ mesh, source, display, vertices: [], joints, hair, hasMorph: false,
        rest: new Float32Array(display.attributes.position.array), folds: [], bends: [], drapeCount: 0 });
    }
  }
  return surfaces;
}

function blended(v: SeamVertex, mixed: Matrix4) {
  let skin = v.joints[0].matrix;
  if (v.joints.length > 1) {
    skin = mixed;
    mixed.elements.fill(0);
    for (const { matrix, weight } of v.joints) {
      for (let k = 0; k < 16; k++) mixed.elements[k] += matrix.elements[k] * weight;
    }
    mixed.elements[15] = 1;
  }
  return skin;
}

function bindShift(point: Vector3, skin: Matrix4, inverse: Matrix3) {
  const distanceSq = point.lengthSq();
  if (!Number.isFinite(distanceSq) || distanceSq < 1e-16) return false;
  inverse.setFromMatrix4(skin);
  // Opposite twists can collapse a blended axis. Do not amplify a
  // tiny world correction into a spike in the bind-space buffer.
  const scale = skin.getMaxScaleOnAxis();
  if (scale < 1e-9 || Math.abs(inverse.determinant()) < 1e-4 * scale ** 3) return false;
  const limit = 16 * distanceSq;
  point.applyMatrix3(inverse.invert());
  return point.lengthSq() * scale ** 2 <= limit;
}

/** A reversible position correction after ordinary linear blend skinning.
 * Evaluate in metres and convert only the displacement back into the
 * private bind buffer. Never feed a previous frame into the next solve. */
export class FabricSkin {
  private readonly surfaces: Surface[];
  private readonly cloth = new ClothFrame();
  private readonly crease = new ElbowFrame();
  constructor(root: Object3D, humanoid: VRMHumanoid, cuffs: boolean, lengths?: number[], springs?: ReadonlySet<Object3D>) {
    this.surfaces = prepare(root, humanoid, cuffs, lengths, springs);
  }

  apply(field: FabricField) {
    const frame = new Matrix4(), mixed = new Matrix4(), inverse = new Matrix3();
    const point = new Vector3(), input = new Vector3(), n = new Vector3(), target = new Vector3(), turn = new Quaternion();
    let load = 0;
    for (const surface of this.surfaces) {
      const { mesh, source, display, joints, vertices, rest, normals } = surface;
      mesh.geometry = display;
      const { bones, boneInverses } = mesh.skeleton;
      frame.multiplyMatrices(mesh.matrixWorld, mesh.bindMatrixInverse);
      for (const [i, m] of joints) m.multiplyMatrices(frame, bones[i].matrixWorld).multiply(boneInverses[i]).multiply(mesh.bindMatrix);
      const pos = display.attributes.position, original = source.attributes.position;
      const normal = display.attributes.normal, basis = source.attributes.normal;
      pos.array.set(rest);
      if (normals) normal.array.set(normals);
      pos.needsUpdate = true;
      if (normals) normal.needsUpdate = true;
      surface.reused = copyTwin(surface);
      if (surface.reused) continue;
      const morph = surface.hasMorph && mesh.morphTargetInfluences?.some(w => w !== 0);
      const write = (v: SeamVertex, skin: Matrix4, x: number, y: number, z: number) => {
        if (!bindShift(point, skin, inverse)) return;
        for (const k of v.copies) {
          pos.setXYZ(k, x + point.x, y + point.y, z + point.z);
          if (normals && turn.w !== 1) {
            n.fromBufferAttribute(basis, k).transformDirection(skin).applyQuaternion(turn).applyMatrix3(inverse).normalize();
            normal.setXYZ(k, n.x, n.y, n.z);
          }
        }
      }
      // Extra forearm points only participate in the sleeve correction.
      for (let j = 0; j < surface.drapeCount; j++) {
        const v = vertices[j], i = v.index;
        const x = original.getX(i), y = original.getY(i), z = original.getZ(i);
        const skin = blended(v, mixed);
        if (morph) Mesh.prototype.getVertexPosition.call(mesh, i, input);
        else input.set(x, y, z);
        input.applyMatrix4(skin);
        field.deform(point.copy(input), v, turn.identity());
        point.sub(input);
        if (v.support) {
          v.support.shift.copy(point);
          if (v.support.deferred) continue;
        }
        write(v, skin, x, y, z);
      }
      // Neighbours must all have the current pose before sharing a fold.
      // Eligible upper-body points are below the cuff rotation threshold.
      const amount = surface.layers ? collectLayers(surface.layers) : 0;
      if (surface.layers) {
        load = Math.max(load, amount);
        for (const fold of surface.layers.folds) {
          const v = fold.vertex, skin = blended(v, mixed);
          input.fromBufferAttribute(original, v.index);
          turn.identity();
          relaxLayer(surface.layers, fold, input, skin, point, target, amount);
          write(v, skin, input.x, input.y, input.z);
        }
      }
      for (const fold of surface.folds) {
        const v = fold.vertex;
        input.fromBufferAttribute(original, v.index);
        turn.identity();
        relaxFold(fold, input, point);
        write(v, blended(v, mixed), input.x, input.y, input.z);
      }
      for (const bend of surface.bends) {
        this.crease.pose(bend);
        for (const sample of bend.points) {
          const v = sample.vertex, skin = blended(v, mixed);
          input.fromBufferAttribute(original, v.index);
          target.fromBufferAttribute(pos, v.index);
          this.crease.correct(bend, sample, input, target, skin, point);
          write(v, skin, target.x, target.y, target.z);
        }
      }
      if (surface.tension && amount) {
        const { moving, position } = surface.tension;
        this.cloth.solve(surface.tension,
          (v, dest) => dest.fromBufferAttribute(pos, v.index).applyMatrix4(blended(v, mixed)),
          v => blended(v, mixed), (v, dest) => dest.fromBufferAttribute(original, v.index));
        turn.identity();
        for (const { vertex: v, slot } of moving) {
          const skin = blended(v, mixed);
          target.fromBufferAttribute(pos, v.index);
          point.copy(position[slot]).sub(input.copy(target).applyMatrix4(skin)).multiplyScalar(amount);
          write(v, skin, target.x, target.y, target.z);
        }
      }
    }
    if (!load) return;
    // Measure the finished cloth, irrespective of which primitive was
    // visited first. No hair position participates in the measurement.
    for (const { mesh, hair, display, source } of this.surfaces) {
      if (!hair?.begin(mesh)) continue;
      for (const cloth of this.surfaces) {
        if (!cloth.layers || cloth.reused) continue;
        const pos = cloth.display.attributes.position;
        for (const { vertex } of cloth.layers.samples) {
          input.fromBufferAttribute(pos, vertex.index).applyMatrix4(blended(vertex, mixed));
          hair.sample(input, vertex);
        }
      }
      for (const lock of hair.points) {
        const v = lock.vertex, skin = blended(v, mixed);
        input.fromBufferAttribute(source.attributes.position, v.index);
        hair.offset(lock, point.copy(input).applyMatrix4(skin), load);
        if (!bindShift(point, skin, inverse)) continue;
        target.addVectors(input, point);
        for (const k of v.copies) display.attributes.position.setXYZ(k, target.x, target.y, target.z);
      }
    }
  }

  reset() {
    for (const { mesh, source } of this.surfaces) mesh.geometry = source;
  }

  dispose() {
    this.reset();
    for (const { display } of this.surfaces) display.dispose();
  }
}
