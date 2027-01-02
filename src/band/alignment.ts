import type { Hit } from '../types.ts';
import { alignRecording, tempoTime, validTempo } from '../tempo-sync.ts';
import { ANALYSIS_RATE, ONSET_RATE, type AttackPlanes, type Strike } from '../recording-sync.ts';
import type { SyncPoint, SyncPoints } from '../two-point-sync.ts';
import type { Chord } from './model.ts';

// recordingOnsets reports the rise one hop after the estimated attack.
const bin = (t: number) => Math.round(t * ONSET_RATE) + 1;
const seconds = (j: number) => (j - 1) / ONSET_RATE;
const picked = (c: Chord) => c.notes.some(n => !n.tie && !n.legato);

// Overall peak strengths already use local normalization. Scale the raw
// color planes as in refineTempo so quieter mixes have comparable evidence.
function relativeFlux(signal: Float32Array) {
  const sorted = signal.slice().sort();
  const reference = sorted[Math.floor(sorted.length * 0.99)] || sorted.at(-1) || 1;
  return signal.map(v => v / reference);
}

function strongest(signal: Float32Array, time: number, radius = 0.025) {
  const center = bin(time),
    span = Math.round(radius * ONSET_RATE);
  let best = -1;
  for (let j = Math.max(0, center - span); j <= Math.min(signal.length - 1, center + span); j++)
    if (signal[j] > (signal[best] ?? 0)) best = j;
  return best;
}
function height(signal: Float32Array, time: number) {
  return signal[strongest(signal, time)] ?? 0;
}

// Count distinct string attacks that can corroborate a drum clock independently.
// A strum shared by multiple tracks and a peak near two picks each vote at most once.
function stringSupport(times: number[], points: SyncPoints, peaks: Float32Array) {
  const used = new Set<number>();
  for (const t of times) {
    const j = strongest(peaks, tempoTime(t, points, 'midi'), 0.05);
    if (peaks[j] >= 0.55) used.add(j);
  }
  return used.size;
}

// A few isolated cymbal strikes can latch onto the louder guitar part. Hold
// both kit landmarks fixed and ask whether an even clock between them explains
// both the bright attacks and more of the independently picked strings.
function bridge(
  points: SyncPoints,
  left: number,
  right: number,
  picks: number[],
  peaks: Float32Array,
  bright: Float32Array,
) {
  const a = points[left],
    b = points[right];
  if (
    right - left < 3 ||
    b.midi - a.midi < 1.5 ||
    points[left + 1].midi - a.midi < 0.4 ||
    b.midi - points[right - 1].midi < 0.4
  )
    return;
  if (![a, b].every(p => height(peaks, p.video) >= 0.5)) return;
  const inner = points.slice(left + 1, right);
  const estimate = (t: number) => tempoTime(t, [a, b], 'midi');
  if (!inner.some(p => Math.abs(estimate(p.midi) - p.video) > 0.12)) return;
  let old = 0,
    proposed = 0;
  const candidate: SyncPoint[] = [a];
  for (const { midi, video } of inner) {
    const j = strongest(bright, estimate(midi), 0.075);
    if (!(bright[j] > 0.16)) return;
    old += height(bright, video);
    proposed += bright[j];
    candidate.push({ midi, video: seconds(j) });
  }
  candidate.push(b);
  if (proposed < 1.5 * old || !validTempo(candidate, b.midi, b.video)) return;
  const strings = picks.filter(
    t => t > a.midi + 0.09 && t < b.midi - 0.09 && !inner.some(p => Math.abs(p.midi - t) < 0.09),
  );
  if (stringSupport(strings, candidate, peaks) < stringSupport(strings, points, peaks) + 2) return;
  for (let i = left + 1; i < right; i++) points[i] = candidate[i - left];
}

// Match a short run in order, requiring a separate strong peak for every
// strike. Among feasible paths prefer similar elapsed times in the two clocks.
// No stretching beyond the same per-interval limits enforced by validTempo.
function chain(start: SyncPoint, times: number[], peaks: Float32Array, until: number, pinLast = false) {
  type State = { point: SyncPoint; cost: number; prev?: State };
  let row: State[] = [{ point: start, cost: 0 }];
  const attacks: number[] = [];
  for (let j = bin(start.video) + 1; j <= Math.min(peaks.length - 1, until); j++)
    if (peaks[j] >= 0.5) attacks.push(j);
  for (const midi of times) {
    const next: State[] = [];
    for (const j of attacks) {
      if (pinLast && midi === times.at(-1) && j !== until) continue;
      const video = seconds(j);
      let best: State | undefined;
      for (const prev of row) {
        const ratio = (video - prev.point.video) / (midi - prev.point.midi);
        if (ratio < 0.5 || ratio > 2) continue;
        const cost = prev.cost + Math.log2(ratio) ** 2 + 0.4 * (1 - peaks[j]);
        if (!best || cost < best.cost) best = { point: { midi, video }, cost, prev };
      }
      if (best) next.push(best);
    }
    if (!next.length) return;
    row = next;
  }
  const result: SyncPoint[] = [];
  for (let state = row.reduce((a, b) => (a.cost <= b.cost ? a : b)); state.prev; state = state.prev)
    result.push(state.point);
  return result.reverse();
}

// The main matcher deliberately limits local drift. After a held pause this
// can place a closing fill on cymbal decay and leave a loud snare unanswered.
// Only reopen a short ending with two or more weak matches, no pitched
// continuation, and a uniquely stronger broadband release followed by quiet.
function closingFill(
  points: SyncPoints,
  end: number,
  planes: AttackPlanes,
  bright: Float32Array,
  chords: readonly Chord[],
  duration: number,
) {
  const { peaks, mid, high } = planes;
  const release = points[end];
  if (points[end + 1] && points[end + 1].midi - release.midi < 0.6) return;
  const tail = chords.filter(c => c.time > release.midi && picked(c));
  if (tail.some(c => c.notes.some(n => !n.dead && !n.tie && !n.legato))) return;
  let start = end - 1;
  while (start >= 0) {
    if (end - start > 16 || release.midi - points[start].midi > 4) return;
    if (points[start + 1].midi - points[start].midi > 0.35 && height(peaks, points[start].video) >= 0.6) break;
    start--;
  }
  if (start < 0) return;
  const run = points.slice(start + 1, end + 1);
  if (run.filter(p => height(peaks, p.video) < 0.5).length < 2) return;
  const body = peaks.map((v, j) => v * Math.sqrt(mid[j] * high[j]));
  const current = height(body, release.video);
  const last = strongest(body, release.video, 1);
  if (
    last < 0 ||
    seconds(last) - release.video < 0.15 ||
    peaks[last] < 0.8 ||
    body[last] < Math.max(0.6, 3 * current)
  )
    return;
  for (let j = Math.max(0, bin(release.video)); j < Math.min(body.length, bin(release.video) + ONSET_RATE); j++) {
    if (Math.abs(j - last) > 0.12 * ONSET_RATE && body[j] > 0.65 * body[last]) return;
  }
  if (peaks.subarray(last + 0.15 * ONSET_RATE, last + 0.6 * ONSET_RATE).some(x => x > 0.6)) return;
  const fit = chain(
    points[start],
    run.map(p => p.midi),
    peaks,
    last,
    true,
  );
  if (!fit) return;
  const accent = fit.at(-1)!;
  const remaining: SyncPoint[] = [];
  for (const p of points.slice(end + 1)) {
    const j = strongest(bright, accent.video + p.midi - accent.midi, 0.18);
    if (!(bright[j] > 0.16)) return;
    remaining.push({ midi: p.midi, video: seconds(j) });
  }
  // Muted strokes may occur in the release. Pin them only if the entire
  // cluster is audible in order. Otherwise let the normal string pass decide.
  const muted = [...new Set(tail.map(c => c.time))].sort((a, b) => a - b);
  const extra =
    muted.length >= 2 && muted.at(-1)! - accent.midi < 0.5
      ? chain(accent, muted, peaks, bin(accent.video + 1))
      : undefined;
  const prefix = [...points.slice(0, start + 1), ...fit];
  if (extra && validTempo([accent, ...extra, ...remaining], duration, peaks.length / ONSET_RATE))
    return [...prefix, ...extra, ...remaining];
  return [...prefix, ...remaining];
}

export function refineBandBreaks(
  sync: SyncPoints,
  planes: AttackPlanes,
  hits: readonly Strike[],
  chords: readonly Chord[],
  duration: number,
) {
  // Mirror the 40 ms groups in refineTempo. Never infer kit identities for
  // the fallback offset map or a path with unmatched groups.
  const kit: Set<Strike['instrument']>[] = [];
  for (const { time, instrument } of [...hits].sort((a, b) => a.time - b.time)) {
    if (!kit.length || time - sync[kit.length - 1].midi >= 0.04) {
      if (sync[kit.length]?.midi !== time) return sync;
      kit.push(new Set());
    }
    kit.at(-1)!.add(instrument);
  }
  if (kit.length !== sync.length) return sync;
  const points = sync.slice() as SyncPoints;
  const picks = [...new Set(chords.filter(picked).map(c => c.time))];
  const high = relativeFlux(planes.high);
  const bright = planes.peaks.map((p, j) => Math.sqrt(p * high[j]));
  let left = -1;
  for (const [i, instruments] of kit.entries()) {
    if ([...instruments].every(k => k === 'hihat' || k === 'openHat' || k === 'pedalHat' || k === 'ride')) continue;
    if (left >= 0) bridge(points, left, i, picks, planes.peaks, bright);
    left = i;
  }
  if (left >= 0 && kit[left].has('snare')) {
    const evidence = { ...planes, high, mid: relativeFlux(planes.mid) };
    const fill = closingFill(points, left, evidence, bright, chords, duration);
    if (validTempo(fill, duration, planes.peaks.length / ONSET_RATE)) return fill;
  }
  return points;
}

export function extendWithStrings(sync: SyncPoints, peaks: Float32Array, chords: Chord[], duration: number) {
  // Keep the drum matcher authoritative. Accept independent string evidence
  // in the count-in, outro and large instrumental gaps only.
  const points: SyncPoint[] = [...sync];
  const times = [...new Set(chords.filter(picked).map(f => f.time))].sort((a, b) => a - b);
  let j = 0;
  for (const t of times) {
    while (j < sync.length && sync[j].midi < t) j++;
    if ((j && t - sync[j - 1].midi < 0.09) || (j < sync.length && sync[j].midi - t < 0.09)) continue;
    if (j && j < sync.length && sync[j].midi - sync[j - 1].midi < 0.55) continue;
    const base = tempoTime(t, sync, 'midi');
    const bin = Math.round(base * ONSET_RATE);
    let best = 0.18,
      video = NaN;
    for (let i = Math.max(0, bin - 10); i <= Math.min(peaks.length - 1, bin + 10); i++) {
      const score = peaks[i] * Math.exp(-((i - bin) ** 2) / 80);
      if (score > best) {
        best = score;
        video = (i - 1) / ONSET_RATE;
      }
    }
    if (Number.isFinite(video) && video >= 0) points.push({ midi: t, video });
  }
  points.sort((a, b) => a.midi - b.midi);
  // Drop conflicting supplemental anchors without displacing a drum.
  const primary = new Set<SyncPoint>(sync);
  const good = points.filter(
    (p, i) =>
      primary.has(p) ||
      points
        .slice(Math.max(0, i - 1), i + 2)
        .every(
          q =>
            q === p ||
            (Math.abs(q.midi - p.midi) >= 0.035 && Math.abs((q.video - p.video) / (q.midi - p.midi) - 1) <= 0.4),
        ),
  );
  return validTempo(good, duration, peaks.length / ONSET_RATE) ? good : sync;
}

export function alignBand(samples: Float32Array, hits: Hit[], chords: Chord[], duration: number) {
  const { sync, planes } = alignRecording(samples, hits, duration);
  if (!sync || !validTempo(sync, duration, samples.length / ANALYSIS_RATE))
    throw Error('Cannot establish a unique recording match. Use the same arrangement and recording.');
  const drums = refineBandBreaks(sync, planes, hits, chords, duration);
  const points = extendWithStrings(drums, planes.peaks, chords, duration);
  const groups = new Set(hits.map(h => h.time));
  const coverage = [...groups].filter(t => {
    const i = Math.round(tempoTime(t, points, 'midi') * ONSET_RATE);
    return planes.peaks.subarray(Math.max(0, i - 5), i + 6).some(x => x > 0.16);
  }).length;
  return { points, coverage, groups: groups.size, primary: sync.length };
}
