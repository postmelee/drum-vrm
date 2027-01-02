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
    motion: { type: 'string' },
    instruments: { type: 'string' },
    kit: { type: 'string' },
    'stage-order': { type: 'string' },
    'drum-part': { type: 'string' },
    'string-part': { type: 'string', multiple: true },
    'strings-only': { type: 'boolean' },
    'with-strings': { type: 'boolean' },
    player: { type: 'string' },
    'list-instruments': { type: 'boolean' },
  },
  allowPositionals: true,
});
if (values.motion !== undefined && !values.audience) throw Error('Use --motion with --audience.');
const stringsOnly = !!values['strings-only'];
const paired = !!values['with-strings'];
if (stringsOnly && (values.audience || values.kit || paired))
  throw Error('Use --audience, --kit and --with-strings with band:studio.');
if (!stringsOnly && !paired && values.player !== undefined)
  throw Error('Select the opening player in String Studio.');
if (values['list-instruments']) {
  if (positionals.length || Object.keys(values).length > (stringsOnly ? 2 : 1)) throw Error('Use --list-instruments by itself.');
  console.log(JSON.stringify({ defaults: gearDefaults, strings: stringModels, kits: kitModels }, null, 2));
  process.exit(0);
}
if (positionals.length > 1) throw Error('Expected at most one take name.');
const name = positionals[0] ?? 'take';
if (!/^[\w-]{1,64}$/.test(name)) throw Error('Use the same take name as band:prepare.');
const dir = resolve('.local/band.noindex', name);
const source = read(join(dir, 'project.json'));
const project = JSON.parse(source);
const player = Number(values.player ?? 1);
if ((stringsOnly || paired) && (!Number.isInteger(player) || player < 1 || player > project.parts.length))
  throw Error('Choose a player between 1 and ' + project.parts.length + '.');
const params = new URLSearchParams();
for (const key of ['kit', 'instruments']) if (values[key] !== undefined) params.set(key, values[key]);
const gear = selectGear(project, params);
const order = stageOrderCode(selectStageOrder(project, values['stage-order']));
const hash = b => createHash('sha256').update(b).digest('hex');
const wasm = read('src/wasm/drum_engine_bg.wasm');
if (hash(wasm) !== project.wasm) throw Error('Engine changed. Run band:prepare again.');
const midi = project.midiSha256 ? read(join(dir, 'score.mid')) : undefined;
if (midi && hash(midi) !== project.midiSha256) throw Error('MIDI changed. Prepare again.');
let documents = [];
if (values['string-part']?.length) {
  const { packStringParts } = await import('./band-part.mjs');
  documents = await packStringParts(values['string-part'], project, wasm);
}
let drumPart;
if (values['drum-part'] !== undefined) {
  if (!midi) throw Error('Prepare this take again to enable drum import.');
  const { packDrumPart } = await import('./band-part.mjs');
  drumPart = await packDrumPart(values['drum-part'], project, midi, wasm);
}

// Rebuild the corrected drum motion once. Only the small accent track
// crosses into String Studio. Each page can still be opened by itself.
console.log('Stage order from audience left', order);
if (stringsOnly || paired) await assemble(true);
if (!stringsOnly) await assemble(false);

async function assemble(solo) {
  const title = solo ? 'String Studio' : 'Band Studio';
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
      lib: {
        entry: resolve(solo ? 'src/strings/main.ts' : 'src/band/main.ts'),
        formats: ['es'], name: title.replace(' ', ''),
      },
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
  const recording = read(join(dir, 'recording'));
  const prepared = read(join(dir, 'drums'));
  add('project', source);
  add('gear-defaults', Buffer.from(JSON.stringify(gear)));
  add('stage-order', Buffer.from(order));
  documents.forEach((doc, i) => add('string-document-' + i, doc));
  if (solo) {
    // Reproduce the ensemble's body accents without loading the drummer,
    // drum kit, stick paths or the rest of the scene in the string editor.
    if (hash(prepared) !== project.drumHash) throw Error('Private asset changed. Prepare again.');
    const drums = JSON.parse(drumPart ? JSON.parse(drumPart).prepared : prepared);
    const pulses = drums.plan.hits.map(({ time, velocity, instrument }) => ({ time, velocity, instrument }));
    add('pulses', Buffer.from(JSON.stringify(pulses)));
    add('opening-player', Buffer.from(String(player - 1)));
  } else {
    add('kit', read('public/models/innerscene-drum-kit.glb'), project.kitHash);
    add('prepared', prepared, project.drumHash);
    if (midi) add('score-midi', midi, project.midiSha256);
    if (drumPart) add('drum-document', drumPart);
  }
  add(
    'notices',
    Buffer.from([read(join(dir, 'model-credits'), 'utf8'), read('public/licenses.txt', 'utf8')].join('\n\n')),
  );
  add('mix', recording, project.audioHash);
  if (!solo && values.audience) {
    const { embedFloor } = await import('./audience/live-assets.mjs');
    const { readMotion } = await import('./audience/motion-bank.mjs');
    await embedFloor(add, project, recording, prepared, readMotion(values.motion));
  }
  project.models.forEach((digest, i) => {
    const first = solo ? 1 : 0;
    if (solo && (i < first || i > project.parts.length)) return;
    const data = read(join(dir, 'actor-' + i + '.vrm'));
    if (project.models.indexOf(digest, first) === i) add('actor' + i, data, digest);
    else if (hash(data) !== digest) throw Error('Private asset changed. Prepare again.');
  });
  const destination = join(dir, title + '.html');
  const html =
    '<!doctype html><html lang="ko" data-theme="dark"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer">' +
    '<meta name="project-sha256" content="' +
    hash(source) +
    '">' +
    (!solo && paired ? '<meta name="string-studio" content="paired">' : '') +
    '<title>' + title + '</title><style>' +
    css +
    '</style></head><body><main id="app"></main>' +
    files.join('') +
    '<script type="module">' +
    code.replace(/<\/script/gi, '<\\/script') +
    '</script></body></html>';
  mkdirSync(dir, { recursive: true });
  write(destination + '.partial', html);
  renameSync(destination + '.partial', destination);
  console.log('Private studio', destination);
}
