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

function controller({ p, side, r, h, cover, entry, late }, fine, bounds) {
  const light = cover && !cover.angles && !late;
  const field = cover ? 'bend' : 'bow';
  const path = cover ?? entry ?? r.arms[side];
  const original = path[field];
  let curve = original ?? Array.from({ length: 9 }, () => empty(cover ? 7 : entry ? 11 : 14));
  // A neighbouring dancer only needs a broad response. The wider knot
  // spacing prevents a tiny pinch from producing a fast wrist twitch.
  while (curve.length < (light ? 9 : fine ? 45 : 21)) curve = splitElbowArc(curve);
  // Only one arm per receiver can request a weight transfer. A crowded
  // approach can use the clavicle and elbow but cannot move the pelvis.
  if (fine && !cover && !entry && curve[0].length === 14 && !(r.arms[1 - side]?.bow?.[0]?.length > 14))
    curve = curve.map(row => [...row, 0, 0]);
  const variable = curve.map(row =>
    row.map((z, j) => {
      const scale = spans[j],
        limit = light ? 6 : Math.max(Math.abs(z), scale);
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
  return {
    h,
    r,
    p,
    side,
    entry,
    late,
    resolution: curve.length,
    loaded: !!h?.pads[side],
    columns,
    trial,
    commit,
    undo,
  };
}

// Sample both people on the same recording clock. Their release times,
// spline resolutions and start of hand contact can all be different.
function sampleLane({ people, acts, locate, shell }, controls, lo, hi, dense) {
  const [first, second] = controls;
  const stepRate = dense ? 480 : first.entry && first.resolution > 21 ? 300 : rate;
  const times = new Set([lo, hi]);
  for (let i = Math.ceil(lo * stepRate); i <= hi * stepRate; i++) times.add(i / stepRate);
  for (const { h } of controls)
    if (h) for (const t of [h.start, h.time, h.end]) if (t >= lo && t <= hi) times.add(t);
  if (first.late) for (const t of [first.late.lo, first.late.hi]) if (t >= lo && t <= hi) times.add(t);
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

function passage(context, movers, lo, hi, fine, dense = false) {
  const { shell, cues } = context;
  const bounds = [],
    controls = movers.map(u => controller(u, fine, bounds));
  const [first, second] = controls;
  const samples = sampleLane(context, controls, lo, hi, dense);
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
    if (!first.entry && !first.late && t > first.r.turnAt) {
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
    const working = first.late
      ? first.late.lo <= t && t <= first.late.hi
      : first.entry
        ? t >= h.start - reachSeconds && t < h.start
        : t >= h.start && t <= h.end + 0.985;
    // Aim for 2 mm on this passage. Preserve the original spacing
    // up to 1 mm on the other arm and across the easing boundaries.
    return gaps.map((x, k) =>
      working && (second?.late || k === 0 || k === 2 || k === 3 || k === 4) ? 0.002 : Math.min(0.001, x),
    );
  }
  const { current, start, best } = separate(samples, measure, bounds, targets);
  if (best < start) {
    if (second && !second.late && movers[1].cover && !movers[1].cover.angles) {
      // The helper must not exchange the blocked lane for a new
      // crossing against their own shirt or a third person.
      for (const sample of samples) {
        const d = measure(sample, current);
        if (d[1] < sample.goal[1] - 0.00035 || d[5] < sample.goal[5] - 0.00035) return start;
      }
    }
    for (const c of controls) c.commit(current);
    if (
      first.loaded &&
      !first.entry &&
      !first.late &&
      (!context.reaches(first.side) || !context.anchorOK(first.side))
    ) {
      for (const c of controls) c.undo();
      return start;
    }
  }
  return best;
}

// A common example is two supporters reaching the same back from
// different sides. Their spare elbows may each need the other's space.
// First see if an existing, unloaded fold can make room.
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

// For a relative correction, only the two low-weight ends of a
// neighbouring fold are allowed to overlap. Its held stance is fixed.
function freeElbow(cues, tasks, other, hand, start, end, cross = 0) {
  const overlaps = (a, b) => a < end && b > start;
  const row = cues.cover[other * 2 + hand];
  if (!row || row.some(f => overlaps(f.start - 0.304 + cross, f.end + 0.35 - cross))) return;
  if (tasks.some(j => (j.p.id === other || j.h.visitor === other) && overlaps(j.h.start - 1.38, j.h.end + 2.6)))
    return;
  if (cues.guards?.[2 * other + hand]?.some(([a, b]) => overlaps(a - 0.49, b + 0.58))) return;
  if (cues.solos?.[other]?.some(f => overlaps(f.start, f.end))) return;
  if (cues.pushes?.[other]?.some(f => overlaps(f.time - 0.22, f.time + 0.274))) return;
  return row;
}

// If a free elbow still blocks the only remaining path, give the
// neighbour a small relative shoulder motion on their own beat. Leave
// every existing contact, push, solo and authored cover untouched.
function yieldElbow(context, tasks, first, lo, hi, threshold) {
  const { h, p, side } = first;
  const { people, cues, acts, shell, frame } = context;
  if (!cues.cover) return;
  let closest;
  for (let k = Math.ceil(lo * 480); k < hi * 480; k++) {
    const t = k / 480;
    const m = shell(p, acts[p.id](t));
    for (const o of frame(t - h.end).obs) {
      if (o.id === h.visitor) continue;
      const hit = clearance(m, side, o, 0.006);
      if (!hit || hit.side < 0 || hit.gap >= (closest?.gap ?? 0.006)) continue;
      closest = { ...hit, t };
    }
  }
  if (!closest) return;
  const { other, side: hand, t } = closest;
  const start = t - 0.304,
    end = t + 0.35,
    row = freeElbow(cues, tasks, other, hand, start, end);
  if (!row) return;
  const cover = { start: t, end: t };
  const second = { p: people[other], side: hand, cover };
  const prev = first.entry.bow;
  const loss = passage(context, [first, second], Math.min(start, lo), Math.max(end, hi), true, true);
  if (loss < threshold && cover.bend) {
    row.push(cover);
    row.sort((a, b) => a.start - b.start);
  } else if (prev) first.entry.bow = prev;
  else delete first.entry.bow;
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
    if (passage(context, movers, lo, hi, false) > 0.000011) {
      const loss = passage(context, movers, lo, hi, true);
      // A pinch that survives the shared fit can be shorter than a
      // single video frame. Sample both arms eight times per frame.
      if (lead && loss > 0.000011) {
        const left = passage(context, movers, lo, hi, true, true);
        if (!other && left > 0.000011 && movers[0].entry) yieldElbow(context, tasks, movers[0], lo, hi, left);
      }
    }
  }
}

// Once both adjacent gestures have been fitted, measure their actual
// overlap. A guard may lower an elbow just as another guard is rising.
// Work on the composed motion and retain both original clocks.
export function finishExit(context, tasks) {
  const { p, h, r, acts, frame, cues, shell } = context;
  const s = r.swings?.[1];
  if (!s || !cues.cover?.[p.id * 2] || !cues.cover[p.id * 2 + 1]) return;
  const late = { lo: s.at, hi: s.at + s.width };
  const fits = [[], []];
  // An earlier partner may already have changed this arm. Revisit
  // that arm at sub-frame resolution, including its closest *third*
  // neighbour. Otherwise use the recording-aligned grid, which also
  // includes the path samples where travel can change direction.
  const active = [0, 1].some(side =>
    cues.cover[2 * p.id + side]?.some(f => !f.angles && f.end > late.lo && f.start < late.hi),
  );
  const hz = active ? 480 : rate;
  const first = Math.floor(hz * s.at),
    last = Math.ceil(hz * late.hi);
  for (let k = first; k <= last; k++) {
    const t = Math.max(late.lo, Math.min(late.hi, k / hz));
    const q = acts[p.id](t);
    if (q.solo || q.pose.support) continue;
    const a = shell(p, q),
      obs = frame(t - h.end).obs;
    for (const side of [0, 1]) {
      if (q.pose.palms?.[side]?.weight || (q.pose.push?.side === side && q.pose.push.weight)) continue;
      const self = clearance(a, side, a, 0.001, false, true);
      let near, peer;
      for (const b of obs) {
        const hit = clearance(a, side, b, 0.006);
        if (!hit) continue;
        if (!near || hit.gap < near.gap) near = hit;
        if (hit.side >= 0 && (!peer || hit.gap < peer.gap)) peer = hit;
      }
      if (Math.min(self?.gap ?? margin, near?.gap ?? margin) < (active ? 0.001 : 0.00025))
        fits[side].push({ t, peer });
    }
  }
  for (const [side, risks] of fits.entries()) {
    if (!risks.length) continue;
    const start = risks[0].t - 0.014,
      end = risks.at(-1).t + 0.014;
    const cover = { start, end };
    const a = start - 0.304,
      b = end + 0.35;
    const closest = risks.filter(q => q.peer).sort((x, y) => x.peer.gap - y.peer.gap)[0];
    const movers = [{ p, h, r, side, late, cover }];
    if (closest) {
      const {
        peer: { other, side: hand },
        t,
      } = closest;
      const partner = tasks.find(z => {
        const stroke = z.r.swings?.[1];
        return z.p.id === other && stroke && stroke.at <= t && t <= stroke.at + stroke.width;
      });
      if (partner && cues.cover[2 * other + hand])
        movers.push({ ...partner, side: hand, late, cover: { start, end } });
      else if (freeElbow(cues, tasks, other, hand, a, b, 0.085))
        movers.push({ p: context.people[other], side: hand, cover: { start, end } });
    }
    // The correction is additive. Install its spline once so the next
    // refinement and the next person both see the resulting posture.
    const last = movers[1]?.late ? 2 : 1;
    for (let pass = 0; pass <= last; pass++) {
      let loss = passage(context, movers, a, b, pass > 0, active || pass === 2);
      // If making room would bring the bystander's elbow into their
      // shirt, try the withdrawing arm alone. Don't spend the second
      // pass asking the same neighbour to move farther.
      if (pass === 0 && movers[1] && !movers[1].late && !cover.bend && loss > 0.000001) {
        movers.pop();
        loss = passage(context, movers, a, b, false, active);
      }
      for (const mover of movers) {
        const row = cues.cover[2 * mover.p.id + mover.side];
        if (mover.cover.bend && !row.includes(mover.cover)) {
          row.push(mover.cover);
          row.sort((x, y) => x.start - y.start);
        }
      }
      if (loss < 0.000001) break;
    }
  }
}
