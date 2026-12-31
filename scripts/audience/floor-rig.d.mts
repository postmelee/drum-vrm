import type { Bone, Group, Vector3, Quaternion } from 'three';
import type { ArmRoute } from '../../src/band/crowd/rim-pressure.ts';
import type { Move } from '../../src/band/crowd/turns.ts';
export interface Pose {
  upperLocal?: boolean;
  palms?: (
    | {
        open: number;
        weight: number;
        lock: number;
        target: Vector3;
        orientation: Quaternion;
        route?: ArmRoute;
        swivel?: number;
        drop?: number;
        gather?: [number, number, number];
      }
    | undefined
  )[];
  shoulders?: ([number, number] | undefined)[];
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
export function applyPose(
  rig: Rig,
  pose: Pose,
): { err: number; level: number; feet: { pos: Vector3; heel: number }[] };
