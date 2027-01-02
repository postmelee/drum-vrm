import { linearize, project } from './sleeve-arc.mjs';
import { offerLift } from './sleeve-lift.mjs';
import {
  earlyBasis,
  preparation,
  arcPose,
  entryPose,
  elbowBasis,
  leadIn,
  approachClock,
  reachSeconds,
} from '../../src/band/crowd/withdrawal.ts';
import { clearance } from './cloth-envelope.mjs';
import { guards, space, gathered } from './sleeve-poses.mjs';

// Plan the approach last. A sleeve might be out of the way during
// contact yet clip a neighbour a tenth of a second before the load.
function reach(ctx, task, { count, window = reachSeconds, fine = false, curve = false, inspect = false }, only) {
  const { people, acts, locate, shell } = ctx;
  const { h, p, r } = task;
  const rows = Array.from({ length: count }, (_, i) => {
    const dt = -window + (i * window) / count;
    const t = h.start + dt,
      pt = locate(p.id, t);
    const obs = [];
    for (const q of people)
      if (q !== p) {
        const s = locate(q.id, t);
        if ((s.x - pt.x) ** 2 + (s.z - pt.z) ** 2 < 1.44 ** 2) obs.push(shell(q, acts[q.id](t)));
      }
    return { t, dt, obs };
  });
  function fit(side) {
    const arm = r.arms[side],
      loaded = arm.loaded;
    const initial = arm.entry;
    arm.entry = undefined;
    for (const f of rows) f.base = acts[p.id](f.t);
    arm.entry = initial;

    // Cache the pose without this arm's adjustments. A trial may
    // rotate a shoulder or change a wrist route, never the partner.
    function attempt(f, step) {
      const { mark, pose: a, solo } = f.base;
      if (solo || a.support) return;
      const pose = { ...a, arms: a.arms.slice(), shoulders: a.shoulders?.slice(), palms: a.palms?.slice() };
      pose.arms[side] = a.arms[side].slice();
      if (a.push) pose.push = { ...a.push };
      if (a.palms?.[side]) pose.palms[side] = { ...a.palms[side] };
      leadIn(pose, side, f.dt, arm);
      if (step) entryPose(pose, side, f.dt, step);
      return shell(p, { pose, mark });
    }
    if (curve) return bendApproach(h, arm, rows, fine, attempt, side, inspect);
    function cost(f) {
      const b = attempt(f);
      if (!b) return 0;
      let gap = clearance(b, side, b, 0.005, false, true)?.gap ?? 0.005;
      for (const o of f.obs) {
        const seat = loaded && f.dt > -0.072 && o.id === h.visitor;
        const v = clearance(b, side, o, 0.005, seat ? 'wrist' : false);
        if (v) gap = Math.min(gap, v.gap);
      }
      return Math.max(0, 0.003 - gap);
    }
    const rank = (frames, upper = Infinity) => {
      let sum = 0,
        max = 0;
      for (const f of frames) {
        const d = cost(f);
        if (upper === Infinity) f.last = d;
        sum += d * d;
        max = Math.max(d, max);
        if (sum + max * max * 5 >= upper) return Infinity;
      }
      if (upper === Infinity) frames.sort((a, b) => b.last - a.last);
      return sum + max * max * 5;
    };
    const picks = (scan, candidates) => {
      let best = rank(scan),
        pick = arm.entry;
      if (best < 0.000006) return;
      for (const v of candidates) {
        arm.entry = v;
        const z = rank(scan, best);
        if (z < best) {
          best = z;
          pick = v;
          if (z < 0.000001) break;
        }
      }
      arm.entry = pick;
    };
    const options = [arm.guard, ...guards, ...space];
    const early = loaded ? rows.filter(f => f.dt <= -0.138) : rows;
    const prepared = loaded ? rows.filter(f => f.dt >= -0.304) : [];
    if (loaded)
      picks(
        prepared,
        gathered.map(gather => ({ ...arm.entry, gather })),
      );
    picks(
      early,
      options.map(ready => ({ ...arm.entry, ready })),
    );
    if (loaded)
      picks(
        prepared,
        gathered.map(gather => ({ ...arm.entry, gather })),
      );
    const lifts = [
      [0, 0],
      [-8, 5],
      [8, 6],
      [13, 10],
      [-15, 9],
      [0, 14],
      [5, -9],
      [-15, -11],
      [13, -11],
    ];
    picks(
      rows,
      lifts.map(shoulder => ({ ...arm.entry, shoulder })),
    );
    if (fine && rank(rows) > 0.000008) {
      const change = (key, steps, lo, hi, scan = rows) => {
        for (const [d, x] of steps.entries()) {
          const current = arm.entry[key] ?? steps.map(() => 0);
          picks(
            scan,
            [-1, 1].map(sign => ({
              ...arm.entry,
              [key]: current.map((v, j) => (j === d ? Math.max(lo[j], Math.min(hi[j], v + sign * x)) : v)),
            })),
          );
        }
      };
      for (const scale of [1, 0.5, 0.25]) {
        const size = a => a.map(v => v * scale);
        change(
          'ready',
          size([14, 9, 17, 12, 6, 13]),
          [-46, -12, 44, 4, -15, -40],
          [85, 40, 137, 52, 14, 32],
          early,
        );
        if (loaded)
          change(
            'gather',
            size([0.033, 0.049, 0.05, 19]),
            [-0.115, -0.205, 0.127, -48],
            [0.114, -0.05, 0.269, 47],
            prepared,
          );
        change('shoulder', size([9, 8]), [-18, -15], [18, 16]);
        if (rank(rows) < 0.000004) break;
      }
    }
    return rank(rows);
  }

  if (only != null) return fit(only);
  for (const i of h.pads[0] ? [0, 1] : [1, 0]) fit(i);
}

// Reuse the same local separation planes as the returning arm. With
// weight still arriving, the torso is reserved for other people's hands.
// Only arm angles, shoulder angles and the wrist route are adjustable.
const span = [18, 18, 21, 17, 17, 14, 13, 42, 0.08, 0.09, 0.091];
function bendApproach(h, arm, rows, fine, attempt, side, inspect) {
  const initial = arm.entry,
    loaded = arm.loaded;
  function gaps(f, step) {
    const b = attempt(f, step);
    if (!b) return [0.025];
    const gap = (o, seat = false, deep = false) => clearance(b, side, o, 0.021, seat, deep)?.gap ?? 0.021;
    const list = [0.021, gap(b, false, true), gap(b)];
    for (const o of f.obs) {
      const seat = loaded && f.dt > -0.07 && o.id === h.visitor;
      list.push(gap(o, seat ? 'wrist' : false));
    }
    return list;
  }
  const weights = dt => Array.from({ length: 9 }, (_, i) => elbowBasis(approachClock(dt), i));
  return shapePath({ initial, key: 'bow', rows, gaps, span, weights, knots: 9, passes: 17, fine, inspect });
}

// The wrist approach and the earlier space-making gesture share the
// same separation solve but have different basis functions and limits.
function shapePath({ initial, key, rows, gaps, span, weights, knots, passes, fine, inspect }) {
  const score = () => {
    let peak = 0,
      sum = 0;
    for (const f of rows) {
      f.d = gaps(f);
      for (const dist of f.d) {
        const z = Math.max(0, 0.002 - dist);
        peak = Math.max(z, peak);
        sum += z * z;
      }
    }
    return 5 * peak * peak + sum;
  };
  let best = score();
  if (inspect) return best;
  if (best < (fine ? 0.0000015 : 0.000005)) return;
  const before = initial[key],
    prior = best;
  const basis = new Map(rows.map(f => [f, weights(f.dt)]));
  const limits = new Map(rows.map(f => [f, f.d.map(() => 0.0016)]));
  const zeros = () => Array.from({ length: knots }, () => span.map(() => 0));
  initial[key] = before ?? zeros();
  for (let k = 0; k < passes && best > 0.000002; k++) {
    const saved = initial[key],
      base = best;
    const planes = linearize(rows, gaps, limits, basis, span);
    const step = project(planes, saved, zeros, span);
    let better;
    for (const scale of [1, 0.64, 0.35, 0.18, 0.09, 0.045]) {
      initial[key] = saved.map((knot, n) => knot.map((value, i) => value + span[i] * scale * step[n][i]));
      const cost = score();
      if (best > cost) {
        best = cost;
        better = initial[key];
        if (best < base * 0.21) break;
      }
    }
    initial[key] = better ?? saved;
    if (!better || best > base * 0.9997) break;
    score();
  }
  if (best === prior) initial[key] = before;
  return best;
}

const earlySpan = [21, 18, 27, 20, 24, 13, 14];

// A second catch can start behind a person who is still withdrawing.
// Keep both of the earlier person's arms free. Make a short arc inside
// the blend from dancing to ready, with no change to either endpoint.
function protect(ctx, task, earlier) {
  const { locate, shell, acts } = ctx;
  const { p, h, r } = task;
  const rows = [],
    risk = [1, 1];
  for (let i = 1; i < 72; i++) {
    const dt = -preparation + i / 240,
      t = h.start + dt;
    const a = locate(p.id, t),
      obs = [];
    for (const z of earlier) {
      if (t < z.h.start - reachSeconds || t > z.h.end + 0.975) continue;
      const b = locate(z.p.id, t);
      if ((a.x - b.x) ** 2 + (a.z - b.z) ** 2 < 1.52 ** 2) obs.push(shell(z.p, acts[z.p.id](t)));
    }
    if (!obs.length) continue;
    const body = shell(p, acts[p.id](t));
    for (const o of obs)
      for (const side of [0, 1]) {
        const v = clearance(o, side, body, 0.001);
        if (v && v.side >= 0) risk[v.side] = Math.min(risk[v.side], v.gap);
      }
    rows.push({ dt, t, obs });
  }
  for (const side of [0, 1])
    if (risk[side] < 0.0003) {
      const gaps = (f, step) => {
        const a = acts[p.id](f.t);
        if (step) arcPose(a.pose, side, step);
        const m = shell(p, a);
        const row = [0.024];
        for (const o of f.obs) for (const i of [0, 1]) row.push(clearance(o, i, m, 0.025)?.gap ?? 0.025);
        return row;
      };
      shapePath({
        initial: r.arms[side].entry,
        key: 'avoid',
        rows,
        gaps,
        span: earlySpan,
        weights: earlyBasis,
        knots: 3,
        passes: 19,
        fine: false,
        inspect: false,
      });
    }
}

function neutral(arm) {
  return {
    ready: arm.loaded ? [11, 23, 113, 21, 1, 0] : arm.guard,
    gather: arm.loaded ? [0.033, -0.123, 0.215, 10] : undefined,
  };
}
// An early obstruction and a narrow final reach can require different
// guards. Try selecting by the last part alone, but always compare the
// complete approach and never let a better final frame hide a new clash.
function detour(ctx, task, side, best) {
  const arm = task.r.arms[side];
  if (arm.bow?.length > 9 && offerLift(ctx, task, side)) {
    reach(ctx, task, refine, side);
    return true;
  }
  let pick = arm.entry;
  const before = pick;
  for (const window of [0.33, 0.43]) {
    arm.entry = neutral(arm);
    reach(ctx, task, { count: 10, window }, side);
    reach(ctx, task, { count: 20, window, fine: true }, side);
    reach(ctx, task, outline, side);
    const cost = reach(ctx, task, refine, side) ?? 0;
    if (cost < best) {
      best = cost;
      pick = arm.entry;
      if (cost < 0.000004) break;
    }
  }
  arm.entry = pick;
  return pick !== before;
}

const outline = { count: 64, curve: true };
const refine = { count: 132, curve: true, fine: true };
export function prepareReach(people, tasks, acts, locate, shell, cues) {
  const context = { people, acts, locate, shell, cues };
  for (const { r, h } of tasks) {
    r.touch = h.start;
    for (const v of r.arms) v.entry = neutral(v);
  }
  // Place a ready stance, then shape the travel between that stance and
  // load. Refresh the neighbours between complete passes.
  for (const phase of [{ count: 16 }, { count: 32, fine: true }, outline, refine])
    for (const task of tasks) reach(context, task, phase);

  const changed = [];
  for (const task of tasks)
    for (const side of [0, 1]) {
      // A blocked change from a high guard to a low one can leave
      // no usable bend at all. Try a different guard in that case too.
      const cost = reach(context, task, { ...refine, inspect: true }, side);
      if (cost > 0.0002 && detour(context, task, side, cost)) changed.push(task);
    }
  // The earlier arm may have made its choice before a later one changed
  // guard. Revisit elbows whose reach windows now overlap.
  for (const task of [...tasks].reverse()) {
    const touch = task.h.start;
    if (!changed.some(b => b.h.start > touch && b.h.start < touch + preparation)) continue;
    for (const side of [0, 1]) {
      const cost = reach(context, task, { ...refine, inspect: true }, side);
      if (cost > 0.0002) reach(context, task, refine, side);
    }
  }

  for (const task of tasks) {
    const earlier = tasks.filter(
      z => z.p !== task.p && z.h.start < task.h.start && z.h.end + 0.975 > task.h.start - preparation,
    );
    if (earlier.length) protect(context, task, earlier);
  }
}
