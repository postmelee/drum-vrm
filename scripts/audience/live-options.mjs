import { parseArgs } from 'node:util';
import { resolve } from 'node:path';
import { breaks } from './breaks.mjs';
import { readMotion, loopRoutine } from './motion-bank.mjs';

export function liveOptions() {
  const { values } = parseArgs({
    options: {
      output: { type: 'string', default: 'Live' },
      motion: { type: 'string' },
    },
  });
  if (!/^[\w-]{1,64}$/.test(values.output)) throw Error('Choose a simple output folder name.');
  const dir = resolve('.local/audience.noindex', values.output);
  const reference = readMotion(values.motion);
  const solos = reference ? reference.clips.map(loopRoutine) : breaks;
  if (solos.some(s => /^(entrants|club)$/i.test(s.name))) throw Error('Choose a unique name for each movement.');
  return { dir, reference, solos };
}
