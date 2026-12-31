import { Matrix4 } from 'three';
import { expect, it } from 'vitest';
import { readPowerGrip } from '../src/band/hand-span';
import { REQUIRED_BONES } from '../src/vrm-import';

// Synthetic rest hierarchy. One parent is a matrix, the hand uses TRS and
// the little finger has a skinned but unassigned proximal link.
function skeleton(legacy: boolean, skinned: boolean, scale: number) {
  const nodes: Record<string, unknown>[] = REQUIRED_BONES.map(name => ({ name }));
  const assigned = REQUIRED_BONES.map((bone, node) => ({ bone, node }));
  const wrist = REQUIRED_BONES.indexOf('leftHand');
  const roots: number[] = [];
  nodes[wrist] = {
    children: roots,
    translation: [1.2, -0.3, 0.12],
    rotation: [0, 0, Math.SQRT1_2, Math.SQRT1_2],
    scale: [scale, scale, scale],
  };
  nodes.push({
    children: [wrist],
    matrix: new Matrix4().makeRotationY(0.84).setPosition(-1.1, 2.8, 0.2).toArray(),
  });
  const joints = [wrist];
  for (const [finger, gap, length] of [
    ['Index', 0, 0.03],
    ['Ring', 0.028, 0.028],
    ['Little', 0.042, 0.021],
  ] as const) {
    const base = nodes.length;
    roots.push(base);
    nodes.push(
      { translation: [0, gap, 0], children: [base + 1] },
      { translation: [length, 0, 0], children: [base + 2] },
      { translation: [0.018, 0, 0] },
    );
    joints.push(base, base + 1, base + 2);
    for (const [index, link] of ['Proximal', 'Intermediate', 'Distal'].entries()) {
      if (finger === 'Little' && index === 0) continue;
      assigned.push({ bone: 'left' + finger + link, node: base + index });
    }
  }
  const bones = Object.fromEntries(assigned.map(({ bone, node }) => [bone, { node }]));
  const extensions = legacy
    ? { VRM: { specVersion: '0.0', humanoid: { humanBones: assigned } } }
    : { VRMC_vrm: { specVersion: '1.0', humanoid: { humanBones: bones } } };
  const payload = new TextEncoder().encode(
    JSON.stringify({
      asset: { version: '2.0' },
      nodes,
      extensions,
      skins: skinned ? [{ joints }] : [],
    }),
  );
  const n = Math.ceil(payload.length / 4) * 4;
  const bytes = new ArrayBuffer(20 + n);
  const header = new DataView(bytes);
  [0x46546c67, 2, bytes.byteLength, n, 0x4e4f534a].forEach((x, i) => header.setUint32(i * 4, x, true));
  new Uint8Array(bytes, 20).fill(32).set(payload);
  return bytes;
}

it.each([true, false])('reads world spans and inferred skinned fingers (VRM 0 = %s)', legacy => {
  const probe = (scale: number) => {
    const bytes = skeleton(legacy, true, scale);
    const original = bytes.slice(0);
    const hand = readPowerGrip(bytes);
    expect(new Uint8Array(bytes)).toEqual(new Uint8Array(original));
    return hand;
  };
  const { ring, little } = probe(1);
  expect(ring).toBeCloseTo(0.028 + 0.255 * (0.03 + 0.028 + 2 * 1.83 * 0.018) - 0.45 * 0.002, 9);
  expect(little).toBeCloseTo(0.042 + 0.255 * (0.03 + 0.021 + 2 * 1.83 * 0.018) - 0.45 * 0.009, 9);
  const small = probe(0.72);
  expect(small.ring).toBeCloseTo(ring * 0.72, 9);
  expect(small.little).toBeCloseTo(little * 0.72, 9);
  expect(() => readPowerGrip(skeleton(legacy, false, 1))).toThrow('leftLittleProximal');
});
