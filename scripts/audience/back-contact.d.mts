import type { Listener } from '../../src/band/crowd/people.ts';
import type { Response } from '../../src/band/crowd/drive.ts';
import type { Catch, Support, PalmSeat } from '../../src/band/crowd/rim-pressure.ts';
import type { outfit } from './live-assets.mjs';

export function alternatePads(
  people: Listener[],
  prepare: typeof outfit,
): (hold: Catch | Support, side: number, more?: boolean) => Iterable<PalmSeat>;
export function fitCatches(people: Listener[], cues: Response, prepare: typeof outfit, paths?: Int16Array): void;
