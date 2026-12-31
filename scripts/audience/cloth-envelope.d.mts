import type { Pose } from './floor-rig.mjs';
import type { Listener } from '../../src/band/crowd/people.ts';
import type { outfit } from './live-assets.mjs';

type Surface = {
  id: number;
  body: unknown[];
  arms: unknown[][];
  scale: number;
  head: number[];
  wrists: number[][];
};
export function envelopes(
  dress: typeof outfit,
): (listener: Listener, frame: { mark: { x: number; z: number; yaw: number }; pose: Pose }) => Surface;
export function clearance(
  arm: Surface,
  side: number,
  other: Surface,
  margin: number,
  contact?: boolean | 'wrist',
  elbow?: boolean,
): { gap: number; other: number; band: number; touch: number; side: number } | undefined;
