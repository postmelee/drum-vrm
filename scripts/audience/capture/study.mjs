import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { build } from 'vite';
import { measureDirections } from './fidelity.mjs';
import { readMotion } from '../motion-bank.mjs';

const {
  positionals: [input, diagnostic, output],
} = parseArgs({ allowPositionals: true });
if (!output?.endsWith('.html')) throw Error('Expected a bank, fit diagnostics and an HTML destination.');
const bank = readMotion(input);
const evidence = JSON.parse(readFileSync(diagnostic, 'utf8'));
const clips = bank.clips.map(clip => {
  const { points, confidence, start, direction, edits = [] } = evidence[clip.name] ?? {};
  for (const rows of [points, confidence]) {
    if (
      !Array.isArray(rows) ||
      rows.length !== clip.frames.length ||
      rows.some(
        row =>
          !Array.isArray(row) ||
          row.length !== 15 ||
          row.some(p => !Array.isArray(p) || p.length !== 3 || !p.every(Number.isFinite)),
      )
    )
      throw Error('Incompatible observations for ' + clip.name);
  }
  if (![direction, start].every(Number.isFinite)) throw Error('Missing camera orientation.');
  if (
    !Array.isArray(edits) ||
    edits.some(
      row =>
        !Array.isArray(row) ||
        row.length !== 3 ||
        !row.every(Number.isFinite) ||
        !Number.isInteger(row[0]) ||
        row[0] < 0 ||
        row[0] >= 15 ||
        row[1] > row[2],
    )
  )
    throw Error('Invalid corrected time range.');
  return { ...clip, points, confidence, start, direction, edits };
});
console.table(measureDirections(clips));
const local = file => fileURLToPath(new URL(file, import.meta.url));
const result = await build({
  configFile: false,
  publicDir: false,
  build: {
    target: 'es2022',
    write: false,
    lib: { entry: local('comparison.mjs'), formats: ['es'], name: 'Comparison' },
    rolldownOptions: { output: { codeSplitting: false } },
  },
});
const code = [result]
  .flat()
  .flatMap(r => r.output)
  .find(o => o.isEntry).code;
const page = readFileSync(local('comparison.html'), 'utf8')
  .replace(
    '<!-- joints -->',
    () => '<script id="data" type="application/json">' + JSON.stringify(clips).replaceAll('<', '\\u003c') + '</script>',
  )
  .replace('<!-- player -->', () => '<script type="module">' + code.replace(/<\/script/gi, '<\\/script') + '</script>')
  .replace(
    '<!-- license -->',
    () =>
      '<script type="text/plain">' + readFileSync(local('../../../node_modules/three/LICENSE'), 'utf8') + '</script>',
  );
writeFileSync(output + '.partial', page);
renameSync(output + '.partial', output);
console.log('Wrote', clips.length, 'motion comparisons.');
