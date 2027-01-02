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
import type { VRM } from '@pixiv/three-vrm';
import { gatherSleeves } from '../src/band/sleeves';

function tube(arm: Bone, hand: Bone, radius: number, cap: number) {
  const points: number[] = [],
    indices: number[] = [],
    weights: number[] = [];
  for (const x of [-0.129, -0.044, -0.015, 0.009, 0.033, cap]) {
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8;
      points.push(x, Math.cos(a) * radius, Math.sin(a) * radius);
      indices.push(x > 0 ? 1 : 0, 0, 0, 0);
      weights.push(1, 0, 0, 0);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(points, 3));
  g.setAttribute('skinIndex', new Uint16BufferAttribute(indices, 4));
  g.setAttribute('skinWeight', new Float32BufferAttribute(weights, 4));
  const mesh = new SkinnedMesh(g);
  mesh.bind(new Skeleton([arm, hand]));
  return mesh;
}

function figure(inner: boolean, radius = 0.045, cap = 0.062) {
  const scene = new Group();
  const arm = new Bone(),
    hand = new Bone();
  scene.add(arm);
  arm.add(hand);
  arm.position.x = -0.23;
  hand.position.x = 0.23;
  scene.updateMatrixWorld(true);
  const sleeve = tube(arm, hand, radius, cap);
  const skin = tube(arm, hand, 0.017, 0.062);
  scene.add(sleeve);
  if (inner) scene.add(skin);
  const far = new Bone();
  far.position.y = 1;
  scene.add(far);
  scene.rotation.y = 0.3;
  scene.position.set(-2, 0.3, 1);
  const getRawBoneNode = (name: string) => (name === 'rightHand' ? hand : name === 'rightLowerArm' ? arm : far);
  const vrm = { scene, humanoid: { getRawBoneNode } } as unknown as VRM;
  return { vrm, sleeve, skin, arm, hand };
}

describe('sleeve fit for the strumming and fretting hands', () => {
  it('gathers loose fabric in bind space while preserving the arm and the input mesh', () => {
    const { vrm, sleeve, skin, arm, hand } = figure(true);
    const initial = sleeve.geometry;
    const body = skin.geometry;
    expect(gatherSleeves(vrm).map(c => c.side)).toEqual(['right']);
    expect(sleeve.geometry).not.toBe(initial);
    expect(skin.geometry).toBe(body);
    expect(initial.attributes.position.getX(95)).toBeCloseTo(0.062);
    expect(sleeve.geometry.attributes.position.getX(95)).toBeCloseTo(-0.023);
    expect(sleeve.geometry.attributes.position.getX(0)).toBeCloseTo(-0.129);
    const before = arm.position.distanceTo(new Vector3());
    hand.rotation.z = 1;
    vrm.scene.updateMatrixWorld(true);
    sleeve.skeleton.update();
    expect(sleeve.getVertexPosition(95, new Vector3()).x).toBeCloseTo(-0.023);
    expect(arm.position.length()).toEqual(before);
    expect(gatherSleeves(vrm)).toEqual([]);
  });
  it('rolls the picking cuff only over continuous skin and preserves ring order', () => {
    const { vrm, sleeve, skin } = figure(true);
    const pos = skin.geometry.attributes.position;
    // Add coverage between wrist and elbow to the inner layer.
    for (let i = 0; i < 16; i++) pos.setX(i, i < 8 ? -0.083 : -0.063);
    expect(gatherSleeves(vrm).map(s => s.side)).toEqual(['right']);
    const outer = sleeve.geometry.attributes.position;
    expect(outer.getX(95)).toBeCloseTo(-0.23 * 0.335, 6);
    for (let i = 16; i < outer.count; i++) expect(outer.getX(i)).toBeGreaterThan(outer.getX(i - 16));
    expect(pos.getX(0)).toBeCloseTo(-0.083);
  });
  it('leaves a wrist without a separate inner layer and narrow gloves alone', () => {
    for (const { vrm, sleeve } of [figure(false), figure(true, 0.021)]) {
      const original = sleeve.geometry;
      expect(gatherSleeves(vrm)).toEqual([]);
      expect(sleeve.geometry).toBe(original);
    }
  });
});

it('finds an unindexed hem in a single draw call without changing the hand underneath', () => {
  const { vrm, sleeve, skin } = figure(false);
  for (let i = 0; i < 16; i++) skin.geometry.attributes.position.setX(i, -0.063);
  const merged = new BufferGeometry();
  for (const key of ['position', 'skinWeight', 'skinIndex']) {
    const first = sleeve.geometry.attributes[key];
    const values = [...first.array, ...skin.geometry.attributes[key].array];
    merged.setAttribute(key, key === 'skinIndex'
      ? new Uint16BufferAttribute(values, first.itemSize)
      : new Float32BufferAttribute(values, first.itemSize));
  }
  const index = [];
  for (const start of [0, 96])
    for (let j = 0; j < 80; j++) {
      const a = j + start, b = j % 16 === 15 ? a - 15 : a + 1;
      index.push(a, b, a + 16, a + 16, b, b + 16);
    }
  merged.setIndex(index);
  const before = sleeve.geometry = merged.toNonIndexed();
  before.computeVertexNormals();
  const original = before.attributes.position.array.slice();
  expect(gatherSleeves(vrm).map(c => c.side)).toEqual(['right']);
  const after = sleeve.geometry.attributes;
  expect(after.position.getX(479)).toBeLessThan(-0.04);
  expect(after.position.array.slice(480 * 3)).toEqual(original.slice(480 * 3));
  expect(after.normal.array).toEqual(before.attributes.normal.array);
  expect(before.attributes.position.array).toEqual(original);
  expect(gatherSleeves(vrm)).toEqual([]);
});
