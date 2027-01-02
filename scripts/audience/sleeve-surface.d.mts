import type { SkinnedMesh } from 'three';
import type { Pose } from './floor-rig.mjs';
import type { Listener } from '../../src/band/crowd/people.ts';

export const distal: number;
export const palmSeconds: number;
export const arrivalSeconds: number;
export const depthLimit: number;
type Hold = {
  guard: number;
  visitor: number;
  start: number;
  end: number;
  pads: ReadonlyArray<unknown>;
};
type Frame = { mark: { x: number; z: number; yaw: number }; pose: Pose };
type Crossing = {
  side: number;
  loaded: boolean;
  other: number;
  self: boolean;
  from: string;
  to: string;
  armFace: number;
  otherFace: number;
  point: [number, number, number];
};
export function inspectBakedSleeves(
  people: Pick<Listener, 'id' | 'style' | 'scale'>[],
  skins: ReadonlyMap<number, SkinnedMesh>,
): ReturnType<typeof inspectSleeves>;
export function inspectSleeves(
  people: Pick<Listener, 'id' | 'style' | 'scale'>[],
  acts: ((t: number) => Frame)[],
): (h: Hold, t: number, approach?: boolean) => { hits: Crossing[]; contacts: (number | undefined)[] };
