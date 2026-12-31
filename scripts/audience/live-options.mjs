import { parseArgs } from 'node:util';
import { resolve } from 'node:path';
import { breaks } from './breaks.mjs';
import { combineMotion, readMotion, loopRoutine, upperRoutine } from './motion-bank.mjs';

const styles = [0, 5, 2, 1, 7, 4, 9, 3, 0, 6, 8];

export function liveOptions() {
  const { values } = parseArgs({
    options: {
      output: { type: 'string', default: 'Live' },
      motion: { type: 'string' },
      mix: { type: 'string', multiple: true },
    },
  });
  if (!/^[\w-]{1,64}$/.test(values.output)) throw Error('Choose a simple output folder name.');
  const dir = resolve('.local/audience.noindex', values.output);
  const reference = readMotion(values.motion);
  const solos = reference ? reference.clips.filter(clip => !clip.upperOnly).map(loopRoutine) : breaks;
  if ((reference?.clips ?? solos).some(s => /^(entrants|club)$/i.test(s.name)))
    throw Error('Choose a unique name for each movement.');
  const layers = (reference?.clips ?? []).filter(clip => clip.upperOnly).map(upperRoutine);
  const costume = (move, i) => ({ ...move, style: styles[i % styles.length] });
  if (values.mix?.length) {
    if (!reference) throw Error('Supply --motion for a mix.');
    const pairs = [...new Set(values.mix)].map(request => {
      const [base, name, ...rest] = request.split('+');
      const i = solos.findIndex(s => s.name === base);
      const step = reference.clips.find(c => c.name === base);
      const layer = reference.clips.find(c => c.name === name && c.upperOnly);
      if (i < 0 || !step || !layer || rest.length)
        throw Error('Expected --mix StepName+UpperName from the motion bank.');
      return costume(combineMotion(step, layer), i);
    });
    return { dir, reference, solos: [], layers: [], pairs };
  }
  return { dir, reference, solos: solos.map(costume), layers: layers.map(costume), pairs: [] };
}
