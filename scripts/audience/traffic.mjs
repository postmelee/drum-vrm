import { pathRate, pathReader } from '../../src/band/crowd/flow.ts';
import { centerZ } from '../../src/band/crowd/people.ts';

// Measure the same ellipse in the footage, replay selector and path audit.
// This is a fixed sampling region, not an imposed boundary on the pit.
export const region = { x: 0, z: centerZ, rx: 2.65, rz: 2 };
export const inside = (x, z) => Math.hypot((x - region.x) / region.rx, (z - region.z) / region.rz);
export function recordedPairs(cues, path) {
  const rows = [];
  for (const [a, hits] of (cues.impacts ?? []).entries()) {
    for (const { other: b, time } of hits) {
      if (a >= b) continue;
      const p = path(a, time),
        q = path(b, time);
      const x = (p.x + q.x) / 2,
        z = (p.z + q.z) / 2;
      rows.push({ a, b, time, x, z, pit: inside(x, z) < 1 });
    }
  }
  return rows;
}

// A path can start inside, skim the edge or turn back several times.
// Keep separate spans for each entry. Interpolate each boundary against
// the same path reader used by the floor rather than a fitted circle.
function* visits(cues, path) {
  for (const [a, list] of (cues.visits ?? []).entries()) {
    const radius = t => {
      const p = path(a, t);
      return inside(p.x, p.z);
    };
    for (const { start, end } of list) {
      const first = radius(start),
        last = radius(end);
      let closest = Math.min(first, last);
      const spans = [];
      let prev = start,
        inPit = first < 1;
      if (inPit) spans.push([start, end]);
      function sample(t) {
        const r = radius(t);
        closest = Math.min(closest, r);
        const next = r < 1;
        if (next !== inPit) {
          let lo = prev,
            hi = t;
          for (let i = 0; i < 14; i++) {
            const m = (lo + hi) * 0.5;
            const previousSide = radius(m) < 1;
            if (previousSide === inPit) lo = m;
            else hi = m;
          }
          const edge = (hi + lo) * 0.5;
          if (inPit) spans.at(-1)[1] = edge;
          else spans.push([edge, end]);
          inPit = next;
        }
        prev = t;
      }
      for (let k = Math.floor(start * pathRate) + 1; k < end * pathRate; k++) sample(k / pathRate);
      sample(end);
      if (closest < 1) {
        const complete = first > 1 && closest < 0.84 && last > 1;
        yield { a, start, end, spans, complete };
      }
    }
  }
}

// A visit is indexed by the participant, even when both people enter.
// The largest impulse on that visitor is the orange reference event.
// A transit with no impact still counts in the audit but has no pair to inspect.
export function contactVisits(cues, path) {
  const result = [];
  for (const { a, complete, start, end, spans } of visits(cues, path)) {
    if (!complete) continue;
    const hits = cues.impacts?.[a]?.filter(h => h.time >= start && h.time <= end);
    if (!hits?.length) continue;
    const { other: b, time } = hits.reduce((best, h) => (h.impulse > best.impulse ? h : best));
    const p = path(a, time),
      q = path(b, time);
    const around = [...new Set(hits.map(h => h.other).filter(id => id !== b))];
    const events = hits.map(h => ({ time: h.time, other: h.other }));
    result.push({
      a,
      b,
      time,
      x: (p.x + q.x) / 2,
      z: (p.z + q.z) / 2,
      around,
      trip: { start, end, spans, events },
    });
  }
  return result.sort((p, q) => p.trip.start - q.trip.start || p.a - q.a);
}

export function traffic(people, cues, paths) {
  const path = pathReader(paths, people.length);
  const entered = new Set(),
    returned = new Set();
  let transits = 0,
    crosses = 0;
  for (const { a, complete } of visits(cues, path)) {
    transits++;
    entered.add(a);
    if (complete) {
      crosses++;
      returned.add(a);
    }
  }
  const active = (id, t) => cues.visits?.[id]?.some(v => v.start <= t && t <= v.end);
  let both = 0,
    one = 0;
  const pairs = recordedPairs(cues, path);
  const pit = pairs.filter(row => row.pit);
  for (const { a, b, time } of pit) {
    if (active(a, time) && active(b, time)) both++;
    else if (active(a, time) || active(b, time)) one++;
  }
  return {
    observedVisits: transits,
    observedVisitors: entered.size,
    completeCrossings: crosses,
    returningVisitors: returned.size,
    returningFromCrowd: people.filter(p => !p.core && returned.has(p.id)).length,
    impactPairs: pairs.length,
    centralPairs: pit.length,
    centralWithTwoVisitors: both,
    centralWithOneVisitor: one,
  };
}
