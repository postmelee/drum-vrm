// Build the instrument viewer independently. No take, private project or audio enters the file.
import { readFileSync as read, writeFileSync as write, mkdirSync, renameSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { build } from 'vite';
const dir = resolve('.local/band.noindex');
mkdirSync(dir, { recursive: true });
const result = await build({
  configFile: false,
  publicDir: false,
  cacheDir: join(dir, 'cache'),
  build: {
    target: 'es2022',
    write: false,
    cssCodeSplit: false,
    cssMinify: false,
    reportCompressedSize: false,
    lib: { entry: resolve('src/band/gallery/main.ts'), formats: ['es'], name: 'Gear' },
    rolldownOptions: { output: { codeSplitting: false } },
  },
});
const out = [result].flat().flatMap(b => b.output);
const code = out.find(e => e.type === 'chunk' && e.isEntry).code;
const css = out
  .filter(e => e.fileName.endsWith('.css'))
  .map(e => e.source)
  .join('\n');
const embed = (id, bin) =>
  '<script type="application/octet-stream" id="' + id + '">' + bin.toString('base64') + '</script>';
const metadata = JSON.parse(read('public/models/innerscene-provenance.json', 'utf8'));
const kit = read('public/models/innerscene-drum-kit.glb');
if (
  createHash('sha256').update(kit).digest('hex') !== metadata.files.find(f => f.file.endsWith('.glb')).sha256
)
  throw Error('Kit identity mismatch.');
const page =
  '<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>Band Studio · Instruments</title><style>' +
  css +
  '</style></head><body><main></main>' +
  embed('drums', kit) +
  embed('engine', read('src/wasm/drum_engine_bg.wasm')) +
  embed('credits', Buffer.concat([read('public/models/NOTICE.txt'), read('public/licenses.txt')])) +
  '<script type="module">' +
  code.replace(/<\/script/gi, '<\\/script') +
  '</script></body></html>';
const dest = join(dir, 'Instruments.html');
write(dest + '.partial', page);
renameSync(dest + '.partial', dest);
console.log(dest);
