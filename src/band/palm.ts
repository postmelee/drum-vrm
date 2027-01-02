import { Matrix4, SkinnedMesh, Vector3, type Object3D } from 'three';
import type { VRM } from '@pixiv/three-vrm';
import { neckBounds } from './gear/neck';
import type { HandFrame } from './model';

// Radians in the local neck frame, metres at the middle knuckle. Pressure
// changes, lifts and bends are still evaluated continuously in motion.ts.
export type GripShape = readonly [
  tilt: number,
  drop: number,
  follow: number,
  depth: number,
  thumbY: number,
  thumbZ: number,
  tuck: number,
  roll: number,
  yaw: number,
];
const neutral: GripShape = [0.15, 0.044, 0.07, 0.013, -0.004, -0.025, 0.008, 0, 0];
const relaxed: GripShape = [0, 0.039, 0.34, 0.022, 0.006, -0.031, 0.008, 0, 0];
const curved: GripShape[] = [
  neutral,
  [0.08, 0.044, 0.07, 0.018, -0.004, -0.025, 0.008, 0, 0],
  [0.08, 0.054, 0.07, 0.018, -0.004, -0.025, 0.008, 0, 0],
  [0.22, 0.054, 0.07, 0.013, 0.006, -0.025, 0.008, 0, 0],
  // Rotate around the neck before spanning from the thinnest open
  // strings to a stopped bass course.
  [0.08, 0.044, 0.07, 0.025, -0.004, -0.025, 0.008, -0.61, -0.17],
  [0.04, 0.049, 0.09, 0.013, -0.006, -0.025, 0.009, -0.53, -0.34],
  relaxed,
];
// Let the pinky lead the outward reach when a descending slide
// spreads the fretting points toward the nut.
const outward: GripShape[] = [
  [0.08, 0.044, 0.07, 0.013, -0.004, -0.025, 0.008, -0.12, 0],
  [0, 0.044, 0.07, 0.018, -0.004, -0.025, 0.008, -0.12, 0],
  ...curved,
];
const rolling: GripShape[] = [curved[1], curved[0], ...curved.slice(2)];
const flat: GripShape[] = [
  [0.23, 0.048, 0.07, 0.018, -0.005, -0.025, 0.006, 0.18, 0.34],
  [0.34, 0.048, 0.07, 0.018, -0.005, -0.025, 0.011, -0.36, -0.34],
  [0.13, 0.048, 0.07, 0.018, -0.005, -0.025, 0.011, 0.36, 0.34],
  relaxed,
];

export function shapesFor(frame: HandFrame) {
  const fingers = frame.notes.filter(n => n.finger > 0).map(n => n.finger);
  if (new Set(fingers).size < fingers.length) return flat;
  if (fingers.length > 1 && frame.notes.some(n => n.slide === 4)) return outward;
  return frame.notes.some(n => n.into || n.bend.length || n.vibrato) ? rolling : curved;
}
export { neutral };

// Conservative elliptical support for a profiled neck. Each constraint
// is signed. Outside a corner the largest constraint is a lower bound.
export function neckGap(p: Vector3, board: ReturnType<typeof neckBounds>, scale: number) {
  const { x, y, z } = p;
  if (x < board.start || x > scale) return Infinity;
  const width = board.width(x);
  const back = -0.009 - 0.0162 * Math.sqrt(Math.max(0, 1 - (y / width) ** 2));
  return Math.max(Math.abs(y) - width, z + 0.0036, back - z);
}

/** Keep only dominant palm and thumb vertices from the mesh's draw indices.
 * Bounds for the fretting digits are tested separately against live wires. */
export function collectPalm(vrm: VRM, instrument: Object3D, strings: number, scale: number, frets: number) {
  const board = neckBounds(scale, strings, frets, scale > 0.75);
  const bones = new Map<Object3D, number>();
  const hand = vrm.humanoid.getRawBoneNode('leftHand');
  if (hand) bones.set(hand, 0);
  vrm.humanoid.getRawBoneNode('leftThumbMetacarpal')?.traverse(n => bones.set(n, 1));
  const readers: ((inverse: Matrix4, levels: number[]) => void)[] = [];
  vrm.scene.traverse(mesh => {
    if (!(mesh instanceof SkinnedMesh)) return;
    const ids = mesh.skeleton.bones.map(b => bones.get(b));
    if (!ids.some(i => i !== undefined)) return;
    const {
      index,
      attributes: { skinIndex, skinWeight },
    } = mesh.geometry;
    if (!skinIndex || !skinWeight) return;
    const active: [number, number][] = [];
    const seen = new Uint8Array(skinIndex.count);
    const count = index?.count ?? skinIndex.count;
    for (let j = 0; j < count; j++) {
      const i = index ? index.getX(j) : j;
      if (seen[i]) continue;
      seen[i] = 1;
      let largest = 0.24,
        owner;
      for (let k = 0; k < 4; k++) {
        const weight = skinWeight.getComponent(i, k);
        if (weight > largest) {
          largest = weight;
          owner = ids[skinIndex.getComponent(i, k)];
        }
      }
      if (owner !== undefined) active.push([i, owner]);
    }
    if (!active.length) return;
    const m = new Matrix4(),
      p = new Vector3();
    readers.push((inverse, gaps) => {
      mesh.skeleton.update();
      m.multiplyMatrices(inverse, mesh.matrixWorld);
      for (const [i, digit] of active) {
        mesh.getVertexPosition(i, p).applyMatrix4(m);
        gaps[digit] = Math.min(gaps[digit], neckGap(p, board, scale));
      }
    });
  });
  return () => {
    const gaps = [Infinity, Infinity];
    const inverse = instrument.matrixWorld.clone().invert();
    for (const read of readers) read(inverse, gaps);
    return { palm: gaps[0], thumb: gaps[1] };
  };
}

export interface GripCheck {
  palm: number;
  thumb: number;
  angle: number;
  reach: number;
}

/** Rank fallback poses in millimetres. A wire intersection or unprojected
 * grip must dominate wrist comfort. Measurements are avatar-specific. */
export function poseCost({ palm, thumb, angle, reach }: GripCheck, gap: number, crossed: number) {
  const thumbMm = Number.isFinite(thumb) ? 1000 * thumb : 0;
  const padMm = Number.isFinite(gap) ? 1000 * gap : 1000;
  return (
    (crossed < 0 ? 1000 - 50000 * crossed : 0) +
    20 * Math.max(0, padMm - 0.85) +
    Math.max(0, -1000 * palm) * 2 +
    Math.max(0, -thumbMm - 0.75, thumbMm - 1.25) +
    Math.max(0, angle - 58) * 0.18 +
    Math.max(0, 1000 * reach - 0.003)
  );
}
