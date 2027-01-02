import { Matrix4, Quaternion, Vector3 } from 'three';
import { inspectVRM } from '../vrm-import';
import type { PowerGrip } from './model';

type Node = {
  translation?: number[];
  rotation?: number[];
  scale?: number[];
  matrix?: number[];
  children?: number[];
};
type Assignment = { node: number; bone: string };

// Estimate lateral reach while leaving the fingertips curved. Use the
// same terminal link estimate as PlayerRig. A short little finger spends
// part of its reach getting to the board. These are preferences in metres.
export function comfortableSpan(point: (bone: string) => Vector3): PowerGrip {
  function digit(which: string) {
    const base = point('left' + which + 'Proximal');
    const hinge = point('left' + which + 'Intermediate');
    const end = point('left' + which + 'Distal');
    return { base, length: base.distanceTo(hinge) + 1.83 * hinge.distanceTo(end) };
  }
  const index = digit('Index');
  function span(which: string) {
    const other = digit(which);
    const distance = index.base.distanceTo(other.base);
    const length = index.length + other.length;
    return distance + 0.255 * length - 0.45 * Math.max(0, index.length - other.length);
  }
  return { ring: span('Ring'), little: span('Little') };
}

// Preparation only. Inspect the same self-contained VRM as the stage.
// Compute world rest distances for just nine nodes, including any rotated
// or scaled parent. VRM 0 facing correction is rigid and preserves them.
export function readPowerGrip(bytes: ArrayBuffer) {
  const info = inspectVRM(bytes);
  const size = new DataView(bytes).getUint32(12, true);
  const glb = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 20, size)));
  const nodes: Node[] = glb.nodes;
  const parent = new Map<number, number>();
  nodes.forEach((n, i) => n.children?.forEach(child => parent.set(child, i)));
  const ext = glb.extensions;
  const map = new Map<string, number>();
  if (info.version === '0.0') {
    for (const entry of ext.VRM.humanoid.humanBones as Assignment[]) map.set(entry.bone, entry.node);
  } else {
    for (const [key, entry] of Object.entries<{ node: number }>(ext.VRMC_vrm.humanoid.humanBones))
      map.set(key, entry.node);
  }
  for (const { bone, node } of info.inferredFingers ?? []) map.set(bone, node);
  return comfortableSpan(name => {
    let i = map.get(name);
    if (i === undefined) throw Error('Missing performer joint ' + name);
    const location = new Vector3();
    const local = new Matrix4();
    while (i !== undefined) {
      const n = nodes[i];
      if (n.matrix) local.fromArray(n.matrix);
      else
        local.compose(
          new Vector3().fromArray(n.translation ?? [0, 0, 0]),
          new Quaternion().fromArray(n.rotation ?? [0, 0, 0, 1]),
          new Vector3().fromArray(n.scale ?? [1, 1, 1]),
        );
      location.applyMatrix4(local);
      i = parent.get(i);
    }
    return location;
  });
}
