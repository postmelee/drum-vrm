import { describe, expect, it } from 'vitest';
import type { VRM } from '@pixiv/three-vrm';
import {
  Bone,
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Skeleton,
  SkinnedMesh,
  Uint16BufferAttribute,
} from 'three';
import { adjacentFingers } from '../src/band/finger-audit';
import { collectPads } from '../src/band/skin-fit';
import type { PlayerRig } from '../src/band/human';

function syntheticHands() {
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
  patch(fingers.right[3].limb.a, a);
  patch(fingers.right[4].limb.a, b);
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
});
