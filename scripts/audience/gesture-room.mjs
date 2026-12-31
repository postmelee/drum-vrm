import { choreograph } from '../../src/band/crowd/choreography.ts';
import { hz } from '../../src/band/crowd/drive.ts';
import { ensemble } from '../../src/band/crowd/ensemble.ts';
import { pathReader, pathRate } from '../../src/band/crowd/flow.ts';
import { gestureRoom, idleHz } from '../../src/band/crowd/gesture-room.ts';
import { envelopes, clearance as surface } from './cloth-envelope.mjs';
import { groupWindow } from '../../src/band/crowd/withdrawal.ts';
import { ease } from '../../src/band/model.ts';
import { shirtRadii, sampler, clearance, shirt, offers, face, move, leadArm, improvesArm } from './arm-space.mjs';

const { abs, min, max, floor, ceil } = Math;

// The first and last free strokes may have been extended to bridge
// two close catches. Include those outer lobes in the neighbour reserve.
function strokes(row) {
  const first = row.swings?.[0],
    last = row.swings?.at(-1);
  if (first && last) return [first.at - first.width - first.tail, last.at + last.width + last.tail];
  return [row.release - 0.92, row.release + 1.35];
}

// Reserve the entire pressure chain, including the outer easing lobes
// before and after the group. A bystander who passes close at any point
// keeps both original arms for the entire interval.
function protect(people, cues, path) {
  const held = people.map(() => []);
  for (const e of [...(cues.catches ?? []), ...(cues.yields ?? [])]) {
    const { lo, hi } = groupWindow(e);
    let start = lo - 0.46,
      end = hi + 0.46;
    for (const hold of [e, ...e.relays.map(r => r.support).filter(Boolean)]) {
      for (const row of cues.withdrawals?.[hold.guard] ?? []) {
        if (abs(row.release - hold.end) > 1e-6) continue;
        const [a, b] = strokes(row);
        start = min(start, a);
        end = max(end, b);
      }
    }
    const ids = [e.guard, e.visitor, ...e.relays.map(h => h.to)];
    const near = new Set(ids);
    for (let k = floor(start * pathRate); k <= ceil(end * pathRate); k++) {
      const cluster = ids.map(id => path(id, k / pathRate));
      for (const { id } of people) {
        if (near.has(id)) continue;
        const a = path(id, k / pathRate);
        if (cluster.some(b => (a.x - b.x) ** 2 + (a.z - b.z) ** 2 < 2.15 ** 2)) near.add(id);
      }
    }
    for (const id of near) held[id].push([start, end]);
  }
  return people.map(({ id }) => {
    const row = held[id];
    for (const e of cues.withdrawals?.[id] ?? []) row.push(strokes(e));
    for (const e of cues.solos?.[id] ?? []) row.push([e.start, e.end]);
    for (const e of cues.impacts?.[id] ?? []) row.push([e.time - 0.37, e.time + 1.22]);
    for (const e of cues.pushes?.[id] ?? []) row.push([e.time - 0.22, e.time + 0.274]);
    for (const e of cues.avoid?.[id] ?? []) row.push([e.time - 0.25, e.time + 0.25]);
    return [2 * id, 2 * id + 1].map(index => {
      const spans = row.slice();
      for (const [a, b] of cues.guards?.[index] ?? []) spans.push([a - 0.49, b + 0.58]);
      for (const e of cues.cover?.[index] ?? []) spans.push([e.start - 0.304, e.end + 0.35]);
      return spans.sort((a, b) => a[0] - b[0]);
    });
  });
}

function subtract(phrases, busy) {
  const free = [];
  for (const [lo, hi] of phrases) {
    let t = lo;
    for (const [a, b] of busy) {
      if (a >= hi) break;
      if (a - t > 0.28) free.push([t, a]);
      t = max(b, t);
    }
    if (hi - t > 0.28) free.push([t, hi]);
  }
  return free;
}

const zero = [0, 0, 0, 0, 0];
function moveCost(a, b) {
  return (
    (a[0] - b[0]) ** 2 +
    (a[1] - b[1]) ** 2 +
    0.34 * (a[2] - b[2]) ** 2 +
    0.31 * (a[3] - b[3]) ** 2 +
    1.3 * (a[4] - b[4]) ** 2
  );
}

function choose(arc, source, side, radius, alternatives, near) {
  const original = source.arms[side];
  const self = shirt(original, source, radius);
  const options = [{ v: zero, cost: 12000 * self.loss }];
  if (alternatives.length) {
    const scale = source.scale;
    const pairs = near.map(q => clearance(original, scale, q.body));
    for (const { next, moves } of alternatives) {
      const v = moves[side];
      if (!v) continue;
      const arm = next.arms[side];
      const proposed = shirt(arm, source, radius);
      if (proposed.loss > self.loss + 0.00003) continue;
      let penalty = 12000 * proposed.loss + 0.00085 * moveCost(v, zero);
      penalty += 12000 * max(0, proposed.cuff - self.cuff) ** 2;
      for (let j = 0; j < near.length; j++) {
        const gap = clearance(arm, scale, near[j].body);
        const increase = min(0, pairs[j]) - min(0, gap);
        if (face(arm, scale, near[j]) || increase > 0.004) {
          penalty = Infinity;
          break;
        }
        penalty += 18000 * max(0, increase) ** 2;
      }
      if (Number.isFinite(penalty)) options.push({ v, cost: penalty });
    }
  }
  // Minimise effort and unnecessary changes of route across the whole
  // phrase. Keep the original pose as a feasible fallback at every step.
  const previous = arc.last ?? [{ v: zero, loss: 0 }];
  for (const o of options) {
    o.loss = Infinity;
    for (const p of previous) {
      const score = p.loss + 0.014 * moveCost(o.v, p.v) + o.cost;
      if (score < o.loss) {
        o.prev = p;
        o.loss = score;
      }
    }
  }
  arc.last = options;
}

// Only sample dancers on their assigned phrases. They share forward
// kinematics for any neighbours that are close to both of them.
function timeline(plan) {
  const frames = new Map();
  for (const [id, arms] of plan.entries())
    for (const [side, arm] of arms.entries())
      for (const arc of arm)
        for (let k = floor(arc.start * hz); k <= ceil(arc.end * hz); k++) {
          if (!frames.has(k)) frames.set(k, new Map());
          const frame = frames.get(k);
          if (!frame.has(id)) frame.set(id, []);
          frame.get(id)[side] = arc;
        }
  return [...frames].sort((a, b) => a[0] - b[0]);
}

function solve(people, acts, path, plan, radius) {
  const sample = sampler();
  for (const [k, entries] of timeline(plan)) {
    const t = k / hz;
    const cache = new Map();
    function at(id) {
      if (!cache.has(id)) {
        const frame = acts[id](t);
        const raw = sample(frame, people[id].scale);
        cache.set(id, { raw, frame });
      }
      return cache.get(id);
    }
    for (const [id, arcs] of entries) {
      const { raw, frame } = at(id);
      const { pose, mark } = frame;
      const trials = [],
        near = [];
      if (!(pose.push || pose.palms || pose.support || pose.shoulders || frame.solo)) {
        const offersBySide = [0, 1].map(i => arcs[i] && offers(pose.arms[i], shirt(raw.arms[i], raw, radius[id])));
        const n = max(...offersBySide.map(a => a?.length ?? 0));
        if (n) {
          for (const p of people) {
            if (p.id === id) continue;
            const b = path(p.id, t);
            if ((mark.x - b.x) ** 2 + (mark.z - b.z) ** 2 > 1.16 ** 2) continue;
            near.push(at(p.id).raw);
          }
          for (let j = 0; j < n; j++) {
            const moves = offersBySide.map(a => a?.[j]);
            trials.push({ moves, next: sample(move(frame, moves), raw.scale) });
          }
        }
      }
      for (let i = 0; i < 2; i++) if (arcs[i]) choose(arcs[i], raw, i, radius[id], trials, near);
    }
  }
}

// Trace the least costly continuous path back to the first frame.
// Spread a change of elbow strategy over the surrounding 200 ms.
function finish(arc) {
  let best;
  for (const o of arc.last) {
    const effort = o.loss + 0.014 * moveCost(o.v, zero);
    if (!best || effort < best.effort) best = { node: o, effort };
  }
  const controls = [];
  for (let p = best.node; p?.prev; p = p.prev) controls.push(p.v);
  controls.reverse();
  const offsets = [];
  for (let i = 0; i < controls.length; i++) {
    for (let j = 0; j < 5; j++) {
      const x = k => controls[i + k]?.[j] ?? 0;
      const value = (x(-2) + 4 * x(-1) + 6 * x(0) + 4 * x(1) + x(2)) / 16;
      offsets.push(Math.round(10 * value));
    }
  }
  return { start: arc.start, end: arc.end, offsets };
}

// Recheck the smoothed result between control points against the posed
// wardrobe. The first pass can miss a hood or a wide cuff. Give back
// travel around a new crossing or a deeper existing brush.
function review(people, acts, path, plan, dress) {
  const sample = sampler(),
    cloth = envelopes(dress);
  const cut = new Map();
  for (const [k, entries] of timeline(plan)) {
    const t = (k + 0.5) / hz;
    const cache = new Map();
    function at(id) {
      if (!cache.has(id)) {
        const base = acts[id](t),
          scale = people[id].scale;
        const next = entries.has(id) ? move(base) : base;
        if (next !== base) gestureRoom(next.pose, t, plan[id]);
        cache.set(id, { base, next, body: sample(next, scale) });
      }
      return cache.get(id);
    }
    function skin(id, before) {
      const row = at(id);
      const key = before && row.base !== row.next ? 'baseCloth' : 'cloth';
      return (row[key] ??= cloth(people[id], before ? row.base : row.next));
    }
    for (const [id, arcs] of entries) {
      const { base, next, body } = at(id);
      for (let side = 0; side < 2; side++) {
        const arc = arcs[side];
        if (!arc || base.pose.arms[side][1] === next.pose.arms[side][1]) continue;
        const arm = body.arms[side];
        function risk(j) {
          const other = at(j).body;
          if (id !== j) {
            if (face(arm, body.scale, other)) return true;
            if (clearance(arm, body.scale, other.body) > 0.03) return false;
          } else if (arm[4].distanceTo(other.arms[1 - side][4]) > 0.135 * body.scale) return false;
          const gap = before => surface(skin(id, before), side, skin(j, before), 0, false, id === j)?.gap ?? 0;
          const current = gap(false);
          return current < -0.0005 && current < gap(true) - 0.003;
        }
        const close = p => {
          if (p.id === id) return false;
          const b = path(p.id, t),
            m = base.mark;
          return (m.x - b.x) ** 2 + (m.z - b.z) ** 2 < 1.2 ** 2 && risk(p.id);
        };
        if (!risk(id) && !people.some(close)) continue;
        if (!cut.has(arc)) cut.set(arc, []);
        cut.get(arc).push(t);
      }
    }
  }
  // Attenuate only after testing all the dancers, so that the result is
  // independent of which neighbour was visited first.
  for (const [arc, times] of cut) {
    for (let j = 0; j < arc.offsets.length / 5; j++) {
      const t = (floor(arc.start * hz) + j) / hz;
      const dt = min(...times.map(u => abs(t - u)));
      const gain = ease((dt - 0.054) / 0.157);
      for (let d = 0; d < 5; d++) arc.offsets[5 * j + d] = Math.round(gain * arc.offsets[5 * j + d]);
    }
  }
}

export function fitGestureRoom(people, cues, paths, dress) {
  if (!cues.reference?.clips.length) return [];
  const base = { ...cues, gestureRoom: undefined, idleRoom: undefined, idleReach: undefined };
  const path = pathReader(paths, people.length),
    acts = choreograph(people, base, paths);
  const busy = protect(people, base, path);
  const accents = ensemble(people, base, paths);
  const radius = shirtRadii(people, dress);
  const rows = people.map(p => {
    const phrases = [];
    for (const e of accents(p, t => acts[p.id](t).mark)) {
      const last = phrases.at(-1);
      if (last && last[1] >= e.start - 0.2) last[1] = max(last[1], e.end + 0.2);
      else phrases.push([e.start - 0.2, e.end + 0.2]);
    }
    return busy[p.id].map(list => subtract(phrases, list).map(([start, end]) => ({ start, end })));
  });
  solve(people, acts, path, rows, radius);
  const plan = rows.map(row => row.map(arm => arm.map(finish).filter(arc => arc.offsets.some(x => x))));
  review(people, acts, path, plan, dress);
  return plan;
}

function reserveIdle(people, cues, paths, path, actors) {
  const busy = protect(people, cues, path);
  const accents = ensemble(people, cues, paths);
  for (const p of people) {
    const arms = busy[p.id];
    const extra = (cues.solos?.[p.id] ?? []).map(e => [e.start - 0.2, e.end + 0.2]);
    for (const e of accents?.(p, t => actors[p.id](t).mark) ?? []) extra.push([e.start - 0.2, e.end + 0.2]);
    for (const arc of cues.gestureRoom?.[p.id]?.flat() ?? []) extra.push([arc.start, arc.end]);
    for (const row of arms) {
      row.push(...extra);
      row.sort((a, b) => a[0] - b[0]);
    }
  }
  return busy;
}

function freeKnot(row, t) {
  const pad = 2 / idleHz + 0.005;
  for (const [start, end] of row) {
    if (start >= t + pad) return true;
    if (end > t - pad) return false;
  }
  return true;
}

// Fold isolated single-tick blips back into the original pose. Keep
// short internal pauses as zero knots so adjacent splines never overlap.
function packIdle(data, width) {
  const arcs = [];
  for (let i = 0; i < data.length; i += width) {
    if (data[i] <= 0 || !(data[i - width] > 0 || data[i + width] > 0)) continue;
    const k = i / width,
      last = arcs.at(-1);
    if (!last || k - last[0] - (last.length - 1) / width > 3) arcs.push([k]);
    const arc = arcs.at(-1);
    while (arc[0] + (arc.length - 1) / width < k) {
      for (let j = 0; j < width; j++) arc.push(0);
    }
    for (let j = 0; j < width; j++) arc.push(data[i + j]);
  }
  return arcs;
}

// Ordinary crowd movement between the assigned phrases. Fit once against
// both the unadjusted neighbours and their simultaneous candidate poses.
// A blocked elbow vetoes nearby controls before the cubic blend is packed.
export function fitIdleRoom(people, cues, paths, dress) {
  return fitIdle(people, { ...cues, idleRoom: undefined, idleReach: undefined }, paths, dress, false);
}

// Re-evaluate a small forward reach after the first pass has settled.
// Both passes share the same protected windows and neighbour sampling.
export function fitIdleReach(people, cues, paths, dress) {
  return fitIdle(people, { ...cues, idleReach: undefined }, paths, dress, true);
}

function fitIdle(people, base, paths, dress, reach) {
  const width = reach ? 5 : 3;
  const rest = reach ? choreograph(people, { ...base, idleRoom: undefined }, paths) : null;
  const path = pathReader(paths, people.length);
  const actors = choreograph(people, base, paths);
  const busy = reserveIdle(people, base, paths, path, actors);
  const radius = shirtRadii(people, dress);
  const at = sampler();
  const count = 1 + floor(((base.drive.length - 1) * idleHz) / hz);
  const tracks = people.map(() => [new Int16Array(width * count), new Int16Array(width * count)]);
  const previous = [];
  for (let k = 0; k < count; k++) {
    const t = k / idleHz;
    const frames = people.map(({ id, scale }) => {
      const frame = actors[id](t),
        { pose, mark } = frame;
      const raw = at(frame, scale);
      const arms = [],
        shapes = [];
      let neutral;
      if (!frame.solo && !pose.support && !pose.push && !pose.shoulders && !pose.palms) {
        for (let i = 0; i < 2; i++) {
          if (!freeKnot(busy[id][i], t)) continue;
          const shape = shirt(raw.arms[i], raw, radius[id]);
          if (reach) {
            neutral ??= at(rest[id](t), scale);
            const v = leadArm(frame, raw, neutral, i, shape, people[id]);
            if (v) arms[i] = v;
            shapes[i] = shape;
            continue;
          }
          const arm = pose.arms[i],
            p = people[id];
          // The dominant side and a flexed elbow can lead a little more.
          const accent = (i ? -1 : 1) * p.handed;
          const cap = 10 + 0.85 * (1 + accent) + 1.3 * ease((arm[2] - 15) / 45 + 0.15 * p.mood);
          const v = offers(arm, shape, cap)?.[0];
          if (v) arms[i] = v;
        }
      }
      const next = arms.length ? at(move(frame, arms), scale) : raw;
      if (reach) {
        for (let i = 0; i < 2; i++) {
          if (arms[i] && !improvesArm(raw, next, i, shapes[i], radius[id], arms[i])) arms[i] = null;
        }
      }
      const busyNearby = busy[id].some(row => !freeKnot(row, t));
      const prior = previous[id];
      previous[id] = raw;
      // Approximate the inter-knot sweep in world space. Even a listener
      // without a timed accent can whip a hand or hip through the aisle.
      const travel = prior
        ? max(
            raw.head.distanceTo(prior.head),
            raw.body[0][0].distanceTo(prior.body[0][0]),
            ...raw.arms.map((a, i) => max(a[1].distanceTo(prior.arms[i][1]), a[4].distanceTo(prior.arms[i][4]))),
          )
        : 0;
      return { id, mark, raw, next, arms, busyNearby, travel };
    });
    for (const { id, mark, raw, next, arms, travel } of frames) {
      for (let i = 0; i < 2; i++) {
        const v = arms[i];
        const risk = (arm, q, margin) =>
          face(arm, raw.scale, q) || clearance(arm, raw.scale, q.body, false, margin) < margin;
        const close = (q, margin) => risk(raw.arms[i], q, margin) || (v && risk(next.arms[i], q, margin));
        // A moving deltoid can meet the other sleeve even when the elbow
        // is already separating. Check their arm against this shoulder too.
        const upper = [raw.body[4 * i + 2]],
          ahead = [next.body[4 * i + 2]];
        const touches = q =>
          q.arms.some(
            a =>
              clearance(a, q.scale, upper, false, 0.008) < 0.008 ||
              (v && clearance(a, q.scale, ahead, false, 0.008) < 0.008),
          );
        let blocked = false,
          pad = 2;
        for (const p of frames) {
          const distance2 = (mark.x - p.mark.x) ** 2 + (mark.z - p.mark.z) ** 2;
          if (id === p.id || distance2 > 1.35 ** 2) continue;
          if (reach && distance2 < 0.89 ** 2 && (touches(p.raw) || (p.next !== p.raw && touches(p.next)))) {
            blocked = true;
            pad = 2;
            break;
          }
          // Give fast approaches and neighbours with a timed gesture extra room.
          const speed = max(travel, p.travel);
          const margin = reach
            ? max(p.busyNearby ? 0.027 : 0.016, min(0.17, 0.47 * speed - 0.036))
            : max(p.busyNearby ? 0.13 : 0.016, min(0.17, 0.64 * speed - 0.032));
          if (!close(p.raw, margin) && (p.next === p.raw || !close(p.next, margin))) continue;
          blocked = true;
          // The reach can begin one tick sooner if both arms were clear.
          // Keep two ticks free beside a face or an existing near contact.
          if (!reach || risk(raw.arms[i], p.raw, 0.002)) {
            pad = 2;
            break;
          }
          pad = 1;
        }
        const data = tracks[id][i];
        if (blocked) {
          for (let j = max(0, k - pad); j <= min(count - 1, k + pad); j++) data[j * width] = -1;
        } else if (v && data[k * width] >= 0) {
          for (let j = 0; j < width; j++) data[k * width + j] = Math.round(v[j + (reach ? 0 : 1)] * 10);
        }
      }
    }
  }
  return tracks.map(row => row.map(data => packIdle(data, width)));
}
