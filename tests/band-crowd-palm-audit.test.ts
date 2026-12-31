import { describe, expect, it } from 'vitest';
import {
  Bone,
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Skeleton,
  SkinnedMesh,
  Uint16BufferAttribute,
  Vector3,
} from 'three';
import { auditPalms, trackPalm } from '../scripts/audience/palm-audit.mjs';

type Patch = [joint: string, x: number, y: number, width: number, height: number, z: number];

// Rectangular test patches with analytically known separation after skinning.
// GLB skins and their prefixed skeleton can be siblings in the same scene.
function skin(parent: Group, patches: Patch[]) {
  const bones: Record<string, Bone> = {};
  const position: number[] = [],
    indices: number[] = [],
    joints: number[] = [],
    weights: number[] = [];
  for (const [name, x, y, w, h, z] of patches) {
    if (!bones[name]) {
      const bone = new Bone();
      bone.name = 'P007_' + name;
      bones[name] = bone;
      parent.add(bone);
    }
    const joint = Object.keys(bones).indexOf(name),
      start = position.length / 3;
    for (const [u, v] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]) {
      position.push(x + w * u, y + h * v, z);
      joints.push(joint, 0, 0, 0);
      weights.push(1, 0, 0, 0);
    }
    indices.push(start, start + 2, start + 1, start, start + 3, start + 2);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  geometry.setAttribute('skinIndex', new Uint16BufferAttribute(joints, 4));
  geometry.setAttribute('skinWeight', new Float32BufferAttribute(weights, 4));
  geometry.setIndex(indices);
  const mesh = new SkinnedMesh(geometry);
  parent.add(mesh);
  mesh.bind(new Skeleton(Object.values(bones)));
  return { mesh, bones };
}

const shirt: Patch = ['UpperChest', -0.155, 1.28, 0.31, 0.19, -0.1];
function fixture(hand: Patch[] = [], cloth: Patch[] = [shirt]) {
  const scene = new Group();
  const catcher = skin(scene, [
    ['LeftHand', 0.77, 1.39, 0.07, 0.02, 0],
    ['RightHand', -0.84, 1.39, 0.07, 0.02, 0],
    ...hand,
  ]);
  const visitor = skin(scene, cloth);
  catcher.bones.LeftHand.position.set(-0.72, 0, -0.1);
  catcher.bones.RightHand.position.set(0.72, 0, -0.1);
  function sample() {
    scene.updateMatrixWorld(true);
    return auditPalms(catcher.mesh, visitor.mesh);
  }
  const { LeftHand, RightHand, LeftTips } = catcher.bones;
  return { scene, catcher, visitor, LeftHand, RightHand, LeftTips, cloth: visitor.bones, sample };
}

describe('independent hand and rear garment skin measurements', () => {
  it('follows both animated skins in world metres and returns bind-space witness points', () => {
    const { scene, LeftHand, RightHand, sample } = fixture();
    scene.scale.setScalar(1.2);
    scene.rotation.set(0.45, 1.15, -0.09);
    scene.position.set(2.1, 0.1, 7.6);
    const start = sample();
    for (const m of [start.left, start.right]) {
      expect(m.padGap).toBeLessThan(1e-7);
      expect(m.patch).toBe(4);
      expect(m.penetration).toBeLessThan(1e-7);
      const expected = new Vector3(...m.bind).applyMatrix4(scene.matrixWorld);
      expect(new Vector3(...m.point).distanceTo(expected)).toBeLessThan(1e-7);
      expect(m.bind[2]).toBeCloseTo(-0.1, 6);
    }
    expect(start.left.bind[0]).toBeGreaterThan(0.04);
    expect(start.right.bind[0]).toBeLessThan(-0.04);
    LeftHand.position.z -= 0.006;
    RightHand.position.z += 0.009;
    const { left, right } = sample();
    expect(left.gap).toBeCloseTo(0.0072, 6);
    expect(left.patch).toBe(0);
    expect(left.penetration).toBe(0);
    expect(right.padPenetration).toBeCloseTo(0.0108, 6);
    expect(right.penetration).toBeCloseTo(0.0108, 6);
    RightHand.position.z -= 0.009;
    LeftHand.position.z += 0.006;
    expect(sample().left.padGap).toBeCloseTo(start.left.padGap, 9);
  });

  it('detects sliding along the shirt even when both palm gaps stay at zero', () => {
    const { scene, catcher, visitor, LeftHand, sample } = fixture();
    const initial = sample();
    const left = trackPalm(catcher.mesh, visitor.mesh, 'left', initial.left.point);
    const right = trackPalm(catcher.mesh, visitor.mesh, 'right', initial.right.point);
    expect(left()).toBeLessThan(1e-7);
    scene.rotation.set(-0.61, 0.88, 0.25);
    scene.position.set(0.01, 0.28, 7.8);
    scene.scale.setScalar(1.15);
    LeftHand.position.x += 0.012;
    const after = sample();
    expect(after.left.padGap).toBeLessThan(1e-7);
    expect(after.right.padGap).toBeLessThan(1e-7);
    expect(left()).toBeCloseTo(0.0138, 6);
    expect(right()).toBeLessThan(1e-7);
    visitor.bones.UpperChest.position.x += 0.012;
    scene.updateMatrixWorld(true);
    expect(left()).toBeLessThan(1e-7);
    expect(right()).toBeCloseTo(0.0138, 6);
  });

  it('does not certify the palm when only fingertips touch or penetrate', () => {
    const { LeftHand, LeftTips, sample } = fixture([['LeftTips', 0.875, 1.39, 0.034, 0.014, 0]]);
    LeftHand.position.z -= 0.008;
    LeftTips.position.set(-0.805, 0, -0.1);
    const touch = sample();
    expect(touch.left.gap).toBeLessThan(1e-7);
    expect(touch.left.padGap).toBeCloseTo(0.008, 6);
    expect(touch.left.patch).toBe(0);
    LeftTips.position.z += 0.004;
    expect(sample().left.penetration).toBeCloseTo(0.004, 6);
    expect(sample().left.padPenetration).toBe(0);
  });

  it('tests raised details crossing a palm even when all pad vertices clear the detail', () => {
    const { LeftHand, sample } = fixture([], [shirt, ['UpperChest', 0.077, 1.32, 0.009, 0.14, -0.119]]);
    LeftHand.position.z = -0.121;
    const above = sample();
    expect(above.left.padGap).toBeCloseTo(0.002, 6);
    expect(above.left.patch).toBe(0);
    expect(above.left.bind[2]).toBeCloseTo(-0.119, 6);
    LeftHand.position.z = -0.115;
    expect(sample().left.padPenetration).toBeCloseTo(0.004, 6);
    expect(sample().right.padPenetration).toBeLessThan(1e-7);
  });

  it('updates moving sleeve geometry independently of the receiving hands', () => {
    const { cloth, LeftHand, sample } = fixture([], [shirt, ['LeftShoulder', 0.04, 1.37, 0.1, 0.05, -0.11]]);
    LeftHand.position.z = -0.118;
    expect(sample().left.padGap).toBeCloseTo(0.008, 6);
    cloth.LeftShoulder.position.z = -0.012;
    expect(sample().left.padPenetration).toBeCloseTo(0.004, 6);
    cloth.LeftShoulder.position.x = 0.25;
    expect(sample().left.padGap).toBeCloseTo(0.018, 6);
  });

  it('finds a surface crossing inside a tilted pad rather than at a vertex', () => {
    const { LeftHand, sample } = fixture();
    const angle = 0.25;
    LeftHand.rotation.y = angle;
    LeftHand.position.set(0.08 - 0.805 * Math.cos(angle), 0, -0.1 + 0.805 * Math.sin(angle));
    const { left } = sample();
    expect(left.gap).toBe(0);
    expect(left.padGap).toBe(0);
    expect(left.patch).toBe(0);
    expect(left.bind[0]).toBeCloseTo(0.08, 6);
    expect(left.padPenetration).toBeCloseTo(0.035 * Math.sin(angle), 6);
  });
});
