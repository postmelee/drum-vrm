import type { Pose } from './floor-rig.mjs';
import type { ReferenceClip, ReferenceSet } from '../../src/band/crowd/reference.ts';
export function parseMotion(raw: unknown): ReferenceSet;
export function readMotion(filename?: string): ReferenceSet | undefined;
export const layerJoints: readonly string[];
export function combineMotion(
  step: ReferenceClip,
  upper: ReferenceClip,
): ReturnType<typeof loopRoutine> & { pair: { step: string; upper: string; steps: number; gestures: number } };
export function upperRoutine(
  clip: ReferenceClip,
): ReturnType<typeof loopRoutine> & { upperOnly: true; recordedSeconds: number };
export function loopRoutine(clip: ReferenceClip): {
  name: string;
  beats: number;
  seconds: number;
  sampleRate: number;
  pose(beat: number): Pose;
};
