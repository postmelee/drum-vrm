import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Matrix3, Matrix4, Mesh, Quaternion,
  SkinnedMesh, Vector3, type Object3D } from 'three';
import type { VRMHumanoid } from '@pixiv/three-vrm';
import { drawnSkinVertices, skinClassifier } from './body-geometry';

export interface FabricWeight {
  torso: number;
  leftUpper: number;
  rightUpper: number;
  leftLower: number;
  rightLower: number;
}

interface Vertex extends FabricWeight {
  index: number;
  copies: number[];
  joints: { matrix: Matrix4; weight: number }[];
}

interface Surface {
  mesh: SkinnedMesh;
  source: BufferGeometry;
  display: BufferGeometry;
  vertices: Vertex[];
  rest: Float32Array;
  normals?: Float32Array;
  joints: Map<number, Matrix4>;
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

const MAX_VERTICES = 60000;
const MAX_BUFFER_POINTS = 350000;

function prepare(source: Object3D, humanoid: VRMHumanoid, cuffs: boolean) {
  const classify = skinClassifier(humanoid), surfaces: Surface[] = [];
  let active = 0, budget = 0;
  source.traverse(mesh => {
    if (!(mesh instanceof SkinnedMesh) || active > MAX_VERTICES || budget > MAX_BUFFER_POINTS) return;
    const geo: BufferGeometry = mesh.geometry, { position, skinWeight, skinIndex } = geo.attributes;
    if (!position || position.itemSize !== 3 || skinWeight?.itemSize !== 4 || skinIndex?.itemSize !== 4
      || skinWeight.count !== position.count || skinIndex.count !== position.count
      || (geo.morphAttributes.position?.length && !geo.morphTargetsRelative)) return;
    if (position.count > MAX_BUFFER_POINTS) { budget = Infinity; return; }
    const regions = mesh.skeleton.bones.map(classify);
    const shared = new Map<string, Vertex>();
    const vertices: Vertex[] = [], joints = new Map<number, Matrix4>();
    for (const index of drawnSkinVertices(mesh)) {
      const v: Vertex = { index, copies: [index], joints: [], torso: 0, leftUpper: 0, rightUpper: 0, leftLower: 0, rightLower: 0 };
      let sum = 0;
      for (let j = 0; j < 4; j++) {
        const k = skinIndex.getComponent(index, j), weight = skinWeight.getComponent(index, j);
        if (weight === 0) continue;
        if (!Number.isFinite(weight) || weight < 0 || !Number.isInteger(k) || !mesh.skeleton.bones[k] || !mesh.skeleton.boneInverses[k]) {
          sum = 0; break;
        }
        const matrix = joints.get(k) ?? new Matrix4();
        joints.set(k, matrix);
        v.joints.push({ matrix, weight });
        sum += weight;
        switch (regions[k]) {
          // A clavicle carries both the yoke and the sleeve.
          case 'clavicle': v.torso += .65 * weight; break;
          case 'torso': v.torso += weight; break;
          case 'leftUpperArm': v.leftUpper += weight; break;
          case 'rightUpperArm': v.rightUpper += weight; break;
          case 'leftLowerArm': v.leftLower += weight; break;
          case 'rightLowerArm': v.rightLower += weight; break;
        }
      }
      if (Math.abs(sum - 1) > .00001 || v.torso + v.leftUpper + v.rightUpper + (cuffs ? v.leftLower + v.rightLower : 0) < .03) continue;
      // Non-indexed triangle corners often describe one physical point.
      // Keep morphing corners separate and retain each authored normal.
      if (!geo.morphAttributes.position?.some(p => p.getX(index) || p.getY(index) || p.getZ(index))) {
        let key = position.getX(index) + '/' + position.getY(index) + '/' + position.getZ(index);
        for (let k = 0; k < 4; k++) key += '/' + skinIndex.getComponent(index, k) + '/' + skinWeight.getComponent(index, k);
        const previous = shared.get(key);
        if (previous) { previous.copies.push(index); continue; }
        shared.set(key, v);
      }
      vertices.push(v);
      if (++active > MAX_VERTICES) return;
    }
    if (!vertices.length) return;
    budget += position.count;
    if (budget > MAX_BUFFER_POINTS) return;
    const rotate = cuffs && geo.attributes.normal?.itemSize === 3 && geo.attributes.normal.count === position.count;
    const display = displayCopy(geo, rotate);
    const rest = new Float32Array(display.attributes.position.array);
    const normals = rotate ? new Float32Array(display.attributes.normal.array) : undefined;
    surfaces.push({ mesh, source: geo, display, vertices, joints, rest, normals });
  });
  // Avoid partially moving an outfit if the complete skin cannot be updated.
  if (active > MAX_VERTICES || budget > MAX_BUFFER_POINTS) return [];
  return surfaces;
}

/** A reversible position correction after ordinary linear blend skinning.
 * Evaluate in metres and convert only the displacement back into the
 * private bind buffer. Never feed a previous frame into the next solve. */
export class FabricSkin {
  private readonly surfaces: Surface[];
  constructor(root: Object3D, humanoid: VRMHumanoid, cuffs: boolean) {
    this.surfaces = prepare(root, humanoid, cuffs);
  }

  apply(field: FabricField) {
    const frame = new Matrix4(), mixed = new Matrix4(), inverse = new Matrix3();
    const point = new Vector3(), input = new Vector3(), n = new Vector3(), turn = new Quaternion();
    for (const { mesh, source, display, joints, vertices, rest, normals } of this.surfaces) {
      mesh.geometry = display;
      const { bones, boneInverses } = mesh.skeleton;
      frame.multiplyMatrices(mesh.matrixWorld, mesh.bindMatrixInverse);
      for (const [i, m] of joints) m.multiplyMatrices(frame, bones[i].matrixWorld).multiply(boneInverses[i]).multiply(mesh.bindMatrix);
      const pos = display.attributes.position, original = source.attributes.position;
      const normal = display.attributes.normal, basis = source.attributes.normal;
      pos.array.set(rest);
      if (normals) normal.array.set(normals);
      const morph = mesh.morphTargetInfluences?.some(w => w !== 0);
      for (const v of vertices) {
        const i = v.index;
        const x = original.getX(i), y = original.getY(i), z = original.getZ(i);
        let skin = v.joints[0].matrix;
        if (v.joints.length > 1) {
          skin = mixed;
          mixed.elements.fill(0);
          for (const { matrix, weight } of v.joints) {
            for (let k = 0; k < 16; k++) mixed.elements[k] += matrix.elements[k] * weight;
          }
          mixed.elements[15] = 1;
        }
        if (morph) Mesh.prototype.getVertexPosition.call(mesh, i, input);
        else input.set(x, y, z);
        input.applyMatrix4(skin);
        field.deform(point.copy(input), v, turn.identity());
        point.sub(input);
        const distanceSq = point.lengthSq();
        if (!Number.isFinite(distanceSq) || distanceSq < 1e-16) continue;
        inverse.setFromMatrix4(skin);
        // Opposite twists can collapse a blended axis. Do not amplify a
        // tiny world correction into a spike in the bind-space buffer.
        const scale = skin.getMaxScaleOnAxis();
        if (scale < 1e-9 || Math.abs(inverse.determinant()) < 1e-4 * scale ** 3) continue;
        const limit = 16 * distanceSq;
        point.applyMatrix3(inverse.invert());
        if (!(point.lengthSq() * scale ** 2 <= limit)) continue;
        for (const k of v.copies) {
          pos.setXYZ(k, x + point.x, y + point.y, z + point.z);
          if (normals && turn.w !== 1) {
            n.fromBufferAttribute(basis, k).transformDirection(skin).applyQuaternion(turn).applyMatrix3(inverse).normalize();
            normal.setXYZ(k, n.x, n.y, n.z);
          }
        }
      }
      pos.needsUpdate = true;
      if (normals) normal.needsUpdate = true;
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
