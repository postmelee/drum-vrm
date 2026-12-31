import type { Listener } from '../../src/band/crowd/people.ts';
import type { Response } from '../../src/band/crowd/drive.ts';
import type { pathReader } from '../../src/band/crowd/flow.ts';

export const region: { x: number; z: number; rx: number; rz: number };
export function contactVisits(
  cues: Response,
  path: ReturnType<typeof pathReader>,
): {
  a: number;
  b: number;
  time: number;
  x: number;
  z: number;
  around: number[];
  trip: { start: number; end: number; spans: [number, number][]; events: { time: number; other: number }[] };
}[];
export function inside(x: number, z: number): number;
export function recordedPairs(
  cues: Response,
  path: ReturnType<typeof pathReader>,
): { a: number; b: number; time: number; x: number; z: number; pit: boolean }[];
export function traffic(
  people: Listener[],
  cues: Response,
  paths: Int16Array,
): {
  observedVisits: number;
  observedVisitors: number;
  completeCrossings: number;
  returningVisitors: number;
  returningFromCrowd: number;
  impactPairs: number;
  centralPairs: number;
  centralWithTwoVisitors: number;
  centralWithOneVisitor: number;
};
