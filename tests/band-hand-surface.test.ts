import { describe, expect, it } from 'vitest';
import type { VRM } from '@pixiv/three-vrm';
import {
  Bone,
  Vector3,
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Skeleton,
  SkinnedMesh,
  Uint16BufferAttribute,
} from 'three';
import { bladeContact, plectrum, thickness } from '../src/band/gear/plectrum';
import { adjacentFingers } from '../src/band/finger-audit';
import { collectPads } from '../src/band/skin-fit';
import type { PlayerRig } from '../src/band/human';

function syntheticHands(pinch = false) {
  const scene = new Group();
  const instrument = new Group();
  scene.add(instrument);
  scene.position.set(-2.6, 0.3, 1.24);
  scene.rotation.y = 0.31;
  instrument.rotation.z = 0.62;
  const raw = new Map<string, Bone>();
  const digits = (side: string) =>
    ['Thumb', 'Index', 'Middle', 'Ring', 'Little'].map(digit => {
      const a = new Bone();
      scene.add(a);
      raw.set(side + digit + 'Proximal', a);
      return { limb: { a } };
    });
  const fingers = { left: digits('left'), right: digits('right') };
  const rig = { fingers } as unknown as PlayerRig;
  function patch(bone: Bone, xyz: number[]) {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(xyz, 3));
    g.setAttribute('skinIndex', new Uint16BufferAttribute(Array(12).fill(0), 4));
    g.setAttribute('skinWeight', new Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4));
    const mesh = new SkinnedMesh(g);
    scene.add(mesh);
    scene.updateMatrixWorld(true);
    mesh.bind(new Skeleton([bone]));
  }
  const a = [0.011, 0, 0, 0.041, 0, 0, 0.011, 0.03, 0];
  const b = [0.02, 0.01, -0.004, 0.02, 0.01, 0.004, 0.02, 0.021, 0.004];
  patch(fingers.left[1].limb.a, a);
  patch(fingers.left[2].limb.a, b);
  patch(fingers.right[pinch ? 0 : 3].limb.a, a);
  patch(fingers.right[pinch ? 1 : 4].limb.a, b);
  const vrm = { scene, humanoid: { getRawBoneNode: (name: string) => raw.get(name) } } as unknown as VRM;
  return { scene, vrm, instrument, rig, fingers };
}

describe('adjacent fingers on both hands', () => {
  it('samples the right hand separately and keeps the fretting report compatible', () => {
    const { scene, vrm, instrument, rig, fingers } = syntheticHands();
    const left = adjacentFingers(rig, instrument);
    const right = adjacentFingers(rig, instrument, 'right');
    const pads = collectPads(vrm),
      pick = collectPads(vrm, 'right');
    function sample(i: number) {
      scene.updateMatrixWorld(true);
      return [left.read(pads(instrument), i, 12 + i / 60), right.read(pick(instrument), i, 12 + i / 60)];
    }
    expect(sample(0)).toEqual([1, 1]);
    fingers.right[4].limb.a.position.z = 0.013;
    expect(sample(1)).toEqual([1, 0]);
    fingers.left[2].limb.a.position.z = 0.012;
    fingers.right[4].limb.a.position.z = 0;
    expect(sample(2)).toEqual([0, 1]);
    expect(left.result.map(p => p.sampled)).toEqual([3, 0, 0]);
    expect(right.result.map(p => p.sampled)).toEqual([0, 0, 3]);
    expect(left.result.map(p => p.intersecting)).toEqual([2, 0, 0]);
    expect(right.result.map(p => p.intersecting)).toEqual([0, 0, 2]);
    expect(right.result[2].peak).toEqual({ frame: 0, seconds: 12, pairs: 1 });
  });

  it('includes the thumb when screening a permanent pick grip', () => {
    const { scene, vrm, instrument, rig, fingers } = syntheticHands(true);
    const skin = collectPads(vrm, 'right', ['Thumb', 'Index', 'Middle', 'Ring', 'Little']);
    const monitor = adjacentFingers(rig, instrument, 'right', 0);
    scene.updateMatrixWorld(true);
    expect(monitor.read(skin(instrument), 2, 4.5)).toBe(1);
    fingers.right[0].limb.a.position.z = -0.01;
    scene.updateMatrixWorld(true);
    expect(monitor.read(skin(instrument), 3, 4.6)).toBe(0);
    expect(monitor.result[0]).toMatchObject({ fingers: [0, 1], sampled: 2, intersecting: 1,
      peak: { frame: 2, seconds: 4.5, pairs: 1 } });
  });
});

describe('measured plectrum faces', () => {
  const mm = (x: number, y: number, z: number) => new Vector3(x, y, z).multiplyScalar(0.001);
  it('measures each face, including the exposed tip, without mixing previous clips', () => {
    const clip = bladeContact();
    const blade = plectrum();
    blade.geometry.computeBoundingBox();
    expect(blade.geometry.boundingBox!.min.z).toBe(0);
    expect(blade.geometry.boundingBox!.max.z).toBeCloseTo(thickness, 9);
    const top = clip([[mm(-1, 18, -1), mm(0, 9, 0.08), mm(1, 19, -1)]], 'thumb');
    const back = clip([[mm(-1, 15, 1.3), mm(0, 18, 1.4), mm(2, 18, 1.6)]], 'index');
    expect(top.exposed).toBeCloseTo(0.009);
    expect(top.point).toEqual(mm(0, 9, 0.08));
    expect(top.gap).toBeCloseTo(-0.00008, 9);
    expect(back.gap).toBeCloseTo(0.0003, 9);
    const away = clip([[mm(10, 2, 0), mm(9, 5, 0), mm(8, 1, 0)]], 'thumb');
    expect(away.gap).toBe(Infinity);
    expect(away.point).toBeUndefined();
    expect(clip([], 'index').exposed).toBe(Infinity);
  });
  it('clips a triangle spanning the curved outline even when all vertices miss', () => {
    const clip = bladeContact();
    const overlap = clip([[mm(0, 50, 1.6), mm(-40, 12, 1.6), mm(40, 12, 1.6)]], 'index');
    expect(overlap.gap).toBeCloseTo(0.0006, 9);
    expect(overlap.exposed).toBeCloseTo(0.012, 9);
    const edge = clip([[mm(0, 13, 2), mm(32, 14, -0.1), mm(32, 15, -0.1)]], 'index');
    expect(edge.gap).toBeGreaterThan(0);
    expect(edge.gap).toBeLessThan(0.001);
  });
});
