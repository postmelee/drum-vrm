import type { ContactEvent } from './contact-camera.ts';

// The comparison is silent. Advancing the source at 1/3 rate allows
// a complete contact and the ensuing steps to share a six-second shot.
export const replaySeconds = 6;
export const replayOffset = (frame: number, fps: number) => (frame - 2.4 * fps) / (3 * fps);

export function selectImpacts(selection: string, events: ContactEvent[], duration: number) {
  // Do not clamp a subject at the recording boundary. A frozen shot would
  // be particularly misleading in a balance study.
  const eligible = events.filter(e => e.time >= 0.8 && e.time + 1.2 <= duration);
  if (!eligible.length) throw Error('This take needs an audience with a complete featured impact.');
  if (selection === 'auto') {
    const count = Math.min(6, eligible.length);
    return Array.from(
      { length: count },
      (_, k) => eligible[Math.round((k * (eligible.length - 1)) / Math.max(1, count - 1))],
    );
  }
  if (!/^[1-9]\d*(,[1-9]\d*)*$/.test(selection)) throw Error('Use --replay auto or comma-separated shot numbers.');
  const chosen = selection.split(',').map(i => events[Number(i) - 1]);
  if (chosen.some(e => !eligible.includes(e)) || new Set(chosen).size !== chosen.length)
    throw Error('Choose distinct featured shots with at least 0.8 s before and 1.2 s after the hit.');
  return chosen;
}

// A side-by-side crop is narrower than a concert frame. Anticipate a
// clear view of both heads and both pairs of shoes, without introducing
// a camera jump when the outermost point changes from one actor to another.
export function framingZoom(limits: number[], fps: number) {
  const n = limits.length;
  const falloff = Array.from({ length: n }, (_, k) => Math.exp(-0.5 * (k / (fps * 0.72)) ** 2));
  const amounts = limits.map((_, i) => {
    let amount = 0;
    for (let j = 0; j < n; j++) amount = Math.max(amount, (1 - limits[j]) * falloff[Math.abs(i - j)]);
    return amount;
  });
  // A short symmetric filter rounds the minima. Keep the unfiltered
  // envelope as a hard upper bound on the allowed magnification.
  const r = Math.round(0.09 * fps);
  return amounts.map((a, i) => {
    let sum = 0;
    for (let j = i - r; j <= i + r; j++) sum += amounts[Math.max(0, Math.min(n - 1, j))];
    return 1 - Math.max(a, sum / (2 * r + 1));
  });
}

type Crossing = {
  a: number;
  time: number;
  around: number[];
  trip: { start: number; end: number; spans: [number, number][] };
};

// Prefer a return, several neighbours, a long stay and a contrasting
// passage. Automatic selection never repeats a visitor. Manual edits
// use one-based positions in the viewer, not person IDs.
export function selectVisits<T extends Crossing>(selection: string, visits: T[], duration: number) {
  const eligible = visits.filter(
    p =>
      p.trip.start >= 0 &&
      p.trip.start <= p.time &&
      p.time <= p.trip.end &&
      p.trip.end <= duration &&
      p.trip.end > p.trip.start,
  );
  if (!eligible.length) throw Error('No complete visit with a recorded impact.');
  if (selection !== 'auto') {
    if (!/^[1-9]\d*(,[1-9]\d*)*$/.test(selection))
      throw Error('Use --visits auto or comma-separated visit numbers.');
    const chosen = selection.split(',').map(i => visits[Number(i) - 1]);
    if (new Set(chosen).size !== chosen.length || chosen.some(p => !eligible.includes(p)))
      throw Error('Choose distinct complete visits in this take.');
    return chosen;
  }
  const chosen: T[] = [];
  const stay = (v: T) => v.trip.spans.reduce((sum, [lo, hi]) => sum + hi - lo, 0);
  for (const score of [
    (v: T) => (v.trip.spans.length > 1 ? 10 + v.trip.spans.length : 0),
    (v: T) => v.around.length + 0.1 * stay(v),
    stay,
    () => 1,
    () => 1,
  ]) {
    if (chosen.length === 4) break;
    let best: T | undefined,
      top = 0;
    for (const row of eligible) {
      if (chosen.some(o => o.a === row.a)) continue;
      const gap = Math.min(duration, ...chosen.map(o => Math.abs(o.time - row.time)));
      const value = score(row) * (0.36 + 0.64 * Math.min(1, gap / 16)) * (1 + (gap / duration) * 0.02);
      if (value > top) {
        best = row;
        top = value;
      }
    }
    if (best) chosen.push(best);
  }
  return chosen.sort((a, b) => a.trip.start - b.trip.start);
}

// Anchor the main hit to an integer frame on a half-speed clock.
// Extending a handle must not fabricate samples outside the source.
export function visitWindow(v: Crossing, fps: number, duration: number) {
  const rate = 2 * fps;
  const lead = Math.min(Math.floor(v.time * rate), Math.ceil((v.time - v.trip.start + 0.45) * rate));
  const tail = Math.min(Math.floor((duration - v.time) * rate), Math.ceil((v.trip.end - v.time + 0.65) * rate));
  return { lead, frames: lead + tail + 1 };
}
export const visitTime = (time: number, frame: number, lead: number, fps: number) =>
  time + (frame - lead) / (2 * fps);
