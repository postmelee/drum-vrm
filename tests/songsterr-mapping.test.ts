import { readFileSync } from 'node:fs';
import { beforeAll, expect, it } from 'vitest';
import { initSync, inspect_midi, plan_midi, Performance } from '../src/wasm/drum_engine';
import { makeSongsterrStudy } from './songsterr-fixture';
import type { Hit, PerformancePlan } from '../src/types';
import { synthesizePcm } from '../src/audio';
import { createTimelineNotes } from '../src/timeline';
import { createHitResponseTrack, evaluateHitResponse } from '../src/hit-response';

beforeAll(() => initSync({ module: readFileSync(new URL('../src/wasm/drum_engine_bg.wasm', import.meta.url)) }));

const strike = (id: number, time: number, note: number, instrument: Hit['instrument'], articulation: string): Hit =>
  ({ id, time, note, instrument, articulation, pieceId: instrument, track: 0, tick: id * 96, channel: 9, limb: 0, target: [0,1,0], velocity: 99 });
const score = (...hits: Hit[]): PerformancePlan => ({ duration: 1, schemaVersion: 2, hits, diagnostics: [], kit: [], tempoCount: 1 });
const audible = (plan: PerformancePlan, start: number) => {
  const samples = synthesizePcm(plan, 8000).channels[0];
  const index = Math.round((0.5 + start) * 8000);
  return samples.slice(index, index + 80).some(sample => sample !== 0);
};

it('keeps half-open hits between closed and open decay and respects later pedal closures', () => {
  const half = strike(0, 0, 4, 'openHat', 'halfOpen');
  expect(createTimelineNotes(score(half))[0].name).toBe('Half-open hat');
  expect(audible(score(half), .14)).toBe(true);
  expect(audible(score(half), .25)).toBe(false);
  expect(audible(score(strike(0, 0, 5, 'openHat', 'open')), .25)).toBe(true);
  expect(audible(score(half, strike(1, .04, 6, 'pedalHat', 'footClose')), .18)).toBe(false);
});

it('damps the struck plate, including its previous tail, independently of the other crash', () => {
  const ring = strike(0, 0, 22, 'crash', 'crash');
  const choke = strike(1, .1, 23, 'crash', 'crashChoke');
  expect(createTimelineNotes(score(choke))[0].name).toBe('Crash L choke');
  expect(audible(score(ring, choke), .12)).toBe(true);
  expect(audible(score(ring, choke), .23)).toBe(false);
  expect(audible(score(choke, { ...ring, time: .1 }), .23)).toBe(false);
  expect(audible(score(choke, { ...ring, time: .2 }), .23)).toBe(true);
  expect(audible(score({ ...ring, pieceId: 'crashRight' }, choke), .23)).toBe(true);
  const response = createHitResponseTrack([ring, choke], 'crash');
  const sample = (at: number) => evaluateHitResponse(response, at, { enabled: true, strength: 1 });
  expect(sample(.23).tiltZ).toBe(0);
  expect(sample(.12).tiltZ).not.toBe(0);
  expect(sample(.23).tiltZ).toBe(0);
});

it.each([0, 1] as const)('imports format %i with explicit mapping and retains raw MIDI evidence', format => {
  const bytes = makeSongsterrStudy(format), before = Uint8Array.from(bytes);
  const info = JSON.parse(inspect_midi(bytes));
  expect(info.suggestedTracks).toEqual([format]);
  const selection = { tracks: info.suggestedTracks, channel: 9 };
  expect(() => plan_midi(bytes, JSON.stringify(selection))).toThrow();
  const plan: PerformancePlan = JSON.parse(plan_midi(bytes, JSON.stringify({ ...selection, mappingProfile: 'songsterrDownloader' })));
  expect(plan.hits.map(h => h.instrument)).toEqual(['snare', 'hihat', 'openHat', 'kick', 'tomMid', 'crash', 'tomLow']);
  expect(plan.hits.map(h => [h.note, h.timeUs, h.velocity])).toEqual(
    [0, 3, 5, 8, 12, 22, 87].map((key, i) => [key, i * 500_000, 80 + i]));
  expect(plan.sourceEvents).toHaveLength(14);
  expect(plan.sourceEvents!.filter(e => e.message.kind === 'noteOff')).toHaveLength(7);
  expect(plan.diagnostics.filter(d => d.code === 'UNMAPPED_NOTE')).toEqual([]);
  expect(bytes).toEqual(before);
  const run = Performance.from_json(JSON.stringify(plan));
  try {
    const times = [0, .5, 1.25, 2.8], poses = times.map(t => run.evaluate_at(t));
    for (const index of [3, 0, 2, 1]) expect(run.evaluate_at(times[index])).toEqual(poses[index]);
    expect(JSON.parse(run.plan_json()).sourceEvents).toEqual(plan.sourceEvents);
  } finally { run.free(); }
});
