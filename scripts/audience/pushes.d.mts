import type { Listener } from '../../src/band/crowd/people.ts';
import type { Response } from '../../src/band/crowd/drive.ts';
import type { Push } from '../../src/band/crowd/neighbours.ts';

export function planPushes(people: Listener[], cues: Response, paths: Int16Array): Push[][];
