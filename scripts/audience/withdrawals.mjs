import { choreograph } from '../../src/band/crowd/choreography.ts';
import { pathReader } from '../../src/band/crowd/flow.ts';
import { envelopes, clearance } from './cloth-envelope.mjs';
import { guards } from './sleeve-poses.mjs';
import { prepareReach } from './sleeve-entry.mjs';
import { swingFit } from './sleeve-swing.mjs';
import { restoreDance } from './sleeve-fade.mjs';
import { sleeveFitter } from './sleeve-fit.mjs';

function prepare(people, cues) {
  const holds = (cues.catches ?? []).flatMap(e => [e, ...e.relays.map(r => r.support)]).filter(h => h?.pads);
  const byId = (cues.withdrawals = people.map(() => []));
  return holds.map(h => {
    const p = people[h.guard];
    const last = Math.max(
      h.end,
      ...holds.filter(other => other.visitor === h.guard && other.start < h.end + 0.77).map(r => r.end),
    );
    const arms = h.pads.map((v, side) => {
      const sign = side === 0 ? 1 : -1;
      return {
        loaded: !!v,
        guard: guards[(v ? 3 : 0) + (p.mood > 0.79 ? 3 : 0) + Number(sign === p.handed)],
        delay: 0.014 + 0.01 * sign * p.handed,
        settle: 0.51 + 0.026 * p.shift + 0.012 * sign * p.handed,
      };
    });
    const r = {
      release: h.end,
      turnAt: last + 0.037,
      turn: [p.handed * (4 + 4 * p.mood), 2 * p.roll, -2 - 3 * p.shift],
      arms,
    };
    byId[h.guard].push(r);
    const switchable =
      h.side != null &&
      !holds.some(
        b => b !== h && Math.abs(b.start - h.start) < 1.64 && (b.visitor === h.guard || b.visitor === h.visitor),
      );
    return { h, r, p, switchable };
  });
}

// The narrowest sleeve clearance can occur before either hand takes
// load. Start a bystander's existing elbow fold a little earlier only
// when it materially clears the way. Recheck the far side of the arm.
function prepareSleeves(people, cues, locate, acts, shell) {
  for (const [key, rows] of (cues.cover ?? []).entries()) {
    const p = people[key >> 1],
      side = key % 2;
    for (const [j, cover] of rows.entries()) {
      const start = cover.start;
      const handles = cues.catches.filter(
        e =>
          e.start > start - 0.45 &&
          e.start < start + 0.45 &&
          e.guard !== p.id &&
          e.visitor !== p.id &&
          !e.relays.some(l => l.support?.pads && l.to === p.id),
      );
      if (!handles.length) continue;
      const focus = new Set(
        handles.flatMap(e => [e.guard, e.visitor, ...e.relays.filter(l => l.support?.pads).map(l => l.to)]),
      );
      const at = locate(p.id, start);
      const near = [...focus].some(id => {
        const pt = locate(id, start);
        return (pt.x - at.x) ** 2 + (pt.z - at.z) ** 2 < 1.43 ** 2;
      });
      if (!near) continue;
      const times = Array.from({ length: 13 }, (_, i) => {
        const t = start - 0.406 + i / 32;
        const pt = locate(p.id, t);
        const obstacles = [];
        for (const q of people)
          if (p !== q) {
            const a = locate(q.id, t);
            if ((pt.x - a.x) ** 2 + (pt.z - a.z) ** 2 < 1.24 ** 2) obstacles.push(q);
          }
        return { t, obstacles, cache: new Map() };
      });
      function cost(fast) {
        let peak = 0,
          area = 0;
        for (const { t, obstacles, cache } of times) {
          const m = shell(p, acts[p.id](t));
          for (const q of obstacles) {
            if (fast && !focus.has(q.id)) continue;
            if (!cache.has(q.id)) cache.set(q.id, shell(q, acts[q.id](t)));
            const v = clearance(m, side, cache.get(q.id), 0.007);
            if (!v) continue;
            const loss = 0.007 - v.gap;
            peak = Math.max(peak, loss);
            area += loss * loss;
          }
        }
        return area + peak * peak * 4;
      }
      if (cost(true) < 0.00014) continue;
      let best = cost(false),
        pick = start;
      for (const offset of [0.055, 0.109]) {
        if (j && rows[j - 1].end + 0.65 > start - offset) break;
        cover.start = start - offset;
        const loss = cost(false);
        if (loss < best - 0.0001) {
          best = loss;
          pick = cover.start;
        }
      }
      cover.start = pick;
    }
  }
}

// A neighbour may already have a safe space-making fold. When that elbow
// opens into the withdrawing hand, try holding it a fraction longer. Keep
// the original timing unless both gestures fit more comfortably together.
function exchange({ h, r, p }, stage, build, cues) {
  const { penalty, trace } = stage.report();
  if (penalty < 0.00008) return;
  for (const { other, side, gap, dt } of trace) {
    if (gap > 0.001 || other === p.id || side < 0 || dt <= 0.08) continue;
    const rows = cues.cover?.[2 * other + side];
    const k = rows?.findIndex(x => x.end > h.end + dt - 0.35 && x.end < h.end + dt + 0.05);
    if (k == null || k < 0) continue;
    const job = rows[k];
    const end = job.end;
    const next = rows[k + 1]?.start ?? Infinity;
    const saved = structuredClone(r),
      pads = structuredClone(h.pads);
    for (const until of [h.end + dt + 0.03, h.end + dt + 0.19]) {
      if (until < end + 0.035 || next - until < 0.66) continue;
      job.end = until;
      const alt = build({ h, r, p }, true);
      alt.fit();
      if (alt.report().penalty < Math.min(0.00012, penalty * 0.21)) return;
      job.end = end;
      Object.assign(r, structuredClone(saved));
      h.pads = structuredClone(pads);
    }
    return;
  }
}

// All searches run when preparing a take. The viewer only evaluates
// the resulting joint paths at the requested recording time.
export function planWithdrawals(people, cues, paths, dress) {
  const tasks = prepare(people, cues);
  if (!tasks.length) return;
  const acts = choreograph(people, cues, paths);
  const locate = pathReader(paths, people.length),
    shell = envelopes(dress);
  prepareSleeves(people, cues, locate, acts, shell);
  const build = sleeveFitter(people, cues, acts, locate, shell, dress);
  // First find room for both arms, then revisit the path with the
  // newly posed neighbours and the exact touch times.
  for (const refine of [false, true]) {
    for (const item of tasks) {
      const stage = build(item, refine);
      stage.fit();
      if (refine) exchange(item, stage, build, cues);
    }
  }
  // A later gesture can swing through the previous one. Check both
  // time directions without feeding the pose back into the simulation.
  for (const item of tasks) build(item, false, true).resume();
  for (const item of [...tasks].reverse()) build(item, true, true).resume();
  // Clear the cuff first. Only then tighten the fit higher on the sleeve.
  for (const finish of [false, true]) {
    for (const item of tasks) build(item, true, true).polish(finish);
  }
  // Fit the narrowest passages jointly, including a neighbour who is
  // already making room. Establish the loaded wrist first so the reach
  // can join it without changing either endpoint.
  for (const item of tasks) build(item, true, true).passage(tasks);
  prepareReach(people, tasks, acts, locate, shell, cues);
  for (const item of tasks) build(item, true, true).passage(tasks, true);
  swingFit(people, tasks, acts, locate, shell, cues);
  restoreDance(people, tasks, acts, locate, shell, cues);
  // A late blend can pair two arms that were fitted in different passes.
  // Preserve both contact clocks and correct their composed motion.
  for (const item of tasks) build(item, true, true).finishExit(tasks);
}
