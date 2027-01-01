import { moves, type Pose } from '../../../scripts/audience/floor-rig.mjs';
import { ease, mix, sat } from '../model.ts';
import { hz, sample, type Response, type Footfalls } from './drive.ts';
import { pitShape, pathReader } from './flow.ts';
import { type Listener, tau } from './people.ts';
import { rounds, soloAt, approachYaw, type Solo } from './turns.ts';
import { pairAt, prepare, facePair, brace, withPalms, type Hold } from './rim-motion.ts';
import { turnAside, drawIn } from './withdrawal.ts';
import { coverArm, respondToNeighbours } from './neighbours.ts';
import { recover, recoveryPlan, soleKey, type Recovery } from './recovery.ts';
import { gestureRoom, idleRoom } from './gesture-room.ts';
import { ensemble } from './ensemble.ts';
import { referencePose, passingGesture } from './reference.ts';

const { PI, sin, cos, abs } = Math;
const deg = 180 / PI;
type Mark = { x: number; z: number; yaw: number };

// The pivot foot, trunk twist and path through a full turn must all be
// reflected together. Avoid negative instance scale in the renderer.
function reflect(p: Pose) {
  if (p.support) {
    p.support.side = 1 - p.support.side;
    p.support.x *= -1;
  }
  p.hip[0] *= -1;
  p.hip[3] *= -1;
  p.hip[5] *= -1;
  p.yaw *= -1;
  p.roll *= -1;
  p.head[1] *= -1;
  p.head[2] *= -1;
  p.arms.reverse();
  for (const f of p.feet.reverse()) {
    f[0] *= -1;
    f[4] *= -1;
    f[5] *= -1;
    if (f.length > 6) f[6] *= -1;
  }
}
function phrase(rest: Pose, solo: Solo, t: number, q: Response, dancer: Listener) {
  const u = (solo.beats * (t - solo.start)) / (solo.end - solo.start);
  const pose = referencePose(q, solo, u, dancer) ?? moves[solo.move](u);
  if (solo.mirror) reflect(pose);
  const inside = t - solo.start,
    outside = solo.end - t;
  const k = ease(Math.min(inside / 0.34, outside / 0.35));
  if (k === 1) return pose;
  // Align the final unwrapped revolution to the rest pose before the
  // step back. This applies equally to a tracked turn and an authored one.
  let angle = 0;
  if (inside > outside) {
    const end = referencePose(q, solo, solo.beats) ?? moves[solo.move](solo.beats);
    angle = 360 * Math.round(end.hip[3] / 360) * (solo.mirror ? -1 : 1);
  }
  rest.hip[3] += angle;
  rest.yaw += angle;
  rest.head[1] += angle;
  const blend = (a: number[], b: number[], w = k) => a.map((v, i) => mix(v, b[i], w));
  const hip = blend(rest.hip, pose.hip);
  hip[1] -= 0.042 * sin(PI * k);
  return {
    hip,
    support: pose.support && { ...pose.support, weight: k * pose.support.weight },
    lean: mix(rest.lean, pose.lean, k),
    roll: mix(rest.roll, pose.roll, k),
    yaw: mix(rest.yaw, pose.yaw, k),
    head: blend(rest.head, pose.head),
    arms: rest.arms.map((a, i) => blend(a, pose.arms[i])),
    feet: rest.feet.map((f, i) => {
      const w = ease((k - (i ? 0.31 : 0)) / 0.69);
      f[4] += angle;
      if (pose.feet[i].length > 6) f[6] ??= 0;
      const foot = blend(f, pose.feet[i], w);
      foot[1] += 0.069 * sin(PI * w);
      return foot;
    }),
  };
}

// A short attack and longer decay. A person reacts to a delayed local
// window of hits, never to the delta since the last rendered frame.
function impulse(q: Response, t: number) {
  let value = 0;
  for (let k = Math.min(q.impact.length - 1, Math.floor((t + 0.092) * hz)); k >= 0 && k > (t - 0.46) * hz; k--) {
    const dt = t - k / hz;
    const f = dt < 0 ? ease(1 + dt / 0.092) : 1 - ease(dt / 0.46);
    value = Math.max(value, q.impact[k] * f);
  }
  return value;
}

// Recover the local beat crossing on the measured recording clock.
// A change of tempo mid-air must not change gravity or the landing time.
function jump(p: Listener, q: Response, t: number, beat: number) {
  const cycle = p.role === 'spring' ? 2 : 4;
  const b = Math.round((beat - (p.id % cycle)) / cycle) * cycle + (p.id % cycle);
  let lo = 0,
    hi = q.beat.length - 1;
  while (hi - lo > 1) {
    const n = (hi + lo) >>> 1;
    if (q.beat[n] < b) lo = n;
    else hi = n;
  }
  const center = (lo + (b - q.beat[lo]) / Math.max(0.001, q.beat[hi] - q.beat[lo])) / hz;
  const dt = t - center;
  const threshold = p.role === 'spring' ? 0.46 : p.role === 'bounce' ? 0.555 : 0.785;
  const level = sample(q.drive, center);
  const strength =
    ease((level - threshold) / 0.16) * ease((0.18 + 0.53 * cos(b * 1.17 + p.phase) + 0.41 * p.mood) / 0.49);
  const half = (0.117 + 0.072 * p.shift) * Math.sqrt(strength);
  const flight = 4.905 * Math.max(0, half * half - dt * dt);
  const ramp = ease((cycle * 0.5 - abs(beat - b)) / 0.27);
  const dip = strength * (1 - ease(abs(abs(dt) - half - 0.097) / 0.145));
  const throwUp = strength * (1 - ease(abs(dt + 0.067) / 0.41));
  return { flight: flight * ramp, dip: dip * ramp, throwUp: throwUp * ramp };
}

export function stride(p: Listener, t: number, s: number, run = 0) {
  const cycle = t / p.period + p.shift + (s > 0 ? 0.5 : 0);
  const index = Math.floor(cycle);
  const f = cycle - index;
  // A fast run briefly has both shoes off the floor. The cycle counter
  // stays fixed so a contact has a stable key across seek and step edits.
  const stance = 0.53 - 0.204 * run;
  const u = sat((f - stance) / (1 - stance));
  return { index, f, k: ease(u), lift: sin(PI * u) ** 2, stance };
}

type Anchor = {
  x: number;
  z: number;
  yaw: number;
  load: number;
  adjustX: number;
  adjustZ: number;
  gait: number;
  swing: number;
};

// Every anchor is computed from its integer stance, never the current
// playhead. Limit the memo to a short window for long recordings.
function plants(p: Listener, locate: (t: number) => Mark, recovery: Recovery) {
  const cache = new Map<number, Anchor>();
  return (index: number, s: number) => {
    const key = soleKey(index, s);
    const cached = cache.get(key);
    if (cached) return cached;
    // Commit to a takeoff time at foot strike. Recomputing it from
    // instantaneous speed can pull a swinging shoe back onto the floor
    // when someone is stopped abruptly by a shoulder.
    const at = (index - p.shift - (s > 0 ? 0.5 : 0)) * p.period;
    const touch = locate(at),
      middle = locate(at + 0.237 * p.period),
      late = locate(at + 0.47 * p.period);
    const travel =
      Math.hypot(middle.x - touch.x, middle.z - touch.z) + Math.hypot(late.x - middle.x, late.z - middle.z);
    const gait = ease((travel / p.scale - 0.225) / 0.365);
    const time = at + (0.26 - 0.098 * gait) * p.period;
    const o = locate(time),
      c = cos(o.yaw),
      v = sin(o.yaw);
    const step = (q: Mark) => (s * ((q.x - o.x) * c - (q.z - o.z) * v)) / p.scale;
    const lateral = Math.max(0, step(locate(time - p.period * 0.5)), step(locate(time + p.period * 0.5)));
    const side = s * mix(Math.min(0.264, Math.max(p.width, 0.087 + 0.49 * lateral)), 0.11, gait * 0.87);
    const ahead = p.roll * 0.06 * s;
    const fix = recovery.landings.get(key);
    const x0 = o.x + p.scale * (side * c + ahead * v);
    const z0 = o.z + p.scale * (-side * v + ahead * c);
    let x = x0 + (fix?.x ?? 0),
      z = z0 + (fix?.z ?? 0);
    // At both ends of stance reserve enough vertical reach to absorb the
    // landing with a flexed knee. Clamp the anchor once, never the ankle
    // under a moving hip, so even an abrupt turn preserves planted feet.
    const release = locate(at + (0.48 - 0.147 * gait) * p.period);
    const radius = (0.41 - 0.05 * gait) * p.scale;
    for (const m of [release, touch]) {
      const dx = x - m.x - p.scale * 0.102 * s * cos(m.yaw);
      const dz = z - m.z + p.scale * 0.102 * s * sin(m.yaw);
      const r = Math.sqrt(dx * dx + dz * dz);
      if (r > radius) {
        x -= dx * (1 - radius / r);
        z -= dz * (1 - radius / r);
      }
    }
    const anchor = {
      gait,
      x,
      z,
      yaw: o.yaw,
      load: fix?.load ?? 0,
      adjustX: fix ? x - x0 : 0,
      adjustZ: fix ? z - z0 : 0,
      swing: fix ? at - fix.after : p.period,
    };
    if (cache.size > 128) cache.clear();
    cache.set(key, anchor);
    return anchor;
  };
}

function foot(
  p: Listener,
  anchor: ReturnType<typeof plants>,
  m: Mark,
  t: number,
  s: number,
  flight: number,
  sites?: Footfalls,
) {
  const { index } = stride(p, t, s);
  const a = anchor(index, s),
    b = anchor(index + 1, s);
  const { f, k, lift: swing, stance } = stride(p, t, s, a.gait);
  const run = mix(a.gait, b.gait, k);
  const walk = ease(Math.hypot(b.x - a.x, b.z - a.z) / 0.345);
  const changes = sites?.[p.id * 2 + (s > 0 ? 0 : 1)];
  const old = changes?.[index],
    future = changes?.[index + 1];
  const dx = old?.[0] ?? 0,
    dz = old?.[1] ?? 0,
    ex = future?.[0] ?? 0,
    ez = future?.[1] ?? 0;
  const clearance = Math.max(old?.[2] ?? 0, 0.28 * (1 - walk) * Math.hypot(ex - dx, ez - dz));
  // A foot that was already off the floor can still redirect its landing.
  // Only the correction waits for the post-impact reaction delay.
  const u = sat(1 - ((1 - f) * p.period) / b.swing);
  const late = Math.min(0, ease(u) - k);
  const x = (mix(a.x + dx, b.x + ex, k) + late * b.adjustX - m.x) / p.scale;
  const z = (mix(a.z + dz, b.z + ez, k) + late * b.adjustZ - m.z) / p.scale;
  let lift = swing * Math.max(walk, 0.63 * b.load);
  if (late < 0) {
    const travel = Math.hypot(b.x - b.adjustX - a.x, b.z - b.adjustZ - a.z);
    const base = ease(travel / 0.345);
    lift = swing * base + sin(PI * u) ** 2 * Math.max(0, Math.max(walk, 0.63 * b.load) - base);
  }
  const push = ease((f - stance + 0.14) / 0.15) * (1 - ease((f - stance - 0.02) / 0.31));
  const pitch = walk * ((15 + 13 * run) * push - 6 * lift);
  const forward = (1 - run) * s * 0.064 + run * (k - 0.55) * 0.19;
  return {
    gait: a.gait,
    target: [
      x * cos(m.yaw) - z * sin(m.yaw) + lift * s * 0.039,
      (0.118 + 0.071 * run) * lift + (flight + swing * clearance) / p.scale,
      x * sin(m.yaw) + z * cos(m.yaw) + lift * forward,
      pitch + flight * 56,
      (mix(a.yaw, b.yaw, k) - m.yaw) * deg + s * 9,
      s * (3 + (6 + 5 * run) * walk),
    ],
  };
}

// In a dense row a fist travels up past the ribs, with the elbow
// folded. Straight punches are reserved for the apron and open side.
// Share the crest of two overlapping arm gestures. A hard maximum
// reverses the elbow's velocity in one frame. Outside a narrow overlap
// or with one gesture fully engaged, preserve the original curve.
export function armEnvelope(a: number, b: number) {
  const mean = (a + b) * 0.5;
  const width = mean * (1 - mean);
  const d = Math.abs(a - b);
  const high = Math.max(a, b);
  if (d >= width) return high;
  return high + (width - d) ** 2 / (4 * width);
}
function gesture(
  p: Listener,
  s: number,
  beat: number,
  t: number,
  power: number,
  push: number,
  brace: number,
  walk: number,
  leap: number,
  rush: number,
) {
  const lead = s === p.handed;
  const hand = p.phase + 0.88 * s;
  const wave = sin(t * (0.68 + 0.29 * p.mood) + hand) + 0.48 * sin(t * 1.58 + hand * 2.9);
  const eager = p.role === 'shout' || p.role === 'spring' || p.role === 'chop';
  const rail = ease((5.61 - p.z) / 0.83);
  const intent = power * (lead ? 1 : 0.58) + 0.215 * wave + 0.213 * rail - (lead ? 0.52 : 0.67);
  const gate = ease((intent + (eager ? 0.153 : p.role === 'watch' ? -0.52 : -0.248)) / 0.43);
  const forward = sin(((beat - 0.16) * tau) / (p.shift > 0.64 ? 2 : 1) + 0.23 * hand);
  const accent = 0.5 + 0.5 * forward;
  const pump = p.role === 'chop' ? 0.76 : 0.4;
  const air = armEnvelope((lead ? 0.81 : 0.48) * leap, gate) * (1 - 0.7 * walk);
  const ready = Math.max(brace, walk * 0.73, p.role === 'guard' ? 0.54 * power : 0);
  const reach =
    1 +
    6 * sin(t * 2 + hand) +
    ready * 27 +
    s * (25 * walk + 26 * rush) * cos((t / p.period) * tau + p.shift * tau - 0.65);
  const outward = Math.max(rail * (0.64 + 0.26 * p.mood), 0.55 * brace);
  const up =
    161 +
    11 * p.roll -
    (1 - accent) * pump * (23 + 37 * outward) +
    push * 7 -
    (p.role === 'chop' ? outward * 39 : 0);
  const cock = Math.pow(4 * air * (1 - air), 0.86);
  const out = 9 + 2.3 * wave + ready * 6 + air * (3 + 6 * p.roll) + outward * 4 + rush * (12 + 8 * p.roll);
  // A moving spectator sometimes leaves the free arm extended. Preserve
  // an asymmetric bend and re-fold it before a close contact.
  const reachOut = ready * (lead ? 0.65 : 1) * (0.5 + 0.5 * sin(hand + t * (1.57 + 0.57 * p.mood)));
  const curl = 21 + 12 * cos(t * 1.33 + hand) + ready * (53 + 12 * p.roll) + power * 11 - 29 * reachOut;
  const flick = 18 + (1 - accent) * pump * 86;
  const tight = cock * (1 - 0.41 * outward);
  const elevation = mix(reach, up, air) - tight * 28;
  const fold = mix(mix(curl, flick, air), 125, tight);
  return [
    elevation,
    out,
    fold,
    6 + ready * 21 + 19 * tight - 6 * air + 3 * wave,
    -3 + 8 * sin(t * 3.1 + hand),
    2 * wave + ready * 4 - 8 * tight,
  ];
}

function dance(
  p: Listener,
  q: Response,
  locate: (t: number) => Mark,
  anchor: ReturnType<typeof plants>,
  m: Mark,
  t: number,
  grounded: number,
): { pose: Pose; run: number; gaits: number[] } {
  const time = t - p.delay;
  const b = sample(q.beat, time);
  const power = sample(q.drive, time) * (0.4 + 0.8 * p.mood);
  const accent = impulse(q, time);
  const open = sample(q.open, time);
  const shape = pitShape(time);
  const r = Math.hypot((m.x - shape.cx) / shape.rx, (m.z - shape.cz) / shape.rz);
  const rim = ease((1.44 - r) / 0.49) * ease((m.z - 5.09) / 0.94) * open;
  const turn = sin(t * 1.56 + p.phase);
  const a = locate(t - 0.135),
    d = locate(t + 0.135);
  const vx = (d.x - a.x) / 0.27,
    vz = (d.z - a.z) / 0.27;
  const speed = Math.hypot(vx, vz);
  const walk = ease(speed / 0.98);
  const run = ease((speed - 1.21) / 1.08);
  const forward = Math.tanh((vx * sin(m.yaw) + vz * cos(m.yaw)) * 1.16);
  const across = Math.tanh((vx * cos(m.yaw) - vz * sin(m.yaw)) * 1.07);
  let visit = 0;
  for (const v of q.visits?.[p.id] ?? []) {
    if (v.start > t + 0.34) break;
    if (v.end >= t - 0.51)
      visit = Math.max(visit, ease((t - v.start + 0.34) / 0.65) * ease((v.end + 0.51 - t) / 0.79));
  }
  const step = cos((t / p.period + p.shift - 0.22) * tau);
  const brace = rim * (p.role === 'guard' ? 1 : 0.68 + 0.28 * turn);
  const { flight, dip, throwUp } = jump(p, q, time, b);
  const lift = flight * (1 - walk) * (1 - grounded);
  const pulse =
    b / (p.role === 'bang' || p.shift < 0.24 ? 2 : 1) + 0.073 * sin(0.93 * t + p.phase) + p.roll * 0.118;
  const down = (0.5 + 0.5 * cos(tau * (pulse - 0.06))) ** 1.52;
  const headDown = 0.5 + 0.5 * cos(tau * (pulse - 0.158));
  const drive = power * (0.31 + 0.69 * down);
  const rush = walk * Math.max(visit, run * 0.75);
  const slam =
    p.role === 'bang'
      ? 1.15
      : p.role === 'bounce'
        ? 0.69
        : p.role === 'guard'
          ? 0.53
          : p.role === 'watch'
            ? 0.12
            : 0.22;
  const rocking = power * slam * (0.72 + 0.28 * ease(0.46 + 0.76 * sin(t * 1.44 + p.phase)));
  const drop = down * rocking;
  const lean =
    3 + 5 * p.mood + drop * 43 + dip * 21 + 7 * walk + rush * (6 + 15 * forward) + 4 * accent - 6 * brace;
  const sway = sin(t * 2.81 + p.phase);
  const roll = (4.4 + power * 5) * sway + 5 * (walk + rush) * step - 9 * rush * across;
  const yaw = 5 * p.roll + 8 * turn + drive * 10 * sway + (9 * walk + 12 * rush) * step + 10 * rush * across;
  const h =
    0.942 +
    0.006 * p.roll +
    (0.014 * walk + 0.026 * run) * cos(2 * (t / p.period + p.shift) * tau + 0.26) -
    0.037 * drive -
    0.07 * drop -
    0.1 * dip -
    0.043 * walk +
    0.011 * sin(t * 3 + p.phase);
  const feet = [1, -1].map(s => foot(p, anchor, m, t, s, lift, q.sites));
  const pose = {
    hip: [
      0.016 * sway + 0.025 * walk * step + 0.025 * power * turn,
      h + lift / p.scale,
      -0.017 - 0.161 * drop - 0.078 * dip,
      -0.42 * yaw,
      lean * 0.55,
      -0.35 * roll,
    ],
    yaw,
    lean,
    roll,
    head: [
      -10 + power * (headDown * 31 - 4) + rocking * (headDown * 49 - 9) + dip * 20 + walk * 7,
      yaw * 0.48 +
        sin(t * 0.97 + p.phase) * 9 +
        14 * brace * p.handed +
        18 * rush * across +
        12 * Math.tanh(m.x * 0.68) * ease((5.6 - m.z) / 0.96),
      roll * 0.64 + 4 * turn,
    ],
    arms: [1, -1].map(s => gesture(p, s, b, t, power, accent, brace, walk, throwUp, rush)),
    feet: feet.map(f => f.target),
  };
  return { pose, run, gaits: feet.map(f => f.gait) };
}

// A bent elbow by the ribs is a safer route past a neighbouring face.
// The interval is measured offline from the unrestrained motion.
function tuck(angles: number[], t: number, list: [number, number][], receiving: number) {
  let k = 0;
  for (const [start, end] of list) {
    if (start > t + 0.49) break;
    k = armEnvelope(k, ease((t - start + 0.49) / 0.35) * ease((end + 0.58 - t) / 0.41));
  }
  if (k === 0) return;
  // While backing into a catch the opposite row can close in from
  // the front. Bring the wrist across the sternum to clear a bowed head.
  const target = [8, 8, 98, 34, 2, -8].map((v, i) => mix(v, [4, 3, 124, 52, 2, -4][i], receiving));
  const fold = ease((angles[0] - 32) / 63) * 4 * k * (1 - k);
  for (let j = 0; j < angles.length; j++) angles[j] = mix(angles[j], target[j], k);
  angles[0] -= 24 * fold;
  angles[2] = mix(angles[2], 134, fold);
  angles[3] = mix(angles[3], 19, fold);
  angles[5] -= 9 * fold;
}

export function choreograph(people: Listener[], q: Response, paths: Int16Array) {
  const path = pathReader(paths, people.length);
  // An unplanned response resolves visits, solos and catches together on
  // its first call to rounds. Reserve all three before assigning accents.
  if (!q.solos && people.length) rounds(q, people[0]);
  const pairs: Hold[][] = people.map(() => []);
  for (const e of q.catches ?? []) {
    pairs[e.guard].push(e);
    pairs[e.visitor].push(e);
    for (const r of e.relays) if (r.support) pairs[r.to].push(r.support);
  }
  for (const row of pairs) row.sort((a, b) => a.start - b.start);
  const accents = ensemble(people, q, paths);
  const base = people.map(p => {
    const row = pairs[p.id];
    const solos = rounds(q, p);
    function standing(t: number) {
      const { x, z } = path(p.id, t);
      const open = sample(q.open, t - p.delay);
      const rail = ease((p.z - 5.2) / 1.09);
      const radius = Math.hypot(p.x, (p.z - 7.9) * 1.33);
      const watch = ease((4.9 - radius) / 2.65) * rail * open;
      const face = Math.atan2(0.43 * x, z - 1.32);
      const yaw =
        PI + p.yaw * (0.58 + 0.42 * rail) + face * (0.27 + 0.73 * rail) + 0.97 * watch * Math.tanh(x * 1.2);
      return { x, z, yaw };
    }
    // Turn into rapid sideways travel. The long window keeps the gaze
    // independent of individual foot plants and pressure solver corrections.
    function locate(t: number) {
      const m = standing(t);
      const a = path(p.id, t - 0.31),
        b = path(p.id, t + 0.31);
      const x = (b.x - a.x) / 0.62,
        z = (b.z - a.z) / 0.62;
      const side = x * cos(m.yaw) - z * sin(m.yaw);
      const speed = Math.hypot(x, z);
      const forward = x * sin(m.yaw) + z * cos(m.yaw);
      const turn = Math.atan2(side, Math.max(1.12, forward));
      m.yaw = approachYaw(m.yaw + ease((speed - 0.34) / 1.22) * turn, p, q, t);
      const hold = pairAt(row, t);
      if (hold) m.yaw = facePair(hold, path, t, m.yaw);
      return m;
    }
    const passing = passingGesture(p, q, solos, accents?.(p, locate));
    const recovery = recoveryPlan(p, q, locate);
    const anchor = plants(p, locate, recovery);
    return (t: number, defer = false) => {
      const mark = locate(t);
      const hold = pairAt(row, t);
      const { pose: rest, run, gaits } = dance(p, q, locate, anchor, mark, t, hold ? prepare(hold, t) : 0);
      const solo = soloAt(solos, t);
      if (!solo) passing?.(rest, t);
      const pose = solo ? phrase(rest, solo, t, q, p) : rest;
      // Don't fade a shoulder response or a face guard out under a
      // reference clip. Foot contacts are established before the blend.
      recover(pose, recovery.events, mark, t, p.scale);
      if (hold && !solo) brace(pose, p, people, hold, t);
      if (q.guards) {
        const caught = hold && hold.visitor === p.id ? prepare(hold, t) : 0;
        for (let hand = 0; hand < 2; hand++) tuck(pose.arms[hand], t, q.guards[2 * p.id + hand], caught);
      }
      respondToNeighbours(pose, p, mark, t, q);
      if (!solo && !defer) turnAside(pose, t, q.withdrawals?.[p.id]);
      return { mark, pose, solo, run, gaits };
    };
  });
  const actors = withPalms(people, pairs, base, !!q.withdrawals);
  const cover = q.cover;
  if (!cover && !q.withdrawals && !q.gestureRoom && !q.idleRoom && !q.idleReach) return actors;
  // Resolve the spare elbow after the reach has prepared the arm. An
  // engaged palm fades this correction out before it takes the load.
  return actors.map((act, id) => (time: number, defer = false) => {
    // The offline planner can try multiple elbow paths on this fixed
    // base. Its contact partner is still sampled with their final pose.
    const frame = act(time, defer);
    let relative = false;
    for (let side = 0; side < 2; side++)
      for (const h of cover?.[2 * id + side] ?? []) {
        if (h.start > time + 0.304) break;
        if (h.end <= time - 0.35) continue;
        if (h.angles) coverArm(frame.pose, side, time, h);
        else relative = true;
      }
    if (!frame.solo && !defer) {
      drawIn(frame.pose, time, q.withdrawals?.[id]);
      // A relative correction is fitted to the complete gesture, including
      // an overlapping anticipation. Don't overwrite it with a guard.
      if (relative)
        for (let side = 0; side < 2; side++)
          for (const h of cover?.[2 * id + side] ?? []) {
            if (h.start > time + 0.304) break;
            if (!h.angles && h.end > time - 0.35) coverArm(frame.pose, side, time, h);
          }
      gestureRoom(frame.pose, time, q.gestureRoom?.[id]);
      idleRoom(frame.pose, time, q.idleRoom?.[id], q.idleReach?.[id]);
    }
    return frame;
  });
}
