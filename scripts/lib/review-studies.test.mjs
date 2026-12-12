import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as demos from '../../src/demo.ts';
import * as wasm from '../../src/wasm/drum_engine.js';
import { reviewStudy, studyIds, preservesArrangement } from './review-studies.mjs';

test('catalog reads the reviewed MIDI and all three authored scores with their own mappings', () => {
  wasm.initSync({ module: readFileSync(new URL('../../src/wasm/drum_engine_bg.wasm', import.meta.url)) });
  assert.deepEqual(studyIds(), ['posture','interpretation']);
  assert.throws(() => studyIds('studio,studio'));
  const catalog = studyIds('catalog').map(id => reviewStudy(id,demos,wasm));
  assert.deepEqual(catalog.map(s => s.source.hits.length), [53,193,82,1720]);
  const song = catalog.at(-1);
  const plan = structuredClone(song.source);
  // The final right crash is realized during assignment.
  const crashes = plan.hits.slice(-3).filter(hit => hit.instrument === 'crash');
  assert.equal(crashes.length, 2);
  crashes[0].pieceId = 'crash';
  crashes[1].pieceId = 'crashRight';
  assert.ok(preservesArrangement(song, plan));
  crashes[1].pieceId = 'crash';
  assert.equal(preservesArrangement(song, plan), false);
  crashes[1].pieceId = 'crashRight';
  plan.hits[121].timeUs++;
  assert.equal(preservesArrangement(song, plan), false);
});
