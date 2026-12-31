import { ease, mix } from '../../src/band/model.ts';
import { swingBasis, swingWeight, swingPose } from '../../src/band/crowd/swing.ts';
import { clearance } from './cloth-envelope.mjs';
import { groupWindow, preparation } from '../../src/band/crowd/withdrawal.ts';
import { guards, space, ready } from './sleeve-poses.mjs';
import { isolate, linearize, project } from './sleeve-arc.mjs';

// Angles in degrees. Each spline control point is bounded relative to
// its starting stance using the same limits throughout the search.
const span = [24, 20, 21, 19, 10, 21, 17, 13];

// Distance to another dancer's head in the crowd audit's scale.
export function face(m, side, obs) {
  const a = m.wrists[side];
  let gap = 0.05;
  for (const b of obs) {
    const h = b.head;
    const d = Math.hypot(a[12] - h[12], a[13] - h[13], a[14] - h[14]) / ((m.scale + b.scale) * 0.5);
    gap = Math.min(gap, d - 0.186);
  }
  return gap;
}

function periods(tasks, cues) {
  const all = [],
    owner = new Map();
  for (const e of cues.catches) {
    owner.set(e, e);
    for (const { support } of e.relays) if (support) owner.set(support, e);
  }
  for (const task of tasks) {
    const { h, r } = task;
    const e = owner.get(h);
    // Guard both ends of the complete chain, including the wait for a
    // delayed rear push. Keep the central arrival and recoil intact.
    const a = h.start - 0.36,
      b = h.end + 0.72;
    const swings = (r.swings = [
      { at: a, direction: -1, join: 0.183, width: a - e.start + preparation, tail: 0.428, knots: [null, null] },
      { at: b, direction: 1, join: 0.22, width: groupWindow(e).hi - b, tail: 0.432, knots: [null, null] },
    ]);
    for (const s of swings) all.push({ ...task, s, group: e });
  }
  for (const { r, h } of tasks)
    for (const other of tasks) {
      if (other.h.guard !== h.guard || other.h.start <= h.end) continue;
      const a = r.swings[1],
        b = other.r.swings[0];
      const gap = b.at - b.width - a.at - a.width;
      // Closely spaced catches can blend one ready stance into the next.
      const room = Math.max(0.12, gap);
      a.tail = Math.min(a.tail, room);
      b.tail = Math.min(b.tail, room);
    }
  return all;
}

function armAt(a, side) {
  const p = a.pose;
  return [0, 1, 2, 3, 4, 5].map(i => p.arms[side][i] ?? 0).concat(p.shoulders?.[side] ?? [0, 0]);
}

function aim(arm, d, base, y) {
  const rate = ease(d / 0.34);
  return arm.map((u, i) => mix(base[i], u, rate) + rate * y * [3.6, 1.55, 6.4, 2.7, 1.1, 1.75, 1.2, 1.1][i]);
}

// Evaluate the moving neighbours once per sample. Refit the candidate
// arm against these same skinned poses, then let the next arm see it.
export function freeLane(context, task, side, fps, detail) {
  const { acts, shell, people, locate } = context,
    { p, s } = task;
  const target = s.knots[side];
  s.knots[side] = null;
  const t0 = s.at,
    sign = s.direction;
  const len = target?.length ?? Math.ceil(s.width / 0.135) + 1;
  const anchor = acts[p.id](t0 + s.join * sign * 0.86);
  const base = armAt(anchor, side);
  const frames = [];
  const add = x => {
    const t = t0 + sign * x;
    const frame = acts[p.id](t);
    if (frame.pose.support || frame.solo || frame.pose.palms?.[side]?.weight) return;
    const obs = [],
      m = frame.mark;
    for (const person of people) {
      if (person === p) continue;
      const l = locate(person.id, t);
      if ((m.x - l.x) ** 2 + (m.z - l.z) ** 2 > 1.63 ** 2) continue;
      const act = acts[person.id](t);
      obs.push(shell(person, act));
    }
    frames.push({ frame, obs, w: swingWeight(x, s), b: swingBasis(x / s.width, len) });
  };
  const intervals = Math.ceil(s.width * fps);
  for (let n = 1; n <= intervals; n++) add((n * s.width) / intervals);
  if (!frames.length) {
    s.knots[side] = target;
    return 0;
  }
  const raw = Array.from({ length: len }, (_, i) => {
    const t = t0 + (sign * s.width * i) / (len - 1);
    return armAt(acts[p.id](t, true), side);
  });
  const zeros = () => Array.from({ length: len }, () => span.map(() => 0));
  const basis = new Map(frames.map(f => [f, f.b]));
  const limits = new Map(frames.map(f => [f, new Array(3 + f.obs.length).fill(0.0013)]));
  let path = target;
  function gaps(f, step) {
    const frame = isolate(f.frame, side);
    if (path) swingPose(frame.pose, side, f.w, path, f.b, step);
    const m = shell(p, frame);
    const g = (b, upper = false) => clearance(m, side, b, 0.016, false, upper)?.gap ?? 0.016;
    return [g(m, true), g(m), ...f.obs.map(o => g(o)), face(m, side, f.obs)];
  }
  function score(cap = Infinity) {
    let peak = 0,
      sum = 0;
    for (const f of frames) {
      const d = (f.d = gaps(f));
      const v = Math.max(0, 0.002 - Math.min(...d));
      sum += v * v;
      peak = Math.max(peak, v);
      if (5 * peak * peak + sum > cap) return Infinity;
    }
    return 5 * peak * peak + sum;
  }
  const shape = (goal, i, delay = 0) => {
    const t = (i * s.width) / (len - 1),
      u = (s.at + sign * t) / p.period;
    const sway = Math.sin(5.9 * u + p.phase + side * 1.9);
    const a = aim(goal, t - delay, base, sway);
    if (delay > 0) {
      const u = ease((t - delay) / 0.34),
        peak = 4 * u * (1 - u);
      a[1] += peak * 8;
      a[2] = mix(a[2], 127, 0.55 * peak);
      a[3] -= peak * 6;
    }
    return a;
  };
  let loss = score(),
    chosen = target;
  const original = loss;
  const seek = templates => {
    // Prefer the recorded gesture when two solutions clear equally well.
    let best = loss + 0.000006;
    for (const a of templates) {
      path = a;
      const cost = score(best);
      if (cost === Infinity) continue;
      let dist = 0;
      for (let i = 0; i < len; i++)
        for (let j = 0; j < 6; j++) dist += Math.min(3, Math.abs(a[i][j] - raw[i][j]) / 24);
      const rank = cost + (dist * 0.00000014) / len;
      if (rank < best) {
        chosen = path;
        best = rank;
        loss = cost;
      }
    }
    path = chosen;
  };
  if (loss < 0.000004) {
    s.knots[side] = path;
    return loss;
  }
  if (!target || detail) {
    const possible = [raw.map((r, i) => shape(r, i)), raw.map((_, i) => shape(base, i))];
    for (const row of ready.concat(detail ? [...space, ...guards] : [])) {
      const goal = row.concat(0, 0);
      possible.push(raw.map((_, i) => shape(goal, i)));
      if (detail) {
        for (const d of [0.087, 0.18]) possible.push(raw.map((_, i) => shape(goal, i, d)));
      }
    }
    seek(possible);
  }
  if (!path) path = raw.map((_, i) => shape(base, i));
  let shift = zeros();
  loss = score();
  for (let iter = 0; iter < (detail ? 15 : 8) && loss > 0.000002; iter++) {
    const before = path;
    const planes = linearize(frames, gaps, limits, basis, span);
    if (!planes.length) break;
    const step = project(planes, shift, zeros, span);
    let accept = false;
    for (const alpha of [1, 0.52, 0.24, 0.12, 0.04]) {
      path = before.map((r, i) => r.map((v, j) => v + alpha * step[i][j] * span[j]));
      const cost = score(loss);
      if (cost < loss) {
        loss = cost;
        shift = shift.map((r, i) => r.map((v, j) => v + alpha * step[i][j] * span[j]));
        accept = true;
        break;
      }
    }
    if (!accept) {
      path = before;
      break;
    }
  }
  if (loss > original) {
    path = target;
    loss = original;
  }
  s.knots[side] = path;
  return loss;
}

// One person may need the gap another free elbow is currently taking.
// Allocate the scarce route first, then refit every arm in the same
// pressure chain. Reject the whole proposal if any of them loses room.
function yieldSpace(ctx, job, linked, blocked) {
  const other = linked.filter(k => k !== job && k.s.direction === job.s.direction && k.group === job.group);
  if (!other.length) return false;
  const group = [job, ...other];
  const saved = group.map(({ s }) => ({ ...s }));
  function restore(s, prior) {
    delete s.turn;
    Object.assign(s, prior);
    // The lane fitter replaces one plan in this array during a trial.
    s.knots = prior.knots.slice();
  }
  const sign = blocked === 0 ? 1 : -1;
  for (const [yaw, roll, lean] of [
    [18, 7, 10],
    [-14, 8, 2],
    [0, 0, 0],
    [22, 3, -5],
  ]) {
    for (const { s } of group) {
      s.knots = [null, null];
      delete s.turn;
    }
    job.s.turn = [sign * yaw, sign * roll, lean];
    let loss = 0;
    for (const rate of [16, 34, 80]) {
      loss = 0;
      for (const side of [blocked, 1 - blocked]) loss += freeLane(ctx, job, side, rate, rate === 34);
    }
    if (loss > 0.00001) continue;
    for (const [i, k] of other.entries()) {
      restore(k.s, saved[i + 1]);
      for (const hand of [0, 1]) freeLane(ctx, k, hand, 24, true);
    }
    for (const rate of [34, 80, 168]) {
      loss = 0;
      for (const k of group)
        for (const side of [0, 1]) loss += freeLane(ctx, k, side, rate, rate === 34 && k !== job);
    }
    if (loss < 0.000014) return true;
  }
  group.forEach((k, i) => restore(k.s, saved[i]));
  return false;
}

function reachAside(ctx, job, blocked, cost, linked) {
  const { s, p } = job;
  const until = s.at + s.direction * (s.width + s.tail);
  const [lo, hi] = [Math.min(s.at, until), Math.max(s.at, until)];
  if (ctx.tasks.some(z => z.h.visitor === p.id && z.h.start < hi + 0.037 && z.h.end > lo - 0.037)) return;
  if ((ctx.cues.solos?.[p.id] ?? []).some(a => a.end > lo && a.start < hi)) return;
  const prior = { ...s },
    sign = blocked === 0 ? 1 : -1;
  for (const [y, b, l] of [
    [-10, 9, 4],
    [10, 9, -3],
    [0, 12, 0],
    [-16, 5, -6],
    [16, 6, 6],
    [-14, -6, 9],
    [14, -6, -8],
    [18, 7, 10],
    [23, 3, 4],
  ]) {
    s.turn = [y * sign, b * sign, l];
    s.knots = [null, null];
    let loss = 0;
    for (const rate of [16, 34, 80]) {
      loss = 0;
      for (const i of [blocked, 1 - blocked]) loss += freeLane(ctx, job, i, rate, rate === 34);
      if (loss > 0.00006) break;
    }
    if (loss < Math.min(0.000008, cost * 0.1)) return;
  }
  delete s.turn;
  Object.assign(s, prior);
  yieldSpace(ctx, job, linked, blocked);
}

export function swingFit(people, tasks, acts, locate, shell, cues) {
  const ctx = { people, tasks, acts, locate, shell, cues };
  const jobs = periods(tasks, cues);

  // Change the evaluation order so the first arm can react to the
  // later arms. Try moving two shoulders only if the elbow run failed.
  for (const [phase, rate] of [16, 34, 76, 168].entries()) {
    for (const job of phase % 2 === 1 ? [...jobs].reverse() : jobs) {
      const cost = [0, 1].map(side => freeLane(ctx, job, side, rate, phase === 1));
      const loss = Math.max(...cost);
      if (phase === 2 && loss > 0.000018) reachAside(ctx, job, cost[0] > cost[1] ? 0 : 1, loss, jobs);
    }
  }
}
