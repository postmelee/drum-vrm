import { moves, type Pose } from '../../../scripts/audience/floor-rig.mjs';
import { ease, mix, sat } from '../model.ts';
import { hz, sample, type Response, type Footfalls } from './drive.ts';
import { pitShape, pathReader } from './flow.ts';
import { type Listener, tau } from './people.ts';
import { rounds, soloAt, soloTarget, type Solo } from './turns.ts';

const { PI, sin, cos, abs } = Math;
const deg = 180 / PI;
type Mark = { x: number; z: number; yaw: number };

// The pivot foot, trunk twist and path through a full turn must all be
// reflected together. Avoid negative instance scale in the renderer.
function reflect(p: Pose) {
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
  }
}
function phrase(rest: Pose, solo: Solo, t: number) {
  const u = (solo.beats * (t - solo.start)) / (solo.end - solo.start);
  const pose = moves[solo.move](u);
  if (solo.mirror) reflect(pose);
  const inside = t - solo.start,
    outside = solo.end - t;
  const k = ease(Math.min(inside / 0.34, outside / 0.35));
  if (k === 1) return pose;
  const angle = solo.move === 'NY_Mosh' && inside > outside ? (solo.mirror ? -360 : 360) : 0;
  rest.hip[3] += angle;
  rest.yaw += angle;
  rest.head[1] += angle;
  const blend = (a: number[], b: number[], w = k) => a.map((v, i) => mix(v, b[i], w));
  const hip = blend(rest.hip, pose.hip);
  hip[1] -= 0.042 * sin(PI * k);
  return {
    hip,
    lean: mix(rest.lean, pose.lean, k),
    roll: mix(rest.roll, pose.roll, k),
    yaw: mix(rest.yaw, pose.yaw, k),
    head: blend(rest.head, pose.head),
    arms: rest.arms.map((a, i) => blend(a, pose.arms[i])),
    feet: rest.feet.map((f, i) => {
      const w = ease((k - (i ? 0.31 : 0)) / 0.69);
      f[4] += angle;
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

export function stride(p: Listener, t: number, s: number) {
  const cycle = t / p.period + p.shift + (s > 0 ? 0.5 : 0);
  const index = Math.floor(cycle);
  const f = cycle - index;
  const u = sat((f - 0.53) / 0.47);
  return { index, f, k: ease(u), lift: sin(PI * u) ** 2 };
}

// Stance samples are evaluated at fixed absolute times. On a lateral
// retreat the outside boot leads and the inside boot catches up without
// passing it. Reserve room for the alternate foot at both ends of stance.
function foot(
  p: Listener,
  locate: (t: number) => Mark,
  m: Mark,
  t: number,
  s: number,
  flight: number,
  sites?: Footfalls,
) {
  const { index, f, k, lift: swing } = stride(p, t, s);
  const time = t + (0.26 - f) * p.period;
  const half = p.period * 0.5;
  const a = locate(time),
    b = locate(time + p.period);
  const middle = locate(time + half);
  function anchor(o: Mark, left: Mark, right: Mark) {
    const c = cos(o.yaw),
      v = sin(o.yaw);
    const step = (q: Mark) => (s * ((q.x - o.x) * c - (q.z - o.z) * v)) / p.scale;
    const lateral = Math.max(0, step(left), step(right));
    const side = s * Math.min(p.core ? 0.372 : 0.325, Math.max(p.width, 0.094 + 0.56 * lateral));
    const ahead = p.roll * 0.06 * s;
    return { x: o.x + p.scale * (side * c + ahead * v), z: o.z + p.scale * (-side * v + ahead * c) };
  }
  const first = anchor(a, locate(time - half), middle);
  const next = anchor(b, middle, locate(time + 3 * half));
  const walk = ease(Math.hypot(next.x - first.x, next.z - first.z) / 0.345);
  let clearance = 0;
  if (sites) {
    const changes = sites[p.id * 2 + (s > 0 ? 0 : 1)];
    const old = changes[index],
      future = changes[index + 1];
    if (old) {
      first.x += old[0];
      first.z += old[1];
      clearance = old[2];
    }
    if (future) {
      next.x += future[0];
      next.z += future[1];
    }
    if (old || future)
      clearance = Math.max(
        clearance,
        0.28 * (1 - walk) * Math.hypot((future?.[0] ?? 0) - (old?.[0] ?? 0), (future?.[1] ?? 0) - (old?.[1] ?? 0)),
      );
  }
  const x = (mix(first.x, next.x, k) - m.x) / p.scale,
    z = (mix(first.z, next.z, k) - m.z) / p.scale;
  const lift = swing * walk;
  const pitch = walk * (15 * ease((f - 0.39) / 0.15) * (1 - ease((f - 0.55) / 0.31)) - 6 * lift);
  return [
    x * cos(m.yaw) - z * sin(m.yaw) + lift * s * 0.039,
    0.118 * lift + (flight + swing * clearance) / p.scale,
    x * sin(m.yaw) + z * cos(m.yaw) + lift * s * 0.064,
    pitch + flight * 56,
    (mix(a.yaw, b.yaw, k) - m.yaw) * deg + s * 9,
    s * (3 + (p.core ? 11 : 6) * walk),
  ];
}

// In a dense row a fist travels up past the ribs, with the elbow
// folded. Straight punches are reserved for the apron and open side.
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
  const air = Math.max((lead ? 0.81 : 0.48) * leap, gate) * (1 - 0.7 * walk);
  const ready = Math.max(brace, walk * 0.73, p.role === 'guard' ? 0.54 * power : 0);
  const reach =
    1 +
    6 * sin(t * 2 + hand) +
    ready * 27 +
    walk * s * (p.core ? 47 : 25) * cos((t / p.period) * tau + p.shift * tau - 0.65);
  const outward = Math.max(rail * (0.64 + 0.26 * p.mood), 0.55 * brace);
  const up =
    161 + 11 * p.roll - (1 - accent) * pump * (23 + 37 * outward) + push * 7 - (p.role === 'chop' ? outward * 39 : 0);
  const cock = Math.pow(4 * air * (1 - air), 0.86);
  const out = 9 + 2.3 * wave + ready * 6 + air * (3 + 6 * p.roll) + outward * 4;
  const curl = 22 + 10 * cos(t * 1.33 + hand) + ready * 76 + power * 13;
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

function dance(p: Listener, q: Response, locate: (t: number) => Mark, m: Mark, t: number): Pose {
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
  const walk = ease(Math.hypot(vx, vz) / 0.98);
  const step = cos((t / p.period + p.shift - 0.22) * tau);
  const brace = rim * (p.role === 'guard' ? 1 : 0.68 + 0.28 * turn);
  const { flight, dip, throwUp } = jump(p, q, time, b);
  const lift = flight * (1 - walk);
  const pulse = b / (p.role === 'bang' || p.shift < 0.24 ? 2 : 1) + 0.073 * sin(0.93 * t + p.phase) + p.roll * 0.118;
  const down = (0.5 + 0.5 * cos(tau * (pulse - 0.06))) ** 1.52;
  const headDown = 0.5 + 0.5 * cos(tau * (pulse - 0.158));
  const drive = power * (0.31 + 0.69 * down);
  const rush = p.core ? walk : 0.0;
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
  const lean = 3 + 5 * p.mood + drop * 43 + dip * 21 + 9 * walk + 16 * rush + 4 * accent - 6 * brace;
  const sway = sin(t * 2.81 + p.phase);
  const roll = (4.4 + power * 5) * sway + walk * step * (p.core ? 10 : 5);
  const yaw = 5 * p.roll + 8 * turn + drive * 10 * sway + walk * (p.core ? 21 : 9) * step;
  const h =
    0.929 +
    walk * (p.core ? 0.041 : 0.014) * sin(2 * (t / p.period + p.shift) * tau) -
    0.062 * drive -
    0.099 * drop -
    0.1 * dip -
    0.058 * walk +
    0.014 * sin(t * 3 + p.phase);
  return {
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
        12 * Math.tanh(m.x * 0.68) * ease((5.6 - m.z) / 0.96),
      roll * 0.64 + 4 * turn,
    ],
    arms: [1, -1].map(s => gesture(p, s, b, t, power, accent, brace, walk, throwUp)),
    feet: [1, -1].map(s => foot(p, locate, m, t, s, lift, q.sites)),
  };
}

// A bent elbow by the ribs is a safer route past a neighbouring face.
// The interval is measured offline from the unrestrained motion.
function tuck(angles: number[], t: number, list: [number, number][]) {
  let k = 0;
  for (const [start, end] of list) {
    if (start > t + 0.49) break;
    k = Math.max(k, ease((t - start + 0.49) / 0.35) * ease((end + 0.58 - t) / 0.41));
  }
  if (k === 0) return;
  const target = [8, 8, 98, 34, 2, -8];
  const fold = ease((angles[0] - 32) / 63) * 4 * k * (1 - k);
  for (let j = 0; j < angles.length; j++) angles[j] = mix(angles[j], target[j], k);
  angles[0] -= 24 * fold;
  angles[2] = mix(angles[2], 134, fold);
  angles[3] = mix(angles[3], 19, fold);
  angles[5] -= 9 * fold;
}

export function choreograph(people: Listener[], q: Response, paths: Int16Array) {
  const path = pathReader(paths, people.length);
  return people.map(p => {
    const solos = rounds(q, p);
    function standing(t: number) {
      const { x, z } = path(p.id, t);
      if (p.core) return { x, z, yaw: soloTarget(p, solos, t).yaw };
      const open = sample(q.open, t - p.delay);
      const rail = ease((p.z - 5.2) / 1.09);
      const radius = Math.hypot(p.x, (p.z - 7.9) * 1.33);
      const watch = ease((4.9 - radius) / 2.65) * rail * open;
      const face = Math.atan2(0.43 * x, z - 1.32);
      const yaw = PI + p.yaw * (0.58 + 0.42 * rail) + face * (0.27 + 0.73 * rail) + 0.97 * watch * Math.tanh(x * 1.2);
      return { x, z, yaw };
    }
    // Turn into rapid sideways travel. The long window keeps the gaze
    // independent of individual foot plants and pressure solver corrections.
    function locate(t: number) {
      const m = standing(t);
      const a = path(p.id, t - 0.25),
        b = path(p.id, t + 0.25);
      const x = (b.x - a.x) * 2,
        z = (b.z - a.z) * 2;
      const side = x * cos(m.yaw) - z * sin(m.yaw);
      const speed = Math.hypot(x, z);
      m.yaw += ease((speed - 0.43) / 1.21) * Math.tanh(side * 0.9) * 0.99;
      return m;
    }
    return (t: number) => {
      const mark = locate(t);
      const rest = dance(p, q, locate, mark, t);
      if (q.guards) {
        for (let hand = 0; hand < 2; hand++) tuck(rest.arms[hand], t, q.guards[2 * p.id + hand]);
      }
      const solo = soloAt(solos, t);
      const pose = solo ? phrase(rest, solo, t) : rest;
      return { mark, pose, solo };
    };
  });
}
