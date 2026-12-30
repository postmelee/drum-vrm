import type { Bone, Group, Vector3 } from 'three';
import type { Move } from '../../src/band/crowd/turns.ts';
export interface Pose {
  push?: { side: number; weight: number; x: number; y: number; z: number };
  support?: { side: number; weight: number; x: number; z: number };
  hip: number[];
  lean: number;
  roll: number;
  yaw: number;
  head: number[];
  feet: number[][];
  arms: number[][];
}
export type Rig = { root: Group; bones: Record<string, Bone> };
export const moves: Record<Move, (beat: number) => Pose>;
export function makeRig(): Rig;
export function applyPose(rig: Rig, pose: Pose): { err: number; level: number; feet: { pos: Vector3; heel: number }[] };
