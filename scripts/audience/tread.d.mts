import type { Listener } from '../../src/band/crowd/people.ts';
import type { Response, Footfalls } from '../../src/band/crowd/drive.ts';

export function planSteps(people: Listener[], cues: Response, paths: Int16Array, from?: number, to?: number): Footfalls;
