import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { gzipSync } from 'node:zlib';
import { build } from 'vite';
import { loadFloor } from './load-floor.mjs';

const local = file => fileURLToPath(new URL(file, import.meta.url));
const pack = bytes => gzipSync(bytes, { level: 4 }).toString('base64');

// Only the prepared numerical floor crosses into this offline viewer. Never
// copy or execute the studio's player, score, recording or private avatars.
export async function rimPage({ duration, cues, paths }) {
  if (!cues.catches?.length)
    throw Error('This take has no two-handed catches. Rebuild the studio with --audience or choose another take.');
  const payload = JSON.stringify({
    floor: pack(JSON.stringify({ duration, cues })),
    paths: pack(Buffer.from(paths.buffer, paths.byteOffset, paths.byteLength)),
  });
  const result = await build({
    configFile: false,
    publicDir: false,
    build: {
      target: 'es2022',
      write: false,
      lib: { entry: local('rim-controls.mjs'), formats: ['es'], name: 'RimStudy' },
      rolldownOptions: { output: { codeSplitting: false } },
    },
  });
  const { code } = [result]
    .flat()
    .flatMap(r => r.output)
    .find(o => o.isEntry);
  return readFileSync(local('rim-study.html'), 'utf8')
    .replace('<!-- css -->', () => '<style>' + readFileSync(local('rim-study.css'), 'utf8') + '</style>')
    .replace('<!-- data -->', () => '<script id="data" type="application/json">' + payload + '</script>')
    .replace(
      '<!-- license -->',
      () =>
        '<script type="text/plain">' +
        readFileSync(local('../../node_modules/three/LICENSE'), 'utf8') +
        '</script>',
    )
    .replace(
      '<!-- js -->',
      () => '<script type="module">' + code.replace(/<\/script/gi, '<\\/script') + '</script>',
    );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { positionals } = parseArgs({ allowPositionals: true });
  const [name, target] = positionals;
  if (!name || positionals.length > 2 || (target !== undefined && !target.endsWith('.html')))
    throw Error('Expected a local take name and an optional HTML destination.');
  const floor = loadFloor(name);
  const output = target ?? join('.local/band.noindex', name, 'Hands.html');
  writeFileSync(output + '.partial', await rimPage(floor));
  renameSync(output + '.partial', output);
  console.log('Wrote', floor.cues.catches.length, 'two-handed catches.');
}
