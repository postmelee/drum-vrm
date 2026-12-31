import type { Pose } from '../../../scripts/audience/floor-rig.mjs';
import { ease, mix, sat } from '../model.ts';
import type { Response } from './drive.ts';
import { bodyMass, type Listener } from './people.ts';
import type { Contact } from './turns.ts';

type Mark = { x: number; z: number; yaw: number };
type Landing = { x: number; z: number; load: number; after: number };
type Blow = Contact & {
  side: number;
  front: number;
  lead: number;
  start: number;
  force: number;
  change: number;
  twist: number;
  delay: number;
  catchTime: number;
};

const { cos, sin, abs, sqrt, tanh } = Math;
const clip = (x: number, limit: number) => limit * tanh(x / limit);
export const soleKey = (index: number, side: number) => index * 2 + (side < 0 ? 1 : 0);

// A hit changes velocity by J/m. In a linear inverted pendulum model
// the extrapolated centre of mass then moves by that change divided by
// sqrt(g / leg length). Account for travel already in the body path.
// A shoe only inherits a correction if there is time to swing it there.
function catchStep(p: Listener, m: Mark, b: Blow, locate: (t: number) => Mark, landings: Map<number, Landing>) {
  const omega = sqrt(9.81 / (0.9 * p.scale));
  const target = b.change / omega;
  const delay = 0.057 + 0.06 * p.shift + 0.035 * (1 - b.front);
  let catchTime = Infinity;
  for (const side of [1, -1]) {
    const shift = p.shift + (side > 0 ? 0.5 : 0);
    const earliest = b.time + delay + 0.24 * p.period;
    const index = Math.ceil(earliest / p.period + shift);
    const time = (index - shift) * p.period;
    const pos = locate(time + 0.26 * p.period);
    const c = cos(pos.yaw),
      s = sin(pos.yaw);
    const across = c * b.nx - s * b.nz;
    const along = s * b.nx + c * b.nz;
    const progress = (pos.x - m.x) * b.nx + (pos.z - m.z) * b.nz;
    const arriving = sat(-(b.vx * b.nx + b.vz * b.nz) / Math.max(0.01, b.speed));
    const residual = target - Math.min(0.62 * target, Math.max(0, progress));
    const extension = clip(residual * (1 - 0.34 * arriving), 0.218 * p.scale);
    // The trailing leg follows rather than crossing the planted shin.
    const outside = ease(0.5 + side * across);
    const lateral = extension * across * (0.105 + 0.895 * outside);
    const forward = extension * along * (time - earliest > p.period * 0.5 ? 0.44 : 0.93);
    const key = soleKey(index, side);
    const hit = landings.get(key) ?? { x: 0, z: 0, load: 0, after: b.time + delay };
    hit.after = Math.max(hit.after, b.time + delay);
    hit.x += lateral * c + forward * s;
    hit.z += -lateral * s + forward * c;
    hit.load = Math.max(hit.load, b.force * (0.46 + 0.54 * outside));
    landings.set(key, hit);
    if (outside > 0.4) catchTime = Math.min(catchTime, time);
  }
  b.catchTime = Number.isFinite(catchTime) ? catchTime : b.time + 0.46;
}

// One correction per contacted pair. The disc solver may also have
// logged a faster hit inside the interval. Use the distributed pressure
// instead of reacting to the same load twice. Feet inherit the measured
// direction and delayed onset, never an instruction to move a whole row.
function responseContacts(p: Listener, q: Response, locate: (t: number) => Mark) {
  const regular = q.impacts?.[p.id] ?? [];
  if (!q.catches?.length && !q.yields?.length) return regular;
  const signals: (Contact & { transmitted: true })[] = [];
  const mass = bodyMass(p);
  const add = (other: number, time: number, nx: number, nz: number, j: number) => {
    const a = locate(time - 0.11),
      b = locate(time - 0.01);
    const vx = (b.x - a.x) * 10,
      vz = (b.z - a.z) * 10;
    const speed = j / mass;
    // A sustained load gives the stance time to absorb some momentum.
    // Only the postural residual excites the impulsive trunk response.
    signals.push({
      transmitted: true,
      other,
      time,
      nx,
      nz,
      mass,
      impulse: j / (1 + 0.32 * speed),
      speed,
      vx,
      vz,
      ox: vx + nx * speed,
      oz: vz + nz * speed,
    });
  };
  for (const e of [...(q.catches ?? []), ...(q.yields ?? [])]) {
    if (e.guard === p.id) add(e.visitor, e.start, e.nx, e.nz, e.impulse);
    if (e.visitor === p.id) add(e.guard, e.start, -e.nx, -e.nz, e.impulse);
    for (const r of e.relays) if (r.to === p.id) add(r.from, r.time, r.nx, r.nz, r.impulse);
  }
  if (!signals.length) return regular;
  return regular
    .filter(hit => !signals.some(s => s.other === hit.other && abs(s.time - hit.time) < 0.43))
    .concat(signals)
    .sort((a, b) => a.time - b.time);
}

export function recoveryPlan(p: Listener, cues: Response, locate: (t: number) => Mark) {
  const landings = new Map<number, Landing>();
  const events: Blow[] = [];
  for (const hit of responseContacts(p, cues, locate)) {
    if (!(hit.impulse > 0 && hit.mass > 0)) continue;
    const mark = locate(hit.time);
    const c = cos(mark.yaw),
      s = sin(mark.yaw);
    const sideward = s * hit.nz - c * hit.nx;
    const side = abs(sideward) < 0.13 ? p.handed : Math.sign(sideward);
    const forward = -hit.nx * s - hit.nz * c;
    const front = ease((forward + 0.62) / 1.17);
    const closing = sat(-(hit.vx * hit.nx + hit.vz * hit.nz) / Math.max(0.01, hit.speed));
    const change = hit.impulse / hit.mass;
    const force = change / sqrt(change * change + 0.51 ** 2);
    const lead = 'transmitted' in hit ? 0 : 0.054 + front * (0.151 + 0.104 * p.mood) + 0.047 * closing;
    const sweep = (hit.vx - hit.ox) * hit.nz - (hit.vz - hit.oz) * hit.nx;
    const twist = side * (0.55 + 0.43 * forward) + 0.26 * tanh(sweep);
    const b = {
      ...hit,
      side,
      front,
      lead,
      // A hit outside the field of view moves the shoulder immediately,
      // but the guard only starts to rise after the person feels it.
      start: lead === 0 ? hit.time : hit.time - lead + 0.107 * (1 - ease((forward + 0.91) / 0.77)),
      force,
      change,
      twist,
      delay: 0.042 + 0.033 * p.shift,
      catchTime: Infinity,
    };
    catchStep(p, mark, b, locate, landings);
    events.push(b);
  }
  for (const v of landings.values()) {
    const d = Math.hypot(v.x, v.z);
    if (d > 0.231 * p.scale) {
      const k = (0.231 * p.scale) / d;
      v.x *= k;
      v.z *= k;
    }
  }
  return { landings, events };
}

export type Recovery = ReturnType<typeof recoveryPlan>;

// Analytic response to an impulse at the shoulder. Different damping
// and delays at the hip, chest and neck make the head lag the torso.
// The exponential tail is tapered to zero after the corrective step.
function response(dt: number, decay: number, frequency: number) {
  return dt > 0 ? (Math.exp(-decay * dt) * sin(frequency * dt)) / frequency : 0;
}

export function recover(pose: Pose, events: Blow[], mark: Mark, time: number, scale: number) {
  if (!events.length) return;
  let lo = 0,
    hi = events.length;
  while (lo < hi) {
    const m = (lo + hi) >>> 1;
    if (events[m].time < time - 1.22) lo = m + 1;
    else hi = m;
  }
  if (lo === events.length || events[lo].time > time + 0.37) return;
  const c = cos(mark.yaw),
    s = sin(mark.yaw);
  const angle = mark.yaw + (pose.hip[3] * Math.PI) / 180;
  const ax = cos(angle),
    az = sin(angle);
  let hipX = 0,
    hipZ = 0,
    pitch = 0,
    roll = 0,
    twist = 0;
  let headPitch = 0,
    headRoll = 0,
    turn = 0;
  let brace = 0,
    sink = 0,
    catchLoad = 0;
  const cover = [0, 0],
    counter = [0, 0];
  for (let i = lo; i < events.length; i++) {
    const b = events[i],
      dt = time - b.time;
    if (dt < -0.37) break;
    if (time < b.start && dt < 0) continue;
    const x = b.nx * ax - b.nz * az;
    const z = b.nx * az + b.nz * ax;
    const weight = b.force * ease((time - b.start) / Math.max(0.187, b.lead));
    const pre = weight * (1 - ease((dt + 0.02) / 0.135)) * (0.27 + 0.73 * b.front);
    const repel = (b.change / scale) * (1 - ease((dt - 0.73) / 0.49));
    const pelvis = repel * response(dt - b.delay * 0.48, 5.6, 8.8);
    const chest = repel * response(dt, 5.65, 11.2);
    const head = repel * response(dt - b.delay, 5.5, 10.9);
    const load =
      b.force * ease((time - b.catchTime + 0.092) / 0.136) * (1 - ease((time - b.catchTime - 0.047) / 0.276));
    const guard = weight * (1 - ease((dt - 0.105) / 0.402));
    const free = b.side > 0 ? 1 : 0;
    const reflex = b.force * ease((dt - b.delay) / 0.172) * (1 - ease((dt - 0.29) / 0.371));
    cover[1 - free] = Math.max(cover[1 - free], guard);
    cover[free] = Math.max(cover[free], guard * (0.79 - 0.31 * abs(x)));
    counter[free] = Math.max(counter[free], reflex);
    brace = Math.max(brace, guard);
    sink = Math.max(sink, 0.7 * pre + 0.52 * guard, reflex);
    catchLoad = Math.max(catchLoad, load);
    const shift = 1.13 * pelvis - 0.018 * pre;
    const bend = 262 * chest - 6.4 * pre - 6 * load;
    const neck = 278 * head - 5 * pre - 4.7 * load;
    hipX += (b.nx * c - b.nz * s) * shift;
    hipZ += (b.nx * s + b.nz * c) * shift;
    pitch += z * bend;
    roll -= x * bend;
    twist += b.twist * (338 * chest - 22 * pre - 8 * load);
    headPitch += z * neck;
    headRoll -= x * neck;
    turn += b.twist * (136 * head - 11 * pre) - 17 * x * guard;
  }
  const bank = clip(roll, 21),
    tilt = clip(pitch, 22),
    swivel = clip(twist, 26);
  pose.hip[0] += clip(hipX, 0.081);
  pose.hip[1] -= 0.083 * sink + 0.068 * catchLoad;
  pose.hip[2] += clip(hipZ, 0.084);
  // Preserve the unwrapped turn. Only damp the twist relative to the pelvis.
  const twistAngle = pose.yaw - pose.hip[3];
  pose.hip[3] += 0.28 * swivel;
  pose.hip[4] += 0.24 * tilt + 6 * sink;
  pose.hip[5] += 0.14 * bank;
  pose.lean = mix(pose.lean, 14, brace * 0.84) + tilt + 5 * catchLoad;
  pose.roll = pose.roll * (1 - brace * 0.64) + bank;
  pose.yaw += swivel - 0.4 * brace * twistAngle;
  pose.head[0] = mix(pose.head[0], 11, brace * 0.74) + clip(headPitch, 28) + 9 * catchLoad;
  pose.head[1] += clip(turn, 26);
  pose.head[2] += clip(headRoll, 23);
  for (let i = 0; i < 2; i++) {
    const arm = pose.arms[i],
      shield = cover[i],
      free = counter[i] * (1 - 0.64 * shield);
    const close = [27, 13, 91 + 17 * shield, 34, -9, -8];
    const catchArm = [29, 62, 38, 8, 7, 6];
    for (let j = 0; j < arm.length; j++) arm[j] = mix(mix(arm[j], close[j], shield), catchArm[j], free);
    // Pass the fist above the elbow as the guard folds to the ribs.
    arm[2] += (132 - arm[2]) * ease((arm[0] - 40) / 51) * shield * (1 - free);
  }
}
