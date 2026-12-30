import type { Pose } from './floor-rig.mjs';
import type { ReferenceClip, ReferenceSet } from '../../src/band/crowd/reference.ts';
export function parseMotion(raw: unknown): ReferenceSet;
export function readMotion(filename?: string): ReferenceSet | undefined;
export function loopRoutine(clip: ReferenceClip): {
  name: string;
  beats: number;
  seconds: number;
  sampleRate: number;
  pose(beat: number): Pose;
};
