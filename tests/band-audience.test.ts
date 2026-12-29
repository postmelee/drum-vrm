import { expect, it } from 'vitest';
import * as THREE from 'three';
import { audienceLayout, createAudience } from '../src/band/audience';
import { direct, type Shot } from '../src/band/director';
import { lineup } from '../src/band/lineup';

const dances = ['NY_TwoStep', 'FL_TwoStep', 'NY_Stomp', 'FL_Stomp', 'NY_Mosh', 'FL_Mosh'];

function testDancer() {
  const scene = new THREE.Group();
  const bones = ['LeftFoot', 'RightFoot'].map((name, i) => {
    const bone = new THREE.Bone();
    bone.name = name;
    bone.position.set(i * 0.3 - 0.15, 0.095, 0);
    scene.add(bone);
    return bone;
  });
  for (const side of ['Left', 'Right']) {
    const arm = new THREE.Bone();
    arm.name = side + 'UpperArm';
    bones.push(arm);
    scene.add(arm);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('color', new THREE.Float32BufferAttribute([0.02, 0.02, 0.02, 0.1, 0.2, 0.3], 3));
  const mesh = new THREE.SkinnedMesh(geometry, new THREE.MeshStandardMaterial());
  mesh.userData.wardrobe = { shirt: [[0, 1]], pants: [], cap: [] };
  scene.add(mesh);
  mesh.bind(new THREE.Skeleton(bones));
  const animations = [...dances, 'Pulse'].map(
    name =>
      new THREE.AnimationClip(name, 1, [
        new THREE.VectorKeyframeTrack(
          'LeftFoot.position',
          [0, 0.5, 1],
          [-0.15, 0.095, 0, -0.15, 0.65, 0.25, -0.15, 0.095, 0],
        ),
        new THREE.QuaternionKeyframeTrack('LeftUpperArm.quaternion', [0, 1], [0, 0, -0.6, 0.8, 0, 0, -0.6, 0.8]),
        new THREE.QuaternionKeyframeTrack('RightUpperArm.quaternion', [0, 1], [0, 0, 0, 1, 0, 0, 0, 1]),
      ]),
  );
  return { scene, animations, mesh };
}

it('keeps an open pit around six distinct dances and staggered supporters outside their reach', () => {
  const places = audienceLayout();
  expect(places).toEqual(audienceLayout());
  const ring = places.filter(p => p.clip === 'Pulse');
  expect(ring).toHaveLength(20);
  expect(new Set(ring.map(p => p.response)).size).toBe(4);
  expect(new Set(ring.map(p => p.mirror)).size).toBe(2);
  expect(
    places
      .filter(p => p.clip !== 'Pulse')
      .map(p => p.clip)
      .sort(),
  ).toEqual([...dances].sort());
  for (const [i, p] of places.entries()) {
    const radius = (clip: string) => (clip === 'Pulse' ? 0.42 : 1.05);
    expect(p.z - radius(p.clip)).toBeGreaterThan(4.2);
    expect(p.beats).toBe(p.clip.endsWith('Mosh') ? 8 : 4);
    for (const other of places.slice(i + 1))
      expect(Math.hypot(p.x - other.x, p.z - other.z)).toBeGreaterThan(radius(p.clip) + radius(other.clip));
  }
});

it('samples independent skins and contact shadows by beat even after hidden shots and negative seeks', () => {
  const scene = new THREE.Scene();
  const model = testDancer();
  const source = model.mesh.geometry.attributes.color.array.slice();
  scene.fog = new THREE.Fog(0x101016, 3.2, 20);
  const fog = scene.fog;
  const update = createAudience(scene, [model, model]);
  const places = audienceLayout();
  update(-0.25, true, true);
  expect(scene.fog.near).toBeGreaterThan(fog.near);
  expect(scene.fog.far).toBeGreaterThan(fog.far);
  const skins: THREE.SkinnedMesh[] = [];
  const decals: THREE.InstancedMesh[] = [];
  scene.traverse(n => {
    if (n instanceof THREE.SkinnedMesh) skins.push(n);
    if (n instanceof THREE.InstancedMesh) decals.push(n);
  });
  expect(skins).toHaveLength(places.length);
  expect(new Set(skins.map(s => s.skeleton.bones[0])).size).toBe(places.length);
  expect(new Set(skins.map(s => s.geometry.attributes.color.getX(0))).size).toBeGreaterThan(3);
  for (const mesh of skins) expect(mesh.geometry.attributes.color.getX(1)).toBe(source[3]);
  expect(model.mesh.geometry.attributes.color.array).toEqual(source);
  const armZ = (style: number) =>
    skins[places.findIndex(p => p.clip === 'Pulse' && p.response === style)].skeleton.bones[3].quaternion.z;
  expect(armZ(0)).toBeCloseTo(0);
  expect(armZ(1)).toBeGreaterThan(0.44);
  expect(decals).toHaveLength(1);
  const [patches] = decals;
  const state = () => [
    ...skins.flatMap(mesh => [
      ...mesh.skeleton.bones[0].position.toArray(),
      ...mesh.skeleton.bones[3].quaternion.toArray(),
    ]),
    ...patches.instanceMatrix.array,
  ];
  const first = state();
  expect(first.every(Number.isFinite)).toBe(true);
  expect(patches.count).toBe(2 * places.length);
  update(57.4, false);
  expect(scene.children).toHaveLength(0);
  expect(scene.fog).toBe(fog);
  update(7.75, true);
  expect(scene.fog).toBe(fog);
  expect(Math.max(...state().map((x, i) => Math.abs(x - first[i])))).toBeLessThan(1e-12);
  update(8.5, true);
  expect(state()).not.toEqual(first);
  update(-0.25, true);
  expect(state()).toEqual(first);
  update(-places[0].phase, true);
  expect(patches.instanceMatrix.array[5]).toBeCloseTo(1);
  update(2 - places[0].phase, true);
  expect(patches.instanceMatrix.array[5]).toBeLessThan(0.1);
  expect(patches.instanceMatrix.array[16 + 5]).toBeCloseTo(1);
  expect(skins[0].skeleton.bones[0].position.y).toBeCloseTo(0.65);
});

it('frames the band above the pit and preserves the original no-audience edit', () => {
  const c = new THREE.PerspectiveCamera(32, 16 / 9, 0.025, 40);
  const { front, placements } = lineup(3, true);
  const project = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).project(c);
  for (const lens of ['wide', 'room'] as const) {
    for (const side of [-1, 1]) {
      const shots: Shot[] = [{ time: 0, end: 4, player: 0, lens, side }];
      for (const t of [0, 2, 4]) {
        direct(c, shots, [], undefined, t, undefined, undefined, true);
        c.updateMatrixWorld();
        // Lower front edge of the roof in venue/hardware.ts.
        for (let x = -5.85; x <= 5.85; x += 0.1) {
          const lip = project(x, 3.9, 4.775);
          if (Math.abs(lip.x) < 1) expect(lip.y).toBeGreaterThan(1);
        }
        for (const { x, z } of [front, ...placements, { x: 0, z: 0.3 }]) {
          const head = project(x, 1.5, z);
          expect(Math.abs(head.x)).toBeLessThan(0.9);
          expect(head.y).toBeGreaterThan(0.3);
          expect(head.y).toBeLessThan(0.91);
        }
        for (const { x, z } of audienceLayout().slice(0, lens === 'wide' ? 3 : 6)) {
          const head = project(x, 0.8, z);
          expect(Math.abs(head.x)).toBeLessThan(0.9);
          expect(Math.abs(head.y)).toBeLessThan(0.91);
        }
      }
      direct(c, shots, [], undefined, 2);
      expect(c.position.z).toBe(lens === 'room' ? 7.06 : 8.63);
    }
  }
});
