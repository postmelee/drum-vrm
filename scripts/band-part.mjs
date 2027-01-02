import { readFileSync, statSync } from 'node:fs';
import { createServer } from 'vite';
import * as engine from '../src/wasm/drum_engine.js';

function loader() {
  return createServer({
    configFile: false,
    cacheDir: '.local/band.noindex/cache',
    server: { middlewareMode: true, ws: false, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
}

export async function packStringParts(paths, project, wasm) {
  const server = await loader();
  try {
    const { stringSession } = await server.ssrLoadModule('/src/strings/session.ts');
    const { checkStringSize } = await server.ssrLoadModule('/src/strings/part.ts');
    const texts = paths.map(path => {
      checkStringSize(statSync(path).size);
      return readFileSync(path, 'utf8');
    });
    engine.initSync({ module: wasm });
    // Keep the original score in the HTML so single-track resets work.
    const copy = { ...project, parts: project.parts.slice() };
    const session = await stringSession(copy, engine.plan_frets, () => {});
    return session.install(texts).map(i => {
      const doc = session.active[i];
      console.log('String Studio', doc.kind, doc.track, doc.edits.length, doc.edits.length === 1 ? 'edit' : 'edits');
      return Buffer.from(JSON.stringify(doc));
    });
  } finally { await server.close(); }
}

// Run the same source, motion and edit checks as the live import worker.
// The packed HTML contains only the private runtime result of this conversion.
export async function packDrumPart(path, project, midi, wasm) {
  const server = await loader();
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
