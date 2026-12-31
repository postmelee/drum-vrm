import { readFileSync, statSync } from 'node:fs';
import { createServer } from 'vite';
import * as engine from '../src/wasm/drum_engine.js';

// Run the same source, motion and edit checks as the live import worker.
// The packed HTML contains only the private runtime result of this conversion.
export async function packDrumPart(path, project, midi, wasm) {
  const server = await createServer({
    configFile: false,
    cacheDir: '.local/band.noindex/cache',
    server: { middlewareMode: true, ws: false, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  try {
    const { convertDrumPart } = await server.ssrLoadModule('/src/band/part-conversion.ts');
    const { checkPartSize } = await server.ssrLoadModule('/src/drum-part.ts');
    checkPartSize(statSync(path).size);
    engine.initSync({ module: wasm });
    const part = await convertDrumPart(readFileSync(path, 'utf8'), project, midi, engine);
    const plan = JSON.parse(part.prepared).plan;
    console.log('Drum Studio', part.motionMode, plan.hits.length, 'hits', part.digest);
    return Buffer.from(JSON.stringify(part));
  } finally { await server.close(); }
}
