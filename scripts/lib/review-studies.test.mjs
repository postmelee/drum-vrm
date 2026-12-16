import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as demos from '../../src/demo.ts';
import * as wasm from '../../src/wasm/drum_engine.js';
import { regressionTimes, reviewStudy, studyIds, preservesArrangement } from './review-studies.mjs';

test('dense review includes pre-roll and subframe reversals without modifying the score', () => {
  assert.ok(regressionTimes('studio').includes(-86 / 480));
  const full = regressionTimes('transparent-girl');
  for (const time of [15 + 440/960, 18587/960, 19.35, 19 + 368/960, 41 + 664/960, 178.225]) {
    assert.ok(full.includes(time), String(time));
  }
  assert.deepEqual(full, [...new Set(full)].sort((a,b) => a-b));
});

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
