import { readFileSync as read, writeFileSync as write, renameSync, mkdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { createHash } from 'node:crypto';
import { parseArgs } from 'node:util';
import { build } from 'vite';
import { selectStageOrder, stageOrderCode } from '../src/band/stage-order.ts';
import { gearDefaults, kitModels, selectGear, stringModels } from '../src/band/gear/catalog.ts';

const { values, positionals } = parseArgs({
  options: {
    audience: { type: 'boolean' },
    instruments: { type: 'string' },
    kit: { type: 'string' },
    'stage-order': { type: 'string' },
    'drum-part': { type: 'string' },
    'list-instruments': { type: 'boolean' },
  },
  allowPositionals: true,
});
if (values['list-instruments']) {
  if (positionals.length || Object.keys(values).length > 1) throw Error('Use --list-instruments by itself.');
  console.log(JSON.stringify({ defaults: gearDefaults, strings: stringModels, kits: kitModels }, null, 2));
  process.exit(0);
}
if (positionals.length > 1) throw Error('Expected at most one take name.');
const name = positionals[0] ?? 'take';
if (!/^[\w-]{1,64}$/.test(name)) throw Error('Use the same take name as band:prepare.');
const dir = resolve('.local/band.noindex', name);
const source = read(join(dir, 'project.json'));
const project = JSON.parse(source);
const params = new URLSearchParams();
for (const key of ['kit', 'instruments']) if (values[key] !== undefined) params.set(key, values[key]);
const gear = selectGear(project, params);
const order = stageOrderCode(selectStageOrder(project, values['stage-order']));
const hash = b => createHash('sha256').update(b).digest('hex');
const wasm = read('src/wasm/drum_engine_bg.wasm');
if (hash(wasm) !== project.wasm) throw Error('Engine changed. Run band:prepare again.');
const midi = project.midiSha256 ? read(join(dir, 'score.mid')) : undefined;
if (midi && hash(midi) !== project.midiSha256) throw Error('MIDI changed. Prepare again.');
let drumPart;
if (values['drum-part'] !== undefined) {
  if (!midi) throw Error('Prepare this take again to enable drum import.');
  const { packDrumPart } = await import('./band-part.mjs');
  drumPart = await packDrumPart(values['drum-part'], project, midi, wasm);
}
// Independent one-file build. It never calls the production Vite config or
// writes the public directory. Inline bytes also work with file:// offline.
const result = await build({
  configFile: false,
  publicDir: false,
  cacheDir: '.local/band.noindex/cache',
  define: {
    'import.meta.env.SEARCH_SCORES': 'false',
    'import.meta.env.SEARCH_VIDEOS': 'false',
    'import.meta.env.STUDIO_BETA': 'false',
  },
  build: {
    target: 'es2022',
    write: false,
    cssCodeSplit: false,
    cssMinify: false,
    reportCompressedSize: false,
    lib: { entry: resolve('src/band/main.ts'), formats: ['es'], name: 'BandStudio' },
    rolldownOptions: { output: { codeSplitting: false } },
  },
});
const assets = [result].flat().flatMap(r => r.output);
const code = assets.find(x => x.type === 'chunk' && x.isEntry).code;
const css = assets
  .filter(x => x.fileName.endsWith('.css'))
  .map(x => x.source)
  .join('\n');
const files = [];
function add(id, bytes, digest) {
  if (digest && hash(bytes) !== digest) throw Error('Private asset changed. Prepare again.');
  files.push('<script id="' + id + '" type="application/octet-stream">' + bytes.toString('base64') + '</script>');
}
add('wasm', wasm);
add('kit', read('public/models/innerscene-drum-kit.glb'), project.kitHash);
const recording = read(join(dir, 'recording'));
const prepared = read(join(dir, 'drums'));
add('project', source);
add('gear-defaults', Buffer.from(JSON.stringify(gear)));
add('stage-order', Buffer.from(order));
add('prepared', prepared, project.drumHash);
if (midi) add('score-midi', midi, project.midiSha256);
if (drumPart) add('drum-document', drumPart);
add(
  'notices',
  Buffer.from([read(join(dir, 'model-credits'), 'utf8'), read('public/licenses.txt', 'utf8')].join('\n\n')),
);
add('mix', recording, project.audioHash);
if (values.audience) {
  const { embedFloor } = await import('./audience/live-assets.mjs');
  await embedFloor(add, project, recording, prepared);
}
project.models.forEach((digest, i) => add('actor' + i, read(join(dir, 'actor-' + i + '.vrm')), digest));
const destination = join(dir, 'Band Studio.html');
const html =
  '<!doctype html><html lang="ko" data-theme="dark"><head><meta charset="utf-8">' +
  '<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer">' +
  '<meta name="project-sha256" content="' +
  hash(source) +
  '">' +
  '<title>Band Studio</title><style>' +
  css +
  '</style></head><body><main id="app"></main>' +
  files.join('') +
  '<script type="module">' +
  code.replace(/<\/script/gi, '<\\/script') +
  '</script></body></html>';
mkdirSync(dir, { recursive: true });
write(destination + '.partial', html);
renameSync(destination + '.partial', destination);
console.log('Stage order from audience left', order);
console.log('Private studio', destination);
