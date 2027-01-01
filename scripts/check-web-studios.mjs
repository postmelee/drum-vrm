// Run on the static site that Pages will upload. Never serve a local take.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { makeStudioSample } from './studio-sample.mjs';

const read = file => readFileSync(join('dist', file));
const text = file => read(file).toString('utf8');
const json = file => JSON.parse(text(file));
const sha = data => createHash('sha256').update(data).digest('hex');
const files = readdirSync('dist', { recursive: true }).map(file => file.replaceAll('\\', '/'));
const routes = ['band', 'strings', 'instruments'];
const pages = ['index.html', ...routes.map(route => route + '/index.html')];
assert.deepEqual(files.filter(name => name.endsWith('.html')).sort(), pages.sort());
for (const route of routes) {
  const html = text(route + '/index.html');
  assert.ok(html.includes('data-studio-web="' + route + '"'));
  assert.ok(!html.includes('application/octet-stream'));
}
for (const page of pages) {
  const urls = [...text(page).matchAll(/(?:src|href)="\/drum-vrm\/(assets\/[^"]+)"/g)];
  assert.ok(urls.length, page);
  for (const [, name] of urls) assert.ok(files.includes(name), name);
}

assert.deepEqual(readdirSync('dist/sample').sort(), ['concert.json', 'drums.json', 'mix.wav', 'score.mid']);
const { project, actors, revision, pulses, notices } = json('sample/concert.json');
const drums = json('sample/drums.json');
const sample = makeStudioSample();
assert.equal(project.title, sample.title);
assert.equal(sha(sample.audio), project.audioHash);
assert.equal(sha(JSON.stringify(project)), revision);
assert.equal(sha(read('sample/mix.wav')), project.audioHash);
assert.equal(sha(read('sample/drums.json')), project.drumHash);
assert.equal(sha(read('sample/score.mid')), project.midiSha256);
assert.equal(sha(read('models/innerscene-drum-kit.glb')), project.kitHash);
assert.ok(files.some(name => name.endsWith('.wasm') && sha(read(name)) === project.wasm));
assert.deepEqual(project.parts.map(part => part.kind), ['guitar', 'bass']);
assert.equal(project.models.length, actors.length);
actors.forEach((id, i) => {
  assert.match(id, /^[a-z0-9-]+$/);
  const path = 'characters/' + id;
  const pinned = json(path + '-provenance.json');
  assert.equal(project.models[i], pinned.sha256);
  assert.equal(sha(read(path + '.vrm')), pinned.sha256);
  assert.ok(notices.includes(text(path + '-NOTICE.txt').trim()));
});
assert.ok(drums.plan.hits.length && drums.plan.hits.every(hit => hit.limb != null));
assert.deepEqual(pulses, drums.plan.hits.map(({ time, velocity, instrument }) => ({ time, velocity, instrument })));
console.log('Verified four entry pages and the shared sample:', project.title, pulses.length, 'hits.');
