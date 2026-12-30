import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { gzipSync } from 'node:zlib';
import { build } from 'vite';
import { contactVisits, recordedPairs } from './traffic.mjs';
import { listeners } from '../../src/band/crowd/people.ts';
import { pathReader } from '../../src/band/crowd/flow.ts';
import { contactCamera } from '../../src/band/crowd/contact-camera.ts';
import { loadFloor } from './load-floor.mjs';

const { positionals } = parseArgs({ allowPositionals: true });
const [name, output] = positionals;
if (positionals.length !== 2 || !output?.endsWith('.html'))
  throw Error('Expected a local take name and HTML destination.');
const { duration, cues, paths } = loadFloor(name);
const people = listeners();
const path = pathReader(paths, people.length);
const { events } = contactCamera(cues, paths, people.length);
const featured = new Set(events.map(({ a, b, time }) => [a, b, time].join('/')));
const pairs = [];
for (const row of recordedPairs(cues, path)) {
  const { a, b, time } = row;
  // Find the other bodies actually involved in a second contact. This only
  // controls visibility, never the recorded paths, poses or applied forces.
  const around = [
    ...new Set(
      [a, b].flatMap(id =>
        cues.impacts[id]
          .filter(
            other =>
              other.other !== a && other.other !== b && other.time >= time - 0.36 && other.time <= time + 0.68,
          )
          .map(other => other.other),
      ),
    ),
  ];
  pairs.push({ ...row, around, highlight: featured.has([a, b, time].join('/')) });
}
if (!pairs.length) throw Error('The take contains no contact events. Rebuild a take with audience motion.');
pairs.sort((a, b) => a.time - b.time);
const visits = contactVisits(cues, path);
const pack = b => gzipSync(b, { level: 4 }).toString('base64');
const data = JSON.stringify({
  scores: pack(JSON.stringify({ duration, cues, pairs, visits })),
  paths: pack(Buffer.from(paths.buffer)),
});
const local = file => fileURLToPath(new URL(file, import.meta.url));
const result = await build({
  configFile: false,
  publicDir: false,
  build: {
    target: 'es2022',
    write: false,
    lib: { entry: local('impact-controls.mjs'), formats: ['es'], name: 'Impact' },
    rolldownOptions: { output: { codeSplitting: false } },
  },
});
const code = [result]
  .flat()
  .flatMap(r => r.output)
  .find(o => o.isEntry).code;
const page = readFileSync(local('impact.html'), 'utf8')
  .replace('<!-- styles -->', () => '<style>' + readFileSync(local('impact.css'), 'utf8') + '</style>')
  .replace('<!-- floor -->', () => '<script id="data" type="application/json">' + data + '</script>')
  .replace(
    '<!-- player -->',
    () => '<script type="module">' + code.replace(/<\/script/gi, '<\\/script') + '</script>',
  )
  .replace(
    '<!-- license -->',
    () =>
      '<script type="text/plain">' + readFileSync(local('../../node_modules/three/LICENSE'), 'utf8') + '</script>',
  );
writeFileSync(output + '.partial', page);
renameSync(output + '.partial', output);
console.log(
  'Wrote',
  pairs.length,
  'impacts and',
  events.length,
  'featured views with',
  visits.length,
  'complete visits.',
);
