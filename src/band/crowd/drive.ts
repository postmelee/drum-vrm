import { tempoTime } from '../../tempo-sync.ts';
import { beatAt, ease, mix, sat, type Show } from '../model.ts';
import type { Hit } from '../../types.ts';

// All four lanes use recording seconds. Derive them once at studio build,
// independent of playback speed, preview cuts or the current camera.
export const hz = 20;
// Sparse world-space corrections by foot and integer stride index.
// The third component adds clearance only during that stride's swing.
export type Footfalls = Record<number, [number, number, number]>[];
export interface Response {
  reference?: import('./reference.ts').ReferenceSet;
  visits?: import('./turns.ts').Visit[][];
  solos?: import('./turns.ts').Solo[][];
  impacts?: import('./turns.ts').Contact[][];
  avoid?: import('./neighbours.ts').Avoidance[][];
  catches?: import('./rim-pressure.ts').Catch[];
  yields?: import('./rim-pressure.ts').Catch[];
  pushes?: import('./neighbours.ts').Push[][];
  sites?: Footfalls;
  drive: number[];
  impact: number[];
  open: number[];
  beat: number[];
  returnHome?: boolean;
  gestureRoom?: import('./gesture-room.ts').GestureRoom[];
  idleRoom?: import('./gesture-room.ts').IdleRoom[];
  idleReach?: import('./gesture-room.ts').IdleRoom[];
  withdrawals?: import('./withdrawal.ts').Withdrawal[][];
  cover?: import('./neighbours.ts').Cover[][];
  guards?: [number, number][][];
  bursts: { start: number; end: number; peak: number }[];
}
type Arrangement = Pick<Show, 'sync' | 'tempoMap' | 'ppq' | 'parts'>;
type Attack = Pick<Hit, 'instrument' | 'time' | 'velocity'>;
export function sample(lane: readonly number[], seconds: number, rate = hz) {
  const t = Math.min(lane.length - 1, Math.max(0, seconds * rate));
  const index = Math.floor(t);
  return mix(lane[index], lane[index + 1] ?? lane[index], t - index);
}

// Triangular integration. Use a wider window for decisions that involve
// the whole floor than for individual accents or raised hands.
function smooth(a: number[], seconds: number) {
  const count = Math.round(seconds * hz);
  return a.map((_, i) => {
    let sum = 0,
      weight = 0;
    for (let k = Math.max(0, i - count); k <= Math.min(i + count, a.length - 1); k++) {
      const w = count + 1 - Math.abs(i - k);
      sum += w * a[k];
      weight += w;
    }
    return sum / weight;
  });
}
function quantiles(a: number[], lo: number, hi: number) {
  const sorted = [...a].sort((x, y) => x - y);
  return [sorted[Math.floor(lo * sorted.length)], sorted[Math.floor(hi * sorted.length)]];
}
function normalize(a: number[], range: number, nonnegative = false) {
  const [bottom, top] = quantiles(a, 0.12, 0.92);
  // A stationary noise bed has almost no dynamic range. In dB lanes,
  // fade the automatic gain out below a 1.2 dB spread. A rare loud
  // passage can still rise above the floor even if it falls above p92.
  // Event lanes have a physical zero and keep their absolute scaling.
  const headroom = nonnegative ? range : range * ease((top - bottom) / 1.2);
  const lo = Math.max(nonnegative ? 0 : -Infinity, Math.min(bottom, top - headroom));
  return a.map(v => sat((v - lo) / Math.max(range, top - lo)));
}

// 16 kHz mono, 50 ms windows. A low-pass pair and the high-frequency
// residual separate sustained bass from the bite of a dense arrangement.
function spectrum(pcm: Float32Array) {
  const count = Math.ceil(pcm.length / 800);
  const lows: number[] = [],
    edge: number[] = [],
    body: number[] = [];
  let slow = 0,
    low = 0,
    fast = 0;
  for (let i = 0; i < count; i++) {
    let s = 0,
      b = 0,
      f = 0;
    for (let j = i * 800; j < Math.min((i + 1) * 800, pcm.length); j++) {
      const x = pcm[j];
      slow += 0.079 * (x - slow);
      low += 0.079 * (slow - low);
      fast += 0.6 * (x - fast);
      s += x * x;
      b += low * low;
      f += (x - fast) ** 2;
    }
    body.push(s / 800);
    lows.push(b / 800);
    edge.push(f / 800);
  }
  const db = (p: number) => 10 * Math.log10(1e-12 + p);
  const broad = smooth(body, 0.84).map(db);
  const relative = normalize(broad, 3.7);
  const bass = normalize(smooth(lows, 0.89).map(db), 6);
  const bright = normalize(smooth(edge, 0.72).map(db), 5.5);
  const ceiling = quantiles(broad, 0.12, 0.93)[1];
  const sound = relative.map(
    (v, i) =>
      ease((broad[i] + 76) / 20) *
      ease((broad[i] - ceiling + 21) / 14) *
      (0.38 * v + 0.25 * bass[i] + 0.37 * bright[i]),
  );
  const attacks = normalize(
    edge.map((e, i) => Math.max(0, db(e) - db(edge[Math.max(0, i - 1)]))),
    6,
    true,
  );
  return { sound, attacks };
}

function accents(score: Arrangement, hits: readonly Attack[], length: number) {
  const weight = Array<number>(length).fill(0),
    punch = weight.slice(),
    strum = weight.slice();
  const index = (t: number) => Math.round(hz * tempoTime(t, score.sync, 'midi'));
  for (const h of hits) {
    const i = index(h.time);
    if (i < 0 || i >= length) continue;
    const w =
      h.instrument === 'crash'
        ? 1.7
        : h.instrument === 'snare'
          ? 1.15
          : h.instrument === 'kick'
            ? 1
            : h.instrument === 'hihat'
              ? 0.29
              : 0.62;
    const v = h.velocity / 127;
    weight[i] += w * v;
    punch[i] = Math.max(punch[i], Math.min(1, w) * v);
  }
  for (const part of score.parts)
    for (const frame of part.frames) {
      if (!frame.pick) continue;
      const i = index(frame.time);
      if (i < 0 || i >= length) continue;
      const chords = frame.notes.filter(n => !n.tie && !n.legato);
      const load = chords.reduce((sum, n) => sum + (n.palm || n.dead ? 0.5 : 1), 0);
      strum[i] += Math.sqrt(load) * (part.kind === 'bass' ? 0.45 : 1);
    }
  const kit = normalize(smooth(weight, 1.32), 0.14, true);
  const strings = normalize(smooth(strum, 1.29), 0.18, true);
  return { punch, kit, strings };
}

export function opening(drive: number[]) {
  const pressure = smooth(drive, 1.45);
  const bursts: Response['bursts'] = [];
  const [base, top] = quantiles(pressure, 0.2, 0.9);
  const on = Math.max(0.49, Math.min(0.61, 0.51 * base + 0.49 * top));
  const off = on - 0.138;
  let start = -1,
    weak = 0,
    above = 0,
    peak = 0;
  for (let i = 0; i < pressure.length; i++) {
    const v = pressure[i];
    if (start < 0) {
      above = v > on ? above + 1 : 0;
      if (above < Math.round(hz * 0.6)) continue;
      start = i - above + 1;
      weak = 0;
      peak = v;
    }
    peak = Math.max(peak, v);
    weak = v < off ? weak + 1 : 0;
    if (weak < hz * 1.1 && i + 1 < pressure.length) continue;
    const end = (i + 1 - weak) / hz,
      begin = start / hz;
    if (end - begin >= 2.15) {
      const last = bursts.at(-1);
      if (last && begin - last.end < 3.25) {
        last.end = end;
        last.peak = Math.max(last.peak, peak);
      } else bursts.push({ start: begin, end, peak });
    }
    start = -1;
    above = 0;
  }
  const open = drive.map((_, i) => {
    const t = i / hz;
    let aperture = 0;
    for (const b of bursts) {
      if (t < b.start - 1.55 || t > b.end + 3.45) continue;
      const strength = 0.8 + 0.2 * ease((b.peak - on) / 0.2);
      const enter = ease((t - b.start + 1.55) / 2.72);
      const exit = ease((b.end + 3.45 - t) / 3.65);
      const hold = 0.79 + 0.21 * ease((pressure[i] - off + 0.055) / 0.28);
      aperture = Math.max(aperture, strength * enter * exit * hold);
    }
    return aperture;
  });
  return { open, bursts };
}

export function response(pcm: Float32Array, score: Arrangement, hits: readonly Attack[]): Response {
  if (!pcm.length) throw Error('Expected nonempty recording');
  const { sound, attacks } = spectrum(pcm);
  const { kit, punch, strings } = accents(score, hits, sound.length);
  const drive = smooth(
    sound.map((v, i) => v * 0.64 + kit[i] * 0.2 + strings[i] * 0.16),
    0.35,
  );
  const impact = attacks.map((a, i) => Math.max(punch[i], a * (0.21 + 0.49 * drive[i])));
  const beat = drive.map((_, i) => beatAt(score, tempoTime(i / hz, score.sync, 'video')));
  return { drive, impact, beat, ...opening(drive) };
}
