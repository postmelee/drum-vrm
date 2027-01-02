import { expect, it } from 'vitest';
import { makeStudioSample } from '../scripts/studio-sample.mjs';
import { readScore, unpack } from '../src/band/score';

it('opens the web sample with two editable string parts and a synchronized drum kit', () => {
  const { title, tab, audio } = makeStudioSample();
  const gp = readScore(tab);
  const tempoMap = [{ tick: 0, time: 0, microsecondsPerQuarter: 60_000_000 / gp.score.tempo }];
  const show = unpack(gp, { ppq: gp.division, tempoMap, sourceEvents: [] }, false);
  expect(show.title).toBe(title);
  expect(show.parts.map(p => p.kind)).toEqual(['guitar', 'bass']);
  const [guitar, bass] = show.parts;
  expect(guitar.frames.some(f => f.notes.length === 3)).toBe(true);
  expect(guitar.frames.some(f => f.notes.length === 2)).toBe(true);
  expect(new Set(guitar.frames.map(f => f.pick))).toEqual(new Set([-1, 1]));
  expect(bass.frames.every(f => f.notes.length === 1)).toBe(true);
  expect(gp.drums).toEqual([2]);
  const kit = gp.attacks[gp.drums[0]];
  expect(kit.map(h => h.pitch)).toEqual(expect.arrayContaining([36, 38, 42, 49]));

  const wav = new DataView(audio.buffer, audio.byteOffset, audio.byteLength);
  const rate = wav.getUint32(24, true);
  expect([wav.getUint16(20, true), wav.getUint16(22, true), rate, wav.getUint16(34, true)])
    .toEqual([1, 1, 32000, 16]);
  expect(wav.getUint32(40, true)).toBe(audio.byteLength - 44);
  const pcm = new Int16Array(audio.buffer, audio.byteOffset + 44);
  const lead = 0.5;
  expect(pcm.subarray(0, lead * rate).every(v => v === 0)).toBe(true);
  expect(pcm.every(v => Math.abs(v) <= 31000)).toBe(true);
  expect(pcm.length / rate).toBeCloseTo(lead + guitar.frames.at(-1)!.end, 4);
  expect(pcm.length / rate).toBeCloseTo(lead + bass.frames.at(-1)!.end, 4);

  // A downbeat and the final chord must both be audible at the score time.
  for (const t of show.bars) {
    const start = Math.round((lead + t) * rate);
    expect(pcm.subarray(start, start + 0.04 * rate).some(v => Math.abs(v) > 10000)).toBe(true);
  }
});
