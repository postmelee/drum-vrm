import type { Listener } from '../../src/band/crowd/people.ts';
import type { Response } from '../../src/band/crowd/drive.ts';

export function guardFaces(people: Listener[], cues: Response, paths: Int16Array): [number, number][][];

export function guardPlan(people: Listener[], cues: Response, paths: Int16Array): Pick<Response, 'avoid' | 'guards'>;
