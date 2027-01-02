import { swingWeight, easingWeights, easingPose, extendedGuard } from '../../src/band/crowd/swing.ts';
import { clearance } from './cloth-envelope.mjs';
import { isolate, linearize, project } from './sleeve-arc.mjs';
import { hz } from '../../src/band/crowd/drive.ts';
import { separate } from './sleeve-project.mjs';
import { face, freeLane } from './sleeve-swing.mjs';
const span = [22, 19, 27, 20, 21, 14, 11];

// When another chain remains under load the ordinary return to dance
// may still sweep through the next receiver. Move the existing easing
// controls just enough to clear that arm without taking room elsewhere.
function passArm(frames, way, gap) {
  const bounds = way.flatMap(() => span.map(() => [-0.62, 0.62]));
  const samples = frames.map(f => ({
    f,
    columns: span.map((scale, k) => ({
      channel: k,
      scale,
      stencil: f.b.map((w, j) => [j * span.length + k, w]),
    })),
  }));
  const measure = ({ f, columns }, v, tweak) => {
    const delta = columns.map(
      ({ stencil, scale, channel }) =>
        scale * stencil.reduce((d, [i, w]) => d + v[i] * w, 0) + (tweak?.channel === channel ? tweak.size : 0),
    );
    return gap(f, delta);
  };
  const { current, start, best } = separate(samples, measure, bounds, (_t, gaps, { f }) =>
    gaps.map((d, k) => (k === gaps.length - 1 || f.busy[k - 2] ? 0.002 : Math.min(d, 0.001))),
  );
  if (best < start) return way.map((r, j) => r.map((v, k) => v + current[j * span.length + k] * span[k]));
  return way;
}

function easeOut(ctx, { s, p, r }, side, fps, priority = false) {
  if (!s.knots[side]) return;
  const { shell, acts, people, locate } = ctx;
  const anchor = s.at + s.direction * s.width;
  const frames = [];
  const current = s.bends?.[side];
  s.bends ??= [null, null];
  s.bends[side] = null;
  const basis = new Map(),
    limits = new Map();
  const parts = Math.ceil(s.tail * fps);
  const test = (m, obs) => {
    const g = (a, deep = false) => clearance(m, side, a, 0.016, false, deep)?.gap ?? 0.016;
    return [g(m, true), g(m), ...obs.map(a => g(a)), face(m, side, obs)];
  };
  for (let i = 1; i < parts; i++) {
    const u = i / parts,
      x = s.width + s.tail * u,
      t = anchor + s.direction * s.tail * u;
    const frame = acts[p.id](t);
    if (frame.solo || frame.pose.support || frame.pose.palms?.[side]?.weight) continue;
    const obs = [],
      m = frame.mark;
    for (const o of people)
      if (o !== p) {
        const l = locate(o.id, t);
        if ((l.x - m.x) ** 2 + (l.z - m.z) ** 2 < 1.58 ** 2) obs.push(shell(o, acts[o.id](t)));
      }
    // Outside the chain the ordinary dance may already touch a shirt.
    // Approach that baseline gradually. A face or an active catch keeps
    // its full clearance even on the final beat.
    const keep = r.swings;
    let raw;
    try {
      r.swings = [];
      raw = acts[p.id](t);
    } finally {
      r.swings = keep;
    }
    const baseline = test(shell(p, raw), obs);
    const fade = swingWeight(x, s);
    const b = easingWeights(u);
    const ceiling = baseline.map((d, j) => {
      if (j === baseline.length - 1 || (j >= 2 && ctx.busy(obs[j - 2].id, t))) return 0;
      return Math.min(0, d - 0.0017) * (1 - fade) ** 1.5;
    });
    const row = { frame, obs, b, ceiling, busy: priority ? obs.map(o => ctx.busy(o.id, t)) : undefined };
    frames.push(row);
    basis.set(row, b);
    limits.set(
      row,
      ceiling.map(() => 0.00095),
    );
  }
  if (!frames.length) {
    s.bends[side] = current ?? null;
    return;
  }
  const zero = () => Array.from({ length: 4 }, () => span.map(() => 0));
  let way = current ?? zero();
  function gap(f, step) {
    const m = isolate(f.frame, side);
    const a = span.map((_, i) => f.b.reduce((n, x, k) => n + x * way[k][i], step?.[i] ?? 0));
    easingPose(m.pose, side, a);
    return test(shell(p, m), f.obs).map((d, j) => Math.min(0.012, d - f.ceiling[j]));
  }
  if (priority && current) {
    s.bends[side] = passArm(frames, current, gap);
    return;
  }
  const score = cap => {
    let peak = 0,
      power = 0;
    for (const f of frames) {
      const d = (f.d = gap(f));
      for (const [j, y] of d.entries()) {
        const k = Math.max(0, 0.0017 - y);
        if (j === d.length - 1 && k > 0) power += k * k * 380;
        peak = Math.max(k, peak);
        power += k * k * (f.busy?.[j - 2] ? 160 : 1);
      }
      if (peak * peak * 3 + power >= cap) return Infinity;
    }
    return peak * peak * 3 + power;
  };
  let loss = score(Infinity);
  const prior = loss;
  // Retract the wrist before the upper arm swings past a face. An arm
  // falling from overhead first folds to the chest, then unfolds at hip
  // height. The same curve runs in reverse for a rising arm.
  const faceRisk = () => frames.some(f => f.d.at(-1) < 0.006);
  const high = s.knots[side].at(-1)[0] > 77;
  if (loss > 0.0001 || faceRisk()) {
    let best = way;
    const short = faceRisk() || high;
    const options = short
      ? [
          [-12, 0, 78, 5, -6, 0, 0],
          [-16, -6, 90, 14, -13, -4, 0],
          [-22, 12, 83, 0, 9, 0, 2],
          [-21, -4, 74, 17, 6, 0, 0],
          [-10, 0, 51, 27, 12, 0, -2],
          [0, 4, 56, -16, -13, 0, 3],
          [5, 0, 78, 5, 0, 0, 0],
          [8, -9, 71, 15, -9, 2, 2],
          [2, -6, 61, -16, 0, 0, 4],
          [-22, 19, 66, 20, -6, 2, -4],
          [-22, 29, 68, 27, 12, 0, 0],
          [-19, 14, 13, -20, 15, 0, 0],
          [-14, 22, -10, 0, 14, 0, 0],
          [4, -21, -2, 0, -16, 0, 0],
          [9, 18, -16, 0, 10, 0, 0],
        ]
      : [
          [0, 8, 30, -6, 0, 0, 0],
          [12, 5, 30, 0, 0, 0, 0],
          [-12, 12, 20, 8, 0, 0, 0],
          [1, -6, 44, 10, -4, 2, 0],
        ];
    for (const a of options) {
      way = [a, a, a, a];
      const trial = score(loss);
      if (trial < loss) {
        best = way;
        loss = trial;
      }
    }
    way = best;
    loss = score(Infinity);
  }
  const offset = way;
  if (loss > 0.000003) {
    for (let i = 0; i < 8 && loss > 0.000002; i++) {
      const planes = linearize(frames, gap, limits, basis, span);
      if (!planes.length) break;
      const saved = way;
      const step = project(
        planes,
        way.map((r, i) => r.map((v, j) => v - offset[i][j])),
        zero,
        span,
      );
      let better = false;
      for (const factor of [1, 0.54, 0.25, 0.08]) {
        way = saved.map((k, a) => k.map((d, j) => d + factor * step[a][j] * span[j]));
        const cost = score(loss);
        if (cost < loss) {
          better = true;
          loss = cost;
          break;
        }
      }
      if (!better) {
        way = saved;
        break;
      }
    }
  }
  s.bends[side] = loss < prior ? way : (current ?? null);
}

// A participant leaving one group can meet a second one still under load.
// Keep the clock of the two groups fixed, even when a free arm waits longer.
function conflicts(ctx, { p, s }, windows) {
  const start = s.at + s.direction * s.width,
    end = start + s.direction * s.tail;
  const other = windows.filter(o => o.p !== p && o.lo < Math.max(start, end) && o.hi > Math.min(start, end));
  if (!other.length) return [];
  const spans = [];
  const n = Math.ceil(s.tail * 240);
  for (let i = 0; i <= n; i++) {
    const t = start + ((end - start) * i) / n,
      m = ctx.locate(p.id, t);
    let v;
    for (const o of other) {
      if (t < o.lo || t > o.hi) continue;
      const l = ctx.locate(o.p.id, t);
      if ((m.x - l.x) ** 2 + (m.z - l.z) ** 2 > 1.66 ** 2) continue;
      v ??= ctx.shell(p, ctx.acts[p.id](t));
      const b = ctx.shell(o.p, ctx.acts[o.p.id](t));
      const arms = { ...b, body: b.arms.flat() };
      for (const side of [0, 1]) {
        const d = clearance(v, side, arms, 0.0015);
        if (d) spans.push({ side, other: o, gap: d.gap });
      }
    }
  }
  return spans;
}

function reserved({ tasks, cues }, { p, r }) {
  const times = tasks
    .filter(a => a.h.visitor === p.id)
    .map(({ h }) => ({ start: h.start - 0.65, end: h.end + 0.57 }));
  for (const a of cues.solos?.[p.id] ?? []) times.push(a);
  for (const a of cues.pushes?.[p.id] ?? []) times.push({ start: a.time - 0.22, end: a.time + 0.274 });
  for (const a of cues.withdrawals[p.id]) {
    if (a === r || !a.swings) continue;
    const [first, last] = a.swings;
    times.push({ start: first.at - first.width - first.tail, end: last.at + last.width + last.tail });
  }
  return times;
}

// The fitted guard can replace a previous face guard. Recheck both
// wrists throughout its extension and where it blends into free dance.
function facesClear(ctx, { p, s }) {
  const span = s.width + s.tail,
    samples = Math.ceil(span * 120);
  for (let k = 0; k <= samples; k++) {
    const t = s.at + (s.direction * span * k) / samples,
      frame = ctx.acts[p.id](t);
    const m = ctx.shell(p, frame),
      obs = [];
    for (const b of ctx.people)
      if (b !== p) {
        const a = ctx.locate(b.id, t);
        if ((frame.mark.x - a.x) ** 2 + (frame.mark.z - a.z) ** 2 < 1.66 ** 2)
          obs.push(ctx.shell(b, ctx.acts[b.id](t)));
      }
    if (face(m, 0, obs) < 0 || face(m, 1, obs) < 0) return false;
  }
  return true;
}

function passTogether(ctx, windows) {
  for (const job of windows)
    for (const s of job.r.swings) {
      const arc = { ...job, s };
      const hits = conflicts(ctx, arc, windows);
      if (!hits.some(hit => hit.gap < 0)) continue;
      // First try a small excursion inside the original return to tempo.
      const keep = s.bends?.slice();
      for (const side of new Set(hits.map(a => a.side))) easeOut(ctx, arc, side, 240, true);
      const left = conflicts(ctx, arc, windows);
      if (!left.some(hit => hit.gap < 0) && facesClear(ctx, arc)) continue;
      s.bends = keep;
      // Should a second row still block the lane, remain folded until it
      // clears. A backward swing prepares earlier, a forward swing waits.
      const width = extendedGuard(
        s,
        hits.map(a => a.other),
        ctx.cues.drive.length / hz,
        reserved(ctx, arc),
      );
      if (width === undefined) continue;
      const prior = { ...s };
      Object.assign(s, { width, knots: [null, null], bends: [null, null] });
      let loss = Infinity;
      for (const rate of [16, 34, 76, 168])
        loss = Math.max(...[0, 1].map(i => freeLane(ctx, arc, i, rate, rate === 34)));
      if (loss < 0.000004) {
        for (const side of [0, 1]) easeOut(ctx, arc, side, 72, true);
        if (!conflicts(ctx, arc, windows).some(hit => hit.gap < 0) && facesClear(ctx, arc)) continue;
      }
      Object.assign(s, prior);
    }
}

export function restoreDance(people, tasks, acts, locate, shell, cues) {
  const ctx = {
    people,
    tasks,
    cues,
    acts,
    locate,
    shell,
    busy: (id, t) =>
      cues.withdrawals[id].some(
        w => w.swings && w.swings[0].at - w.swings[0].width <= t && w.swings[1].at + w.swings[1].width >= t,
      ),
  };
  for (const { p, r } of tasks)
    for (const s of r.swings) for (const side of [0, 1]) easeOut(ctx, { p, r, s }, side, 48);
  const windows = tasks.map(job => {
    const [first, last] = job.r.swings;
    return { ...job, lo: first.at - first.width, hi: last.at + last.width };
  });
  passTogether(ctx, windows);
}
