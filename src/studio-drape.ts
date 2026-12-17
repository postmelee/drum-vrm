import * as THREE from 'three';
import { createRestRigPose, legacyPositionToNative, type NormalizedHumanoidRigAdapter } from './rig-humanoid';

interface Turn {
  node: THREE.Object3D;
  rotation: THREE.Matrix4;
  before: THREE.Matrix4;
  auto: boolean;
}

/** Apply the same temporary accessory pose to color and shadow rendering.
 * Some VRM spring bones have automatic local updates disabled. Leave their
 * authored quaternions, inverse bind matrices and physics state untouched. */
export class SeatDrape {
  constructor(private readonly turns: Turn[]) {}

  apply() {
    for (const entry of this.turns) {
      const { node, rotation, before } = entry;
      entry.auto = node.matrixAutoUpdate;
      node.matrixAutoUpdate = false;
      before.copy(node.matrix);
      node.matrix.premultiply(rotation).copyPosition(before);
      node.matrixWorldNeedsUpdate = true;
    }
  }

  restore() {
    for (const { node, before, auto } of this.turns) {
      node.matrix.copy(before);
      node.matrixAutoUpdate = auto;
      node.updateMatrixWorld(true);
    }
  }
}

/** Inspect bind geometry once per seated calibration. Only unassigned bones
 * hanging from the pelvis can move. A helper above a human joint must
 * remain fixed, but its other children can carry a garment. */
export function fitSeatDrape(model: NormalizedHumanoidRigAdapter, cushion: THREE.Vector3, radius: number, depth: number) {
  const { humanoid } = model;
  const hips = humanoid.getRawBoneNode('hips');
  if (!hips) return;
  const human = new Set(Object.values(humanoid.rawHumanBones).map(bone => bone.node));
  const helpers = new Set<THREE.Object3D>();
  for (const node of human) {
    if (node === hips) continue;
    for (let p = node.parent; p && !human.has(p); p = p.parent) helpers.add(p);
  }
  const children: THREE.Bone[] = [];
  function collect(parent: THREE.Object3D) {
    for (const node of parent.children) {
      if (human.has(node)) continue;
      if (helpers.has(node) || !(node instanceof THREE.Bone)) collect(node);
      else children.push(node);
    }
  }
  collect(hips);
  const pelvis = hips.getWorldPosition(new THREE.Vector3());
  // Fit to the calibrated pelvis, even if the first Studio frame was sought.
  const seat = cushion.clone().add(pelvis).sub(new THREE.Vector3(...legacyPositionToNative(model.profile.pelvis)));
  const branches = children.flatMap(node => {
    const root = node.getWorldPosition(new THREE.Vector3());
    const radial = root.clone().sub(pelvis).setY(0);
    root.sub(seat);
    if (radial.length() < .02 || root.y < .07 || root.y > .32) return [];
    return [{ node, root, radial: radial.normalize(), angle: 0, drop: new THREE.Vector3() }];
  });
  if (!branches.length) return;

  const owner = new Map<THREE.Object3D, typeof branches[number]>();
  for (const branch of branches) branch.node.traverse(node => owner.set(node, branch));
  const point = new THREE.Vector3(), outward = new THREE.Vector3();
  const seen = new Set<THREE.BufferAttribute | THREE.InterleavedBufferAttribute>();
  const clearance = radius + .011;
  model.root.traverse(object => {
    if (!(object instanceof THREE.SkinnedMesh)) return;
    const { position, skinIndex, skinWeight } = object.geometry.attributes;
    const { skeleton } = object;
    if (!skinIndex || !skinWeight || !position || seen.has(position)) return;

    const table = skeleton.bones.map(bone => owner.get(bone));
    if (!table.some(Boolean)) return;
    seen.add(position);
    // An FBX clothing mesh may omit the hips from its skin palette.
    const binds = skeleton.bones.map((bone, i) => table[i] &&
      bone.matrixWorld.clone().multiply(skeleton.boneInverses[i]).multiply(object.bindMatrix));
    for (let i = 0; i < position.count; i++) {
      for (let j = 0; j < 4; j++) {
        const index = skinIndex.getComponent(i, j);
        const branch = table[index], bind = binds[index];
        // Equal blends at a seam should steer both adjacent panels.
        if (!branch || !bind || skinWeight.getComponent(i, j) < .5) continue;
        point.fromBufferAttribute(position, i).applyMatrix4(bind).sub(seat);
        if (point.y <= .06) branch.drop.add(outward.subVectors(point, branch.root));
        if (point.y < -depth || point.y > 0) continue;
        const distance = outward.copy(point).setY(0).length();
        if (distance >= clearance) continue;
        // Adjacent roots can fan apart along a seam while the blended hem
        // still cuts through the pad. Aim through the vertex at the cushion,
        // keeping the direction and angle of the most demanding sample.
        if (distance > 1e-9) outward.divideScalar(distance);
        else outward.copy(branch.radial);
        const { root } = branch;
        const offset = root.dot(outward);
        const slope = Math.atan2(distance - offset, root.y - point.y);
        const angle = Math.atan2(clearance - offset, root.y) - slope;
        if (angle > branch.angle) {
          branch.angle = angle;
          branch.radial.copy(outward);
        }
      }
    }
  });

  const turns: Turn[] = [];
  function turn(node: THREE.Object3D, axis: THREE.Vector3, angle: number) {
    const parent = node.parent!.getWorldQuaternion(new THREE.Quaternion());
    const rotation = new THREE.Matrix4().makeRotationAxis(axis.clone().applyQuaternion(parent.invert()), angle);
    turns.push({ node, rotation, before: new THREE.Matrix4(), auto: true });
  }
  // Use the calibrated knees rather than the first displayed pedal pose.
  // A panel faces a raised thigh only in a sector on either side of the
  // drummer's lap. Leave space in front for the snare.
  const { degToRad, radToDeg, smoothstep } = THREE.MathUtils;
  const profile = model.profile;
  const rest = profile.bodyGeometry && createRestRigPose(profile);
  const knees = rest && [2, 3].map(limb => {
    const knee = new THREE.Vector3().fromArray(rest, limb * 12 + 3);
    const thigh = knee.clone().sub(new THREE.Vector3(...profile.roots[limb]));
    knee.sub(new THREE.Vector3(...profile.pelvis));
    return {
      heading: radToDeg(Math.atan2(-knee.x, knee.z)),
      rise: radToDeg(Math.atan2(Math.hypot(thigh.x, thigh.z), -thigh.y)),
    };
  });
  for (const { node, root, radial, angle, drop } of branches) {
    let swing = Math.min(angle, Math.PI / 6);
    const p = root.clone().add(seat).sub(pelvis);
    if (knees && drop.y < 0 && p.y >= 0 && Math.abs(p.x) < radius && p.z > -.02) {
      // Halfway between straight ahead and the bisector of the knee rays.
      const middle = (knees[0].heading + knees[1].heading) / 4;
      const bearing = radToDeg(Math.atan2(p.x, p.z));
      const sign = bearing > middle ? 1 : -1;
      const { heading, rise } = knees[sign > 0 ? 0 : 1];
      const side = (bearing - heading) * sign;
      // A flared panel is already partly lifted in the bind pose.
      const flare = radToDeg(Math.atan2(Math.hypot(drop.x, drop.z), -drop.y));
      const lift = degToRad(Math.min(61, rise - .8 * flare) * smoothstep(Math.abs(bearing - middle), 10, 18)
        * (1 - smoothstep(side, 24, 56)));
      if (lift > swing) {
        const steer = degToRad(sign * Math.max(32, sign * heading + .75 * side));
        radial.set(Math.sin(steer), 0, Math.cos(steer));
        swing = lift;
      }
    }
    if (!Number.isFinite(swing) || swing <= 0) continue;
    const axis = new THREE.Vector3(0, -1, 0).cross(radial);
    turn(node, axis, swing);
    // Let a longer chain hang freely past the edge instead of fanning
    // the entire panel or tail out along the upper segment.
    const ends = [...node.children];
    for (const end of ends) {
      if (end instanceof THREE.Bone && end.getWorldPosition(point).y <= seat.y - .018) turn(end, axis, -swing);
      else ends.push(...end.children);
    }
  }
  if (turns.length) return new SeatDrape(turns);
}
