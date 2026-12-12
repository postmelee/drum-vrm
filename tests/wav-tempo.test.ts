import { describe, expect, it } from 'vitest';
import type { PerformancePlan } from '../src/types';
import { inspectWav } from '../src/wav';
import { readWavTempos, suggestWavOffset, type WavTempo } from '../src/wav-tempo';

// Independently authored mono PCM fixture, including RIFF word alignment.
const ascii = (text: string) => [...new TextEncoder().encode(text)];
const le = (n: number) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, n >>> 24];
function chunk(tag: string, content: number[]) {
  return [...ascii(tag), ...le(content.length), ...content, ...(content.length % 2 ? [0] : [])];
}
const rate = 8000;
const cue = (key: number, frame: number) => [...le(key), ...le(0), ...ascii('data'), ...le(0), ...le(0), ...le(frame)];
const cues = (...points: number[][]) => chunk('cue ', [...le(points.length), ...points.flat()]);
const label = (key: number, text: string) => chunk('labl', [...le(key), ...ascii(text), 0]);
const list = (...items: number[][]) => chunk('LIST', [...ascii('adtl'), ...items.flat()]);
function wave(...metadata: number[][]): ArrayBuffer {
  const format = chunk('fmt ', [1, 0, 1, 0, ...le(rate), ...le(rate), 1, 0, 8, 0]);
  const data = chunk('data', Array<number>(rate * 8).fill(128));
  const content = [...ascii('WAVE'), ...format, ...data, ...metadata.flat()];
  return new Uint8Array([...ascii('RIFF'), ...le(content.length), ...content]).buffer;
}
function read(bytes: ArrayBuffer) {
  return readWavTempos(bytes, inspectWav(bytes));
}

describe('WAV tempo metadata', () => {
  it('joins out-of-order, padded adtl labels with frame positions at the original sample rate', () => {
    const bytes = wave(
      chunk('JUNK', [1]), list(label(2, 'Tempo: 96.0\0'), label(9, 'Verse'), chunk('note', [0]), label(4, 'Tempo: 125.5')),
      cues(cue(4, 35000), cue(9, 125), cue(2, 0)),
    );
    expect(read(bytes)).toEqual([{ time: 0, bpm: 96 }, { time: 4.375, bpm: 125.5 }]);
  });

  it('ignores unsupported, malformed and conflicting metadata without rejecting playable WAV audio', () => {
    const point = cue(19, 0), tempo = label(19, 'Tempo: 135');
    for (const metadata of [
      [], [cues(point)], [list(tempo)], [list(tempo), cues(cue(20, 0))],
      [cues(point), list(tempo, tempo)], [cues(point, point), list(tempo)],
      [cues(point), cues(point), list(tempo)], [cues(point), list(tempo), chunk('plst', le(0))],
      [cues(point, cue(20, 0)), list(tempo, label(20, 'Tempo: 96.5'))],
      [cues(cue(19, rate * 8)), list(tempo)], [cues(point), list(label(19, 'Tempo: 0'))],
      [cues(point), list(label(19, 'Tempo: 132\0other'))], [cues(point), list(label(19, 'Tempo: 1e4'))],
      [cues(point), list(label(19, 'Tempo: ' + '1'.repeat(80)))],
      [chunk('cue ', [...le(0xffffffff), ...point]), list(tempo)],
      [cues(point), list(tempo, [...ascii('labl'), ...le(0xffffffff)])],
      [cues(point), list(tempo, [0])], [cues(point), list(tempo), chunk('LIST', [0])],
    ]) expect(read(wave(...metadata))).toEqual([]);
  });

  it('does not read beyond a truncated chunk, detached buffer or chunk budget', () => {
    const bytes = wave(cues(cue(5, 0)), list(label(5, 'Tempo: 95'))), info = inspectWav(bytes);
    const short = bytes.slice(0, bytes.byteLength - 2);
    new DataView(short).setUint32(4, short.byteLength - 8, true);
    expect(readWavTempos(short, info)).toEqual([]);
    structuredClone(bytes, { transfer: [bytes] });
    expect(readWavTempos(bytes, info)).toEqual([]);
    expect(read(wave(cues(cue(5, 0)), list(label(5, 'Tempo: 95'), ...Array(4096).fill(chunk('note', [])))))).toEqual([]);
  });
});

const markers: WavTempo[] = [
  { time: 0, bpm: 96 }, { time: 1.25, bpm: 125.5 }, { time: 3, bpm: 102 }, { time: 5.25, bpm: 140 },
];
function score(points: WavTempo[], offsets: number[]): PerformancePlan {
  return {
    schemaVersion: 2, duration: 8, hits: [], diagnostics: [], kit: [], tempoCount: points.length,
    tempoMap: points.map(({ time, bpm }, i) => ({
      tick: i * 960, time: i === 0 ? 0 : time + offsets[i - 1], microsecondsPerQuarter: Math.round(60_000_000 / bpm),
    })),
  };
}

describe('WAV start offset suggestion', () => {
  it('excludes file start, preserves both inputs and rounds the median MIDI minus WAV time to milliseconds', () => {
    const plan = score(markers, [.2446, .2452, .2441]);
    const bytes = wave(cues(...markers.map(({ time }, i) => cue(i, time * rate))),
      list(...markers.map(({ bpm }, i) => label(i, 'Tempo: ' + bpm))));
    const parsed = read(bytes), before = structuredClone({ parsed, plan });
    expect(suggestWavOffset(parsed, plan)).toBe(.245);
    expect({ parsed, plan }).toEqual(before);
    const more = [...markers, { time: 7, bpm: 110 }];
    expect(suggestWavOffset(more, score(more, [-.1728, -.1731, -.174, -.1735]))).toBe(-.173);
    expect(suggestWavOffset(markers, score(markers, [0, 0, 0]))).toBe(0);
    expect(suggestWavOffset(markers, score(markers, [.125, .127, .125]))).toBe(.125);
  });

  it('refuses partial matches, drift, mismatched BPM order and ambiguous changes', () => {
    const plan = score(markers, [.125, .125, .125]);
    const short = markers.slice(0, 3), repeated = markers.map(m => ({ ...m, bpm: 120 }));
    expect(suggestWavOffset(short, score(short, [.125, .125]))).toBeNull();
    expect(suggestWavOffset(short, plan)).toBeNull();
    expect(suggestWavOffset(markers, { ...plan, tempoMap: undefined })).toBeNull();
    expect(suggestWavOffset(markers, { ...plan, duration: 1 })).toBeNull();
    expect(suggestWavOffset(repeated, score(repeated, [.1, .1, .1]))).toBeNull();
    expect(suggestWavOffset(markers, score(markers, [.125, .1271, .125]))).toBeNull();
    expect(suggestWavOffset(markers, score(markers, [301, 301, 301]))).toBeNull();
    expect(suggestWavOffset(markers, score(markers, [NaN, .125, .125]))).toBeNull();
    for (const change of [{ bpm: 125.6 }, { bpm: Infinity }, { time: 0 }, { time: 4 }]) {
      const changed = structuredClone(markers);
      Object.assign(changed[1], change);
      expect(suggestWavOffset(changed, plan)).toBeNull();
    }
    expect(suggestWavOffset([{ time: 0, bpm: 111 }, ...markers.slice(1)], plan)).toBeNull();
  });
});
