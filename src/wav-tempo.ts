import type { PerformancePlan } from './types';
import type { WavInfo } from './wav';

/** Time from WAV sample zero, in seconds at the file's original sample rate. */
export interface WavTempo { time: number; bpm: number; }

const MAX_CHUNKS = 4096;
const MAX_CUES = 4096;
const MAX_LABEL_BYTES = 64;
const MIN_CHANGES = 3;
const BPM_TOLERANCE = 0.05;
const MAX_OFFSET_SPREAD = 0.002;

/** Optional metadata in an already inspected WAV. Keep malformed metadata
 * independent of audio decoding and never search the audio bytes for labels. */
export function readWavTempos(bytes: ArrayBuffer, info: WavInfo): WavTempo[] {
  try {
    const view = new DataView(bytes);
    const tag = (at: number) => String.fromCharCode(...new Uint8Array(bytes, at, 4));
    const u32 = (at: number) => view.getUint32(at, true);
    if (bytes.byteLength < 12 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE' || u32(4) + 8 !== bytes.byteLength
      || !Number.isInteger(info.sampleRate) || info.sampleRate <= 0 || !Number.isInteger(info.frames) || info.frames <= 0) return [];

    let remaining = MAX_CHUNKS;
    function* chunks(at: number, end: number) {
      while (at < end) {
        if (--remaining < 0 || at + 8 > end) throw new Error('Invalid WAV chunk header');
        const id = tag(at), size = u32(at + 4), start = at + 8;
        at = start + size + (size & 1);
        if (at > end) throw new Error('Truncated WAV metadata');
        yield { id, start, size };
      }
    }

    // adtl can precede cue. Join by cue ID, never by the order in either list.
    const frames = new Map<number, number>(), tempos = new Map<number, number>();
    const labelled = new Set<number>();
    let hasCues = false;
    for (const { id, start, size } of chunks(12, bytes.byteLength)) {
      if (id === 'plst') return []; // Playlist positions need a different time axis.
      if (id === 'cue ') {
        if (hasCues || size < 4) return [];
        hasCues = true;
        const count = u32(start);
        if (count > MAX_CUES || size !== 4 + 24 * count) return [];
        for (let i = 0; i < count; i++) {
          const at = start + 4 + i * 24;
          const key = u32(at), frame = u32(at + 20);
          if (frames.has(key) || tag(at + 8) !== 'data' || u32(at + 12) || u32(at + 16) || frame >= info.frames) return [];
          frames.set(key, frame);
        }
      } else if (id === 'LIST') {
        if (size < 4) return [];
        if (tag(start) !== 'adtl') continue;
        for (const label of chunks(start + 4, start + size)) {
          if (label.id !== 'labl') continue;
          if (label.size < 4) return [];
          const key = u32(label.start), length = label.size - 4;
          if (labelled.has(key)) return [];
          labelled.add(key);
          if (length < 4 || tag(label.start + 4) !== 'Temp') continue;
          if (length > MAX_LABEL_BYTES) return [];
          const text = String.fromCharCode(...new Uint8Array(bytes, label.start + 4, length));
          if (!text.startsWith('Tempo:')) continue;
          const match = /^Tempo:[ \t]*([0-9]+(?:\.[0-9]+)?)[ \t]*\0*$/.exec(text);
          if (!match || Number(match[1]) <= 0) return [];
          tempos.set(key, Number(match[1]));
        }
      }
    }
    const result: WavTempo[] = [];
    for (const [key, bpm] of tempos) {
      const frame = frames.get(key);
      if (frame === undefined) return [];
      result.push({ time: frame / info.sampleRate, bpm });
    }
    result.sort((a, b) => a.time - b.time);
    return result.some((point, i) => i > 0 && point.time === result[i - 1].time) ? [] : result;
  } catch {
    return [];
  }
}

/** Match complete ordered tempo changes. A file-start label describes the
 * initial rate even when the two exports start at different musical positions. */
export function suggestWavOffset(markers: readonly WavTempo[], plan: PerformancePlan): number | null {
  const map = plan?.tempoMap;
  if (!Array.isArray(markers) || !Array.isArray(map) || map.length !== markers.length
    || !Number.isFinite(plan.duration) || plan.duration <= 0
    || map.length < MIN_CHANGES + 1 || map.length > MAX_CUES) return null;
  const offsets: number[] = [];
  for (let i = 0; i < map.length; i++) {
    const tempo = map[i], marker = markers[i];
    if (!tempo || !marker || !Number.isFinite(tempo.time) || !Number.isFinite(marker.time)
      || !Number.isFinite(marker.bpm) || marker.bpm <= 0 || !Number.isInteger(tempo.microsecondsPerQuarter)
      || tempo.microsecondsPerQuarter <= 0 || tempo.microsecondsPerQuarter > 0xffffff
      || Math.abs(60_000_000 / tempo.microsecondsPerQuarter - marker.bpm) > BPM_TOLERANCE) return null;
    if (i === 0) {
      if (marker.time !== 0 || tempo.time !== 0) return null;
      continue;
    }
    if (marker.time <= markers[i - 1].time || tempo.time <= map[i - 1].time || tempo.time > plan.duration + 1e-6
      || marker.bpm === markers[i - 1].bpm || tempo.microsecondsPerQuarter === map[i - 1].microsecondsPerQuarter) return null;
    offsets.push(tempo.time - marker.time);
  }
  offsets.sort((a, b) => a - b);
  const mid = Math.floor(offsets.length / 2), last = offsets[offsets.length - 1];
  // Subtracting two absolute times can add float noise at exactly 2 ms.
  if (offsets[0] < -300 || last > 300 || last - offsets[0] > MAX_OFFSET_SPREAD + 1e-12) return null;
  const median = offsets.length % 2 ? offsets[mid] : (offsets[mid - 1] + offsets[mid]) / 2;
  return Math.round(median * 1000) / 1000 || 0;
}
