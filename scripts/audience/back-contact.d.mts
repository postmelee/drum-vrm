import type { Listener } from '../../src/band/crowd/people.ts';
import type { Response } from '../../src/band/crowd/drive.ts';
import type { outfit } from './live-assets.mjs';

export function fitCatches(people: Listener[], cues: Response, prepare: typeof outfit, paths?: Int16Array): void;
