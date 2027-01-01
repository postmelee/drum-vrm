import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Plugin } from 'vite';
import type { Show } from '../src/band/model.ts';

interface PublicSample {
  project: Show;
  actors: string[];
  audio: Uint8Array;
  prepared: string;
  midi: Uint8Array;
  notices: string;
}

// Keep the Node-only GP reader and planner out of client bundles. Never
// enumerate a take directory or copy a previous performance into the site.
async function sampleAssets() {
  const builder = await import(pathToFileURL(resolve('scripts/band-prepare.mjs')).href);
  const { project, actors, prepared, midi, audio, notices }: PublicSample = await builder.prepareSample();
  const source = JSON.stringify(project);
  const revision = createHash('sha256').update(source).digest('hex');
  const pulses = JSON.parse(prepared).plan.hits.map(
    ({ time, velocity, instrument }: { time: number; velocity: number; instrument: string }) =>
      ({ time, velocity, instrument }),
  );
  return new Map<string, [string, string | Uint8Array]>([
    ['concert.json', ['application/json', JSON.stringify({ project, actors, revision, notices, pulses })]],
    ['mix.wav', ['audio/wav', audio]],
    ['score.mid', ['audio/midi', midi]],
    ['drums.json', ['application/json', prepared]],
  ]);
}

export function publicStudios(): Plugin {
  let assets: ReturnType<typeof sampleAssets> | undefined;
  const load = () => assets ??= sampleAssets();
  let production = false;
  return {
    name: 'public-studios',
    configResolved(config) { production = config.command === 'build' && !config.isWorker; },
    async buildStart() {
      if (!production) return;
      for (const [name, [, source]] of await load()) {
        this.emitFile({ type: 'asset', fileName: 'sample/' + name, source });
      }
    },
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const prefix = server.config.base + 'sample/';
        if (!req.url?.startsWith(prefix)) return next();
        try {
          const item = (await load()).get(req.url.slice(prefix.length).split('?')[0]);
          if (!item) return next();
          res.setHeader('Content-Type', item[0]);
          res.end(item[1]);
        } catch (error) {
          assets = undefined;
          next(error);
        }
      });
    },
  };
}
