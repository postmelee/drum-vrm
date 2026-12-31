import type { Listener } from '../../src/band/crowd/people.ts';
import type { Response } from '../../src/band/crowd/drive.ts';

export function planRoutes(people: Listener[], cues: Response, paths: Int16Array): void;
export function planCover(people: Listener[], cues: Response, paths: Int16Array): NonNullable<Response['cover']>;
export function coverRisk(
  people: Listener[],
  cues: Response,
  paths: Int16Array,
): {
  samples: number;
  peak: number;
  energy: number;
};
