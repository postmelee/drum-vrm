import type { Listener } from '../../src/band/crowd/people.ts';
import type { Response } from '../../src/band/crowd/drive.ts';
import type { GestureRoom, IdleRoom } from '../../src/band/crowd/gesture-room.ts';
import type { outfit } from './live-assets.mjs';

export function fitGestureRoom(
  people: Listener[],
  cues: Response,
  paths: Int16Array,
  dress: typeof outfit,
): GestureRoom[];

export function fitIdleRoom(
  people: Listener[],
  cues: Response,
  paths: Int16Array,
  dress: typeof outfit,
): IdleRoom[];

export const fitIdleReach: typeof fitIdleRoom;
