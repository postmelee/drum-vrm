import type { Catch } from '../../src/band/crowd/rim-pressure.ts';
import type { Listener } from '../../src/band/crowd/people.ts';
import type { choreograph } from '../../src/band/crowd/choreography.ts';
export function exportCatch(
  event: Catch & { lo: number; hi: number },
  people: Listener[],
  acts: ReturnType<typeof choreograph>,
  natural: boolean,
): Promise<ArrayBuffer>;
