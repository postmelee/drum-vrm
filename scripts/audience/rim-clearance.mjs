import { Matrix4, Vector3 } from 'three';
import { applyPose, makeRig } from './rig.mjs';
import { choreograph } from '../../src/band/crowd/choreography.ts';
import { pathReader } from '../../src/band/crowd/flow.ts';
import { coverArm } from '../../src/band/crowd/neighbours.ts';

// Test uncommitted forearms against nearby shirts, sleeves and any arm
// which is supporting the chain. No collision decision depends on a camera,
// the playhead or a skin's triangulation. Contact itself still uses the skin.
const alternatives = [
  [10, 7, 120, 43, 0, -4],
  [-3, 9, 124, 22, -6, 0],
  [17, 9, 107, 43, 8, -4],
  [6, 5, 54, 23, 2, 4],
  [-16, 11, 88, 19, 4, -8],
  [22, 7, 128, 23, 2, 3],
  [-12, 7, 33, 16, -7, 4],
  [10, 10, 92, 53, 0, 0],
  [26, 5, 110, 36, 3, -21],
  [72, 11, 112, 10, 2, -13],
  [54, 14, 104, 9, 3, -18],
  [45, 3, 86, 48, 0, -19],
  [20, 4, 68, 41, 0, -12],
  [28, 3, 92, 21, 0, -24],
  [106, 10, 71, 17, 4, -2],
  [154, 8, 14, 6, 0, 7],
  [-24, 13, 49, 8, 4, 13],
  [4, 5, 24, 11, 0, -10],
  [32, 7, 128, 26, -6, -16],
  [5, 7, 92, 22, 3, 16],
];

// Resolve a crowded sleeve with the elbow low and beside the ribs,
// across the front, or raised above the approaching shoulder.
const compact = [...alternatives];
for (const reach of [-36, -22, -7, 11, 27, 43, 61, 82, 115, 139]) {
  for (const [out, fold, swivel, sweep] of [
    [2, 67, 23, 0],
    [4, 117, 34, -12],
    [2, 99, 12, -3],
    [8, 63, 11, -20],
    [7, 104, 23, 12],
    [9, 33, 19, 9],
    [9, 130, 35, -8],
    [5, 42, 24, -13],
    [7, 119, 42, 21],
    [8, 62, 7, 25],
  ]) {
    if (reach > 65 && fold + reach > 200) continue;
    compact.push([reach, out, fold, swivel, 0, sweep]);
  }
}
for (const reach of [-29, -16, 0, 18, 39, 57, 84, 118]) {
  for (const [out, fold, swivel, sweep] of [
    [-2, 99, 14, -18],
    [-2, 122, 15, 8],
    [2, 28, 10, 18],
    [6, 40, 17, -30],
    [3, 78, 12, 32],
    [3, 110, 25, -28],
    [4, 93, 38, -5],
  ])
    if (reach + fold < 204) compact.push([reach, out, fold, swivel, 0, sweep]);
}
const hz = 24;
const sides = ['Left', 'Right'];
function layout(people, cues, paths) {
  const acts = choreograph(people, cues, paths);
  const locate = pathReader(paths, people.length);
  const rig = makeRig(),
    m = new Matrix4(),
    size = new Vector3();
  const at = name => new Vector3().setFromMatrixPosition(rig.bones[name].matrixWorld).applyMatrix4(m);
  function arm(side) {
    const n = sides[side];
    const a = at(n + 'LowerArm'),
      b = at(n + 'Hand');
    return [a, a.clone().lerp(b, 0.5), b, at(n + 'Grip')];
  }
  function sample(id, t) {
    const { pose, mark, solo } = acts[id](t),
      scale = people[id].scale;
    m.makeRotationY(mark.yaw).scale(size.setScalar(scale)).setPosition(mark.x, 0, mark.z);
    applyPose(rig, pose);
    const solid = [
      [at('Head'), 0.162],
      [at('UpperChest'), 0.159],
      [at('Chest'), 0.156],
      [at('Spine'), 0.152],
      [at('Hips'), 0.143],
    ];
    const arms = [arm(0), arm(1)],
      tops = [];
    for (const [i, n] of sides.entries()) {
      const a = at(n + 'UpperArm');
      tops.push(a);
      solid.push([a, 0.095], [a.clone().lerp(arms[i][0], 0.54), 0.083]);
      if (pose.palms?.[i]?.weight) for (const p of arms[i]) solid.push([p, 0.06]);
    }
    return { mark, pose, solo, arms, scale, tops, solid: solid.map(([p, r]) => [p, r * scale]) };
  }
  function score(limb, scale, obstacles) {
    let worst = 0;
    for (let i = 0; i < limb.length; i++)
      for (const body of obstacles)
        for (const [p, r] of body.solid) {
          const d = limb[i].distanceToSquared(p);
          const reach = r + scale * (i === 0 ? 0.058 : 0.053);
          if (d < reach * reach) worst = Math.max(worst, reach - Math.sqrt(d));
        }
    return worst;
  }
  function risks(record) {
    for (const h of cues.catches ?? []) {
      const engaged = new Set([h.guard, h.visitor, ...h.relays.filter(e => e.support?.pads).map(e => e.to)]);
      const end = Math.max(h.end, ...h.relays.map(r => r.support?.end ?? 0));
      const focus = [...engaged];
      for (let f = Math.floor((h.start - 0.16) * hz); f <= Math.ceil((end + 0.15) * hz); f++) {
        const t = f / hz,
          marks = focus.map(id => locate(id, t)),
          near = new Map();
        for (const { id } of people) {
          const { x, z } = locate(id, t);
          if (marks.some(a => (a.x - x) ** 2 + (a.z - z) ** 2 < 1.28 ** 2)) near.set(id, sample(id, t));
        }
        for (const [id, a] of near) {
          if (a.solo || a.pose.support) continue;
          const others = [];
          for (const [j, b] of near) if (j !== id && (engaged.has(id) || engaged.has(j))) others.push(b);
          for (const side of [0, 1]) {
            if (a.pose.palms?.[side] || a.pose.push?.side === side) continue;
            const v = score(a.arms[side], a.scale, others);
            if (v > 0.009) record(2 * id + side, t, v);
          }
        }
      }
    }
  }
  // Rate the entire transition into and out of each possible arm fold.
  // Include bystanders on the far side, even if they did not trigger it.
  function choose(id, side, start, end, refine = false) {
    const costs = (refine ? compact : [null, ...alternatives]).map(angles => ({
      angles,
      sum: 0,
      peak: 0,
      travel: 0,
    }));
    for (let f = Math.ceil((start - 0.305) * hz); f <= (end + 0.35) * hz; f++) {
      const t = f / hz,
        a = sample(id, t),
        obs = [];
      if (a.solo || a.pose.palms?.[side] || a.pose.push?.side === side || a.pose.support) continue;
      for (const { id: j } of people) {
        if (j === id) continue;
        const p = locate(j, t);
        if ((a.mark.x - p.x) ** 2 + (a.mark.z - p.z) ** 2 < 1.28 ** 2) obs.push(sample(j, t));
      }
      m.makeRotationY(a.mark.yaw).scale(size.setScalar(a.scale)).setPosition(a.mark.x, 0, a.mark.z);
      const free = [],
        self = [];
      if (refine) {
        self.push({ solid: a.solid.slice(0, 5) });
        for (const b of obs)
          for (const other of b.arms) {
            const solid = [];
            for (let i = 0; i < other.length; i++) {
              const r = (i === 0 ? 0.067 : 0.055) * b.scale;
              solid.push([other[i], r]);
              if (i) solid.push([other[i].clone().lerp(other[i - 1], 0.5), r]);
            }
            free.push({ solid });
          }
      }
      const prev = a.pose.arms[side];
      for (const c of costs) {
        let limb = a.arms[side];
        if (c.angles) {
          a.pose.arms[side] = prev.slice();
          coverArm(a.pose, side, t, { start, end, angles: c.angles });
          applyPose(rig, a.pose);
          limb = arm(side);
          c.travel += limb[2].distanceToSquared(a.arms[side][2]);
        }
        const focus = t >= start - 0.1 && t <= end + 0.1;
        const v = score(limb, a.scale, obs);
        let risk = v * (t >= start - 0.04 && t <= end + 0.04 ? 1.85 : 1);
        if (refine) {
          const top = at(sides[side] + 'UpperArm');
          const sleeve = [
            top.clone().lerp(limb[0], 0.74),
            top.clone().lerp(limb[0], 0.56),
            top.clone().lerp(limb[0], 0.32),
          ];
          const squeeze = Math.max(
            v,
            0.83 * score(sleeve, a.scale * 1.4, obs),
            0.88 * score(sleeve, a.scale * 1.4, free),
            0.73 * score(limb, a.scale, free),
          );
          risk = Math.max(squeeze * (focus ? 1.92 : 1), 1.35 * score(limb, a.scale, self));
        }
        c.sum += risk * risk;
        c.peak = Math.max(c.peak, risk);
      }
    }
    const cost = c => c.sum + 6 * c.peak ** 2 + 0.000085 * c.travel;
    return costs.sort((a, b) => cost(a) - cost(b))[0].angles;
  }
  function wristDot(id, t, side) {
    applyPose(rig, acts[id](t).pose);
    return new Vector3(1, 0, 0).applyQuaternion(rig.bones[sides[side] + 'Hand'].quaternion).x;
  }
  return { risks, choose, sample, score, locate, wristDot };
}

// Diagnostic samples of possible interference, not garment penetration.
export function coverRisk(people, cues, paths) {
  let samples = 0,
    peak = 0,
    energy = 0;
  layout(people, cues, paths).risks((_hand, _time, depth) => {
    samples++;
    peak = Math.max(peak, depth);
    energy += depth * depth;
  });
  return { samples, peak, energy };
}

export function planCover(people, cues, paths) {
  const jobs = Array.from({ length: 2 * people.length }, () => []);
  const cover = jobs.map(() => []);
  const { risks, choose } = layout(people, { ...cues, cover }, paths);
  // A tucked elbow can expose or crowd another free hand. Inspect the
  // revised shoulders once and revisit just the affected trajectories.
  for (let pass = 0; pass < 2; pass++) {
    const changed = new Set();
    risks((hand, t) => {
      jobs[hand].push(t);
      changed.add(hand);
    });
    for (const k of changed) {
      cover[k] = [];
      const times = jobs[k];
      const ranges = [],
        results = [];
      for (const t of times.sort((a, b) => a - b)) {
        const last = ranges.at(-1);
        if (last && t - last.end < 0.66) last.end = t;
        else ranges.push({ start: t, end: t });
      }
      for (const { start, end } of ranges) {
        const angles = choose(k >> 1, k % 2, start, end, pass > 0);
        if (angles) results.push({ start, end, angles });
      }

      cover[k] = results;
    }
  }
  return cover;
}

// Keep a constant elbow swivel through the loaded hold. Before and
// after it, choose a comfortable guard and a route past adjacent sleeves.
export function planRoutes(people, cues, paths) {
  const { sample, score, locate, wristDot } = layout(people, cues, paths);
  // Lift and swivel are degrees, the optional inward offset is metres.
  const turns = [null];
  for (const lift of [0, 16, 32, 50, -15])
    for (const bend of [-35, -23, -12, 0, 15, 28]) {
      if (lift || bend) turns.push([lift, bend]);
    }
  for (const inset of [0.062, 0.117])
    for (const lift of [0, 22, 41]) for (const bend of [-22, -10, 5]) turns.push([lift, bend, inset]);
  const swivel = [null, -9, 9, -18, 18, -28, 28];
  function settle(h, side, pad, key) {
    const { guard, visitor, start, end } = h;
    const hold = key === 'swivel';
    const t0 = hold ? start - 0.093 : key === 'before' ? start - 0.33 : end;
    const t1 = hold ? end + 0.093 : key === 'before' ? start : end + 0.33;
    const times = [];
    let worst = 0;
    const clearance = (a, obs) => {
      const arm = a.arms[side];
      const sleeve = [a.tops[side].clone().lerp(arm[0], 0.7), a.tops[side].clone().lerp(arm[0], 0.47)];
      return Math.max(score(arm, a.scale, obs), score(sleeve, a.scale * 1.36, obs));
    };
    for (let k = Math.ceil(t0 * hz); k <= t1 * hz; k++) {
      const t = k / hz,
        p = sample(guard, t);
      const obs = [];
      for (const { id } of people) {
        if (id === guard || id === visitor) continue;
        const q = locate(id, t);
        if ((p.mark.x - q.x) ** 2 + (p.mark.z - q.z) ** 2 > 1.17 ** 2) continue;
        obs.push(sample(id, t));
      }
      const self = [{ solid: p.solid.slice(0, 5) }];
      const v = clearance(p, obs);
      worst = Math.max(worst, v);
      times.push({ t, p, obs, self });
    }
    if (worst < 0.009) return;
    let best = Infinity,
      solution;
    outer: for (const turn of hold ? swivel : turns) {
      pad[key] = turn;
      let peak = 0,
        sum = 0;
      for (const { t, p, obs, self } of times) {
        const a = turn ? sample(guard, t) : p;
        const arm = a.arms[side];
        const r = clearance(a, obs);
        let v = Math.max(r, 1.15 * Math.max(0, score(arm, a.scale, self) - 0.007));
        if (turn?.[2])
          v = Math.max(v, score(arm, a.scale, [{ solid: a.arms[1 - side].map(v => [v, 0.052 * a.scale]) }]));
        sum += v * v;
        peak = Math.max(v, peak);
      }
      const fee = hold
        ? (turn ?? 0) ** 2 * 0.000002
        : (turn?.[0] ?? 0) ** 2 * 1.5e-7 + (turn?.[1] ?? 0) ** 2 * 1.1e-7 + (turn?.[2] ?? 0) ** 2 * 0.012;
      const cost = sum + 6 * peak ** 2 + fee;
      if (cost >= best) continue;
      // A different pole must keep the entire wrist curve within the
      // bend limit, including the exact compression frame.
      if (hold && turn) {
        const n = Math.ceil(120 * (end - start));
        for (let k = -1; k <= n; k++)
          if (wristDot(guard, k === -1 ? h.time : start + ((end - start) * k) / n, side) < 0.12) continue outer;
      }
      best = cost;
      solution = turn;
    }
    if (solution) pad[key] = solution;
    else delete pad[key];
  }
  const hands = (cues.catches ?? []).flatMap(e => [e, ...e.relays.map(r => r.support)]).filter(h => h?.pads);
  for (const h of hands)
    for (const pad of h.pads)
      if (pad) {
        delete pad.before;
        delete pad.after;
        delete pad.swivel;
      }
  for (const h of hands) {
    for (const [side, p] of h.pads.entries()) {
      if (!p) continue;
      settle(h, side, p, 'swivel');
      settle(h, side, p, 'before');
      settle(h, side, p, 'after');
    }
  }
}
