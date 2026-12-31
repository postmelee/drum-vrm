import { clearance } from './cloth-envelope.mjs';
import { isolate } from './sleeve-arc.mjs';
import { separate } from './sleeve-project.mjs';
import { coverClock, coverWeight } from '../../src/band/crowd/neighbours.ts';
import {
  approachClock,
  arcPose,
  elbowBasis,
  entryWeight,
  reachSeconds,
  splitElbowArc,
} from '../../src/band/crowd/withdrawal.ts';

// Bounds per control in arcPose order. Angles are in degrees. The three
// gather channels and optional last two pelvis channels use rig metres.
const spans = [27, 27, 28, 21, 28, 20, 18, 53, 0.108, 0.087, 0.102, 16, 12, 11, 0.028, 0.027];
const rate = 120;
const empty = n => Array(n).fill(0);

function controller({ p, side, r, h, cover, entry }, fine, bounds) {
  const field = cover ? 'bend' : 'bow';
  const path = cover ?? entry ?? r.arms[side];
  const original = path[field];
  let curve = original ?? Array.from({ length: 9 }, () => empty(cover ? 7 : entry ? 11 : 14));
  while (curve.length < (fine ? 45 : 21)) curve = splitElbowArc(curve);
  // Only one arm per receiver can request a weight transfer. A crowded
  // approach can use the clavicle and elbow but cannot move the pelvis.
  if (fine && !cover && !entry && curve[0].length === 14 && !(r.arms[1 - side]?.bow?.[0]?.length > 14))
    curve = curve.map(row => [...row, 0, 0]);
  const variable = curve.map(row =>
    row.map((z, j) => {
      const scale = spans[j],
        limit = Math.max(Math.abs(z), scale);
      return bounds.push([(-limit - z) / scale, (limit - z) / scale]) - 1;
    }),
  );
  function columns(t, state, actor, canTurn) {
    if (state.solo || state.pose.support) return [];
    const pose = state.pose,
      palm = pose.palms?.[side];
    // The guard is evaluated while neither a palm nor a push has load.
    // Use exactly the gain of the control during playback.
    if (cover && (palm?.weight || (pose.push?.side === side && pose.push.weight))) return [];
    const gain = entry ? entryWeight(t - h.start) : cover ? coverWeight(t, cover) : 1;
    if (!gain) return [];
    const at = entry ? approachClock(t - h.start) : cover ? coverClock(t, cover) : t - h.end;
    const weights = [];
    for (let j = 0; j < curve.length; j++) {
      const w = gain * elbowBasis(at, j, curve.length);
      if (w > 0) weights.push([j, w]);
    }
    const cols = [];
    if (weights.length)
      for (let k = 0; k < curve[0].length; k++) {
        if (k >= 11 && (!canTurn || t <= r.turnAt || t - r.turnAt >= 0.98)) continue;
        if (k >= 7 && k < 11 && (!palm || (k >= 8 && !palm.gather))) continue;
        cols.push({
          actor,
          channel: k,
          scale: spans[k],
          stencil: weights.map(([index, w]) => [variable[index][k], w]),
        });
      }
    return cols;
  }
  function trial(state, delta, t) {
    const frame = isolate(state, side);
    const pose = frame.pose;
    if (pose.palms) pose.palms = pose.palms.map((a, j) => (j === side && a ? { ...a } : a));
    const turning = r && t > r.turnAt;
    if (turning) pose.head = pose.head.slice();
    arcPose(pose, side, delta, turning ? t - r.turnAt : undefined);
    return frame;
  }
  function commit(step) {
    const next = curve.map((row, l) => row.map((x, j) => x + step[variable[l][j]] * spans[j]));
    const compact = next[0].length > 14 && !next.some(row => row[14] || row[15]);
    path[field] = compact ? next.map(row => row.slice(0, 14)) : next;
  }
  function undo() {
    if (original) path[field] = original;
    else delete path[field];
  }
  return { h, r, p, side, entry, resolution: curve.length, loaded: !!h?.pads[side], columns, trial, commit, undo };
}

// Sample both people on the same recording clock. Their release times,
// spline resolutions and start of hand contact can all be different.
function sampleLane({ people, acts, locate, shell }, controls, lo, hi) {
  const [first, second] = controls;
  const stepRate = first.entry && first.resolution > 21 ? 300 : rate;
  const times = new Set([lo, hi]);
  for (let i = Math.ceil(lo * stepRate); i <= hi * stepRate; i++) times.add(i / stepRate);
  for (const { h } of controls)
    if (h) for (const t of [h.start, h.time, h.end]) if (t >= lo && t <= hi) times.add(t);
  const canTurn = !first.entry && !second;
  return [...times]
    .sort((a, b) => a - b)
    .map(t => {
      const points = controls.map(c => locate(c.p.id, t)),
        states = controls.map(c => acts[c.p.id](t)),
        others = [];
      for (const q of people)
        if (q !== first.p && q !== second?.p) {
          const u = locate(q.id, t);
          if (points.some(k => (u.x - k.x) ** 2 + (u.z - k.z) ** 2 < 1.44 ** 2))
            others.push(shell(q, acts[q.id](t)));
        }
      const columns = controls.flatMap((ctrl, i) => ctrl.columns(t, states[i], i, canTurn));
      return { t, states, others, columns };
    });
}

function shirt(ctrl, other, t) {
  return ctrl.loaded &&
    (!ctrl.entry || t > ctrl.h.start - 0.07) &&
    other.id === ctrl.h.visitor &&
    t <= ctrl.h.end + 0.036
    ? 'wrist'
    : false;
}
const margin = 0.013;
function gap(a, side, b, braced = false) {
  return clearance(a, side, b, margin, braced, a === b)?.gap ?? margin;
}

function passage(context, movers, lo, hi, fine) {
  const { shell, cues } = context;
  const bounds = [],
    controls = movers.map(u => controller(u, fine, bounds));
  const [first, second] = controls;
  const samples = sampleLane(context, controls, lo, hi);
  function measure({ states, columns, others, t }, step, tweak) {
    const changes = controls.map(() => empty(spans.length));
    for (const { stencil, actor, channel, scale } of columns) {
      let x = 0;
      for (const [index, weight] of stencil) x += step[index] * weight;
      changes[actor][channel] = x * scale;
    }
    if (tweak) changes[tweak.actor][tweak.channel] += tweak.size;
    const [a, b] = controls.map((ctrl, i) => shell(ctrl.p, ctrl.trial(states[i], changes[i], t)));
    // Keep distinct constraints for the two shirts, both sides of the
    // passage and each arm's closest remaining neighbour.
    const distances = [
      gap(a, first.side, a),
      b ? gap(b, second.side, b) : margin,
      b ? gap(a, first.side, b, shirt(first, b, t)) : margin,
      b ? gap(b, second.side, a, shirt(second, a, t)) : margin,
    ];
    for (const [i, ctrl] of controls.entries()) {
      let far = margin;
      for (const z of others) far = Math.min(far, gap(i ? b : a, ctrl.side, z, shirt(ctrl, z, t)));
      distances.push(far);
    }
    // A torso turn can bring a different arm into the corridor.
    if (!first.entry && t > first.r.turnAt) {
      const j = 1 - first.side;
      let lower = gap(a, j, a);
      for (const z of others) {
        lower = Math.min(lower, gap(a, j, z));
        if (cues.withdrawals[z.id].some(s => t > s.release - 0.31 && t < s.release + 1.086))
          lower = Math.min(lower, gap(z, 0, a), gap(z, 1, a));
      }
      if (b) lower = Math.min(lower, gap(a, j, b), gap(b, 1 - second.side, a));
      distances.push(lower);
    }
    return distances;
  }
  function targets(t, gaps) {
    const h = first.h;
    const working = first.entry ? t >= h.start - reachSeconds && t < h.start : t >= h.start && t <= h.end + 0.985;
    // Aim for 2 mm on this passage. Preserve the original spacing
    // up to 1 mm on the other arm and across the easing boundaries.
    return gaps.map((x, k) =>
      working && (k === 0 || k === 2 || k === 3 || k === 4) ? 0.002 : Math.min(0.001, x),
    );
  }
  const { current, start, best } = separate(samples, measure, bounds, targets);
  if (best < start) {
    for (const c of controls) c.commit(current);
    if (first.loaded && !first.entry && (!context.reaches(first.side) || !context.anchorOK(first.side))) {
      for (const c of controls) c.undo();
      return start;
    }
  }
  return best;
}

// A common example is two supporters reaching the same back from
// different sides. Their spare elbows may each need the other's space.
// A bystander can join the fit only through an existing, unloaded fold.
function neighbour(context, tasks, { t, near }, lead) {
  if (!near || near.side < 0) return;
  const { other, side } = near;
  const next = tasks.find(j => j.p.id === other && t >= j.h.start - 0.51 && t <= j.h.end + 1.03);
  if (next) {
    if (next.h.pads[side]) return;
    return { ...next, side, entry: lead && t < next.h.start ? next.r.arms[side].entry : null };
  }
  const cover = context.cues.cover?.[2 * other + side]?.find(x => x.start - 0.26 < t && x.end + 0.3 > t);
  if (cover) return { p: context.people[other], side, cover };
}

export function fitPassage(context, tasks, lead = false) {
  const { p, h, r, acts, shell, frame } = context;
  const episodes = [[], []];
  const times = new Set(lead ? [] : [h.start, h.time, h.end]);
  const start = lead ? h.start - reachSeconds : h.start;
  const end = lead ? Math.ceil(h.start * rate) - 1 : Math.floor((h.end + 0.98) * rate);
  for (let i = Math.ceil(start * rate); i <= end; i++) times.add(i / rate);
  for (const t of [...times].sort((a, b) => a - b)) {
    const state = acts[p.id](t);
    if (state.solo || state.pose.support) continue;
    const body = shell(p, state),
      { obs } = frame(t - h.end);
    for (const side of [0, 1]) {
      const own = clearance(body, side, body, 0.001, false, true);
      const ctrl = { h, loaded: !!h.pads[side], entry: lead };
      let near;
      for (const z of obs) {
        const hit = clearance(body, side, z, margin, shirt(ctrl, z, t));
        if (hit && (!near || hit.gap < near.gap)) near = hit;
      }
      const worst = Math.min(own?.gap ?? 0.001, near?.gap ?? margin);
      // Approach already has a dense single-arm pass. Only reopen a
      // pinched corridor there. Check smaller gaps through the release.
      if (worst < (lead ? -0.003 : 0.0002)) episodes[side].push({ t, gap: worst, near });
    }
  }
  for (const [side, rows] of episodes.entries()) {
    if (!rows.length) continue;
    const worst = rows.reduce((a, b) => (a.gap <= b.gap ? a : b));
    const movers = [{ p, h, r, side, entry: lead ? r.arms[side].entry : null }];
    const other = neighbour(context, tasks, worst, lead);
    if (other) movers.push(other);
    const lo = lead ? start : Math.max(h.start - 0.09, rows[0].t - 0.28);
    // The bystander's natural fold can outlast this person's reach.
    // Check its overlap into the hold before accepting that curve.
    const overlap = other?.cover ? 0.41 : other?.r && !other.entry ? 0.24 : 0;
    const hi = lead ? h.start + overlap : Math.min(h.end + 1.06, rows.at(-1).t + 0.27);
    if (passage(context, movers, lo, hi, false) > 0.000011) passage(context, movers, lo, hi, true);
  }
}
