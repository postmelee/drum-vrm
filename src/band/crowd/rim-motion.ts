import { Quaternion, Vector3 } from 'three';
import { applyPose, makeRig, type Pose } from '../../../scripts/audience/floor-rig.mjs';
import { mix, ease, sat } from '../model.ts';
import type { Listener } from './people.ts';
import type { Catch, Support } from './rim-pressure.ts';

type Point = { x: number; z: number };
type Mark = Point & { yaw: number };
type Path = (id: number, t: number) => Point;
type Frame = { pose: Pose; mark: Mark };
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const up = new Vector3(0, 1, 0);

export type Hold = Catch | Support;
export function pairAt(row: Hold[], t: number) {
  for (const e of row) {
    if (e.start > t + 0.65) break;
    if (e.end > t - 0.57) return e;
  }
}
export function prepare(e: Hold, t: number) {
  return ease((t - e.start + 0.405) / 0.34) * ease((e.end + 0.43 - t) / 0.374);
}

// A side-on visitor presents their back. Both partners look down the
// moving line of pressure. Continue the same unwrapped yaw through zero
// and let the feet plant against that heading before contact.
export function facePair(e: Hold, path: Path, t: number, yaw: number) {
  const at = clamp(t, e.start - 0.036, e.end + 0.046);
  const a = path(e.visitor, at),
    b = path(e.guard, at);
  const x = b.x - a.x,
    z = b.z - a.z;
  const delta = Math.atan2(x * e.nz - z * e.nx, x * e.nx + z * e.nz);
  const target = Math.PI + Math.atan2(e.nx, e.nz) + delta;
  return mix(yaw, target, ease((t - e.start + 0.65) / 0.6) * ease((e.end + 0.57 - t) / 0.52));
}

function blend(a: number[], b: number[], k: number) {
  for (let j = 0; j < b.length; j++) a[j] = mix(a[j], b[j], k);
}

// Stand one shoulder behind the person in front. A rear contact is
// reactive, with staggered hip, sternum and gaze peaks. Do not turn
// everyone into a second line of synchronized two-handed catches.
function absorb(pose: Pose, p: Listener, e: Support, t: number) {
  const dt = t - e.time;
  const [sink, reach] = e.stance ?? [0, 0];
  const strain = e.impulse / (e.impulse + 40);
  const pulse = (delay: number) =>
    ease((dt - delay) / (0.082 + 0.037 * p.shift)) * (1 - ease((dt - delay - 0.12) / 0.325));
  const k = prepare(e, t);
  const recoil = pulse(0) * strain,
    lag = pulse(0.049) * strain;
  const s = e.side === 0 ? 1 : -1,
    turn = s * (3 + 6 * p.roll);
  const bend = 9 + 7 * p.mood - recoil * (11 + 6 * p.shift) + 82 * reach;
  blend(
    pose.hip,
    [
      0.013 * s * recoil,
      0.909 - sink - 0.014 * p.mood - 0.097 * pulse(0.026) * strain,
      -0.026 - 0.034 * recoil + 0.59 * reach,
      -turn * (1 + recoil),
      bend * 0.42 + recoil * 6,
      -2 * s,
    ],
    k,
  );
  pose.lean = mix(pose.lean, bend, k);
  pose.roll = mix(pose.roll, 2 * p.roll + s * 8 * recoil, k);
  pose.yaw = mix(pose.yaw, turn + 7 * s * recoil, k);
  blend(pose.head, [5 + 9 * p.roll - 19 * lag + 8 * recoil, s * (6 + 12 * lag), s * 7 * lag], k);
  blend(pose.arms[e.side], [-8, 10, 121, 31, -7, 0], k);
  blend(
    pose.arms[1 - e.side],
    [17 + 23 * lag, 14 + 19 * recoil, 51 + 36 * p.mood + 16 * lag, 26, -2, 2],
    0.89 * k,
  );
}

// Travel and recovery footfalls come from the contact solver. The
// receiver loads both knees and draws the elbows towards the ribs,
// then drives through the chest. The visitor's head trails the trunk.
export function brace(pose: Pose, p: Listener, people: Listener[], e: Hold, t: number) {
  const k = prepare(e, t);
  if (k <= 0 || pose.support) return;
  if ('side' in e) return absorb(pose, p, e, t);
  const catchSide = p.id === e.guard;
  const other = people[catchSide ? e.visitor : e.guard];
  const power = 0.71 + 0.29 * sat((e.speed - 1.05) / 1.56);
  const load = (at: number) => ease((at - e.start + 0.017) / (e.time - e.start + 0.017));
  const returnAt = (at: number) => ease((at - e.time) / (e.end - e.time));
  const push = returnAt(t);
  const give = load(t) * (1 - push);
  const neck = load(t - 0.052) - returnAt(t - 0.063);
  // Resolve which shoulder arrived first. A glancing entry has more
  // trunk roll, while an almost square one drives both knees deeper.
  const oblique = clamp((e.cross ?? 0) / 1.28, -1, 1);
  const s = Math.abs(oblique) > 0.38 ? Math.sign(oblique) : p.handed;
  const pitch = clamp((other.scale - p.scale) * 7.2, -1, 1);
  const off = clamp((other.scale / p.scale - 1) * 1.32, -0.124, 0.047);
  const twist =
    s * (1.6 + 0.9 * p.roll + give * (3 + 3 * p.shift) - 1.6 * push) + oblique * give * (catchSide ? 2.1 : 4.7);
  const dip = power * (load(t + 0.019 + 0.014 * p.shift) - returnAt(t - 0.017 - 0.029 * p.mood));
  const [sink, reach] = e.stance ?? [0, 0];
  const h = catchSide
    ? 0.888 - sink + 0.74 * off - (0.065 + 0.049 * p.shift) * dip + 0.028 * push
    : 0.909 + Math.min(0, 0.62 * off) - (0.039 + 0.058 * p.shift) * dip + 0.011 * push;
  const lean = catchSide
    ? 12 + 106 * reach + give * (0.8 - 8.6 * p.shift) + 6.5 * push
    : -2 - (7 + 8.8 * p.mood) * give + 8.8 * push;
  const bank = oblique * give * (catchSide ? -3.2 : 7.3) + s * (p.roll + (catchSide ? 1.7 : 4.3) * give);
  const back = catchSide
    ? -0.036 + 0.47 * reach - 0.022 * give + 0.02 * push
    : -0.016 - (0.024 + 0.021 * power) * give + 0.02 * push;
  const slip = 0.008 * s * (1 - 2 * push) + 0.024 * oblique * give;
  blend(pose.hip, [slip, h, back, -twist * (0.97 + 0.6 * p.mood), lean * 0.42 + dip * 8, -0.62 * bank], k);
  pose.lean = mix(pose.lean, lean, k);
  pose.roll = mix(pose.roll, bank, k);
  pose.yaw = mix(pose.yaw, twist, k);
  blend(
    pose.head,
    catchSide
      ? [9 - 9 * pitch - (9 + 9 * p.mood) * neck + 11 * push, 5 * s + oblique * 13 * neck, -5 * s * give + bank]
      : [
          5 - (9 + 21 * p.shift) * neck + (10 + 13 * p.mood) * push,
          s * (11 + 16 * p.roll + 15 * neck - 23 * push),
          bank + 6 * s * neck,
        ],
    k,
  );
  for (let i = 0; i < 2; i++) {
    const lead = (i === 0 ? 1 : -1) * s;
    // Reach for balance with one arm, counter-rotate with the other.
    // The higher arm depends on lateral approach and the current gait.
    const wind = 0.5 + 0.5 * Math.cos(p.phase + (e.start / p.period) * Math.PI * 2);
    const recoil = load(t - (lead > 0 ? 0.026 : 0.064)) * (1 - returnAt(t - 0.068));
    const brace =
      lead > 0
        ? [27 + 34 * wind + 26 * push, 16 + 23 * recoil, 81 + 24 * wind - 44 * push, 23 + 11 * recoil, -8, 7]
        : [
            1 + 38 * push - 13 * recoil,
            11 + 32 * recoil + 14 * push,
            32 + 51 * (1 - wind) + 11 * recoil,
            14 + 17 * wind,
            10,
            -5,
          ];
    const arm = catchSide ? [-5 + 3 * lead, 11, 125 - 4 * lead, 36, -5, -3] : brace;
    blend(pose.arms[i], arm, k);
  }
}

// Evaluate a partner through the body pass only. No recursion, no
// previous-frame state, and no sampled world-space targets to slide
// when a seek lands between keys. Palms stay rigid in upper-back space.
export function withPalms<T extends Frame>(
  people: Listener[],
  pairs: Hold[][],
  base: ((t: number, defer?: boolean) => T)[],
  withdraw = false,
) {
  const partner = makeRig();
  return base.map((sample, id) => {
    const row = pairs[id].filter(e => e.guard === id && e.pads);
    if (!row.length) return sample;
    return (t: number, defer = false) => {
      const frame = sample(t, defer);
      const e = pairAt(row, t);
      if (!e?.pads || frame.pose.support) return frame;
      const gap = Math.max(0, e.start - t, t - e.end);
      // Keep the receiving hand close to the ribs until it can safely
      // rejoin the dance, even when the other arm is already pumping.
      const fold = ease((0.555 - gap) / 0.25);
      for (const [i, pad] of e.pads.entries())
        if (pad) {
          blend(frame.pose.arms[i], [-16, 10, 131, 21, -9, -4], fold);
          const route = t < e.start ? pad.before : pad.after;
          if (route) {
            const clear = fold * ease((gap - 0.125) / 0.16);
            frame.pose.arms[i][0] += route[0] * clear;
            frame.pose.arms[i][1] += route[1] * clear * 0.26;
            if (route[2]) frame.pose.arms[i][3] += route[2] * 190 * clear;
          }
          if (frame.pose.push?.side === i) frame.pose.push.weight *= 1 - fold;
        }
      const exiting = withdraw && t > e.end;
      if (gap > (exiting ? 0.436 : 0.312)) return frame;
      // The fingers follow the initial departure, then stop chasing the
      // moving partner. Saturate smoothly into the receiver's own space.
      const at = exiting ? e.end + 0.041 * Math.tanh(gap / 0.041) : t;
      const b = base[e.visitor](at);
      const here = exiting ? base[id](at).mark : frame.mark;
      applyPose(partner, b.pose);
      const spine = partner.bones.UpperChest;
      const spin = new Quaternion().setFromAxisAngle(up, b.mark.yaw - here.yaw);
      const origin = new Vector3(b.mark.x - here.x, 0, b.mark.z - here.z)
        .applyAxisAngle(up, -here.yaw)
        .divideScalar(people[id].scale);
      const q = spine.getWorldQuaternion(new Quaternion()).premultiply(spin);
      const ratio = people[e.visitor].scale / people[id].scale;
      frame.pose.palms = e.pads.map((pad, i) => {
        if (!pad) return undefined;
        const delay = (i === 0 ? 1 : -1) * 0.017 * people[id].handed;
        const retreat = gap;
        const open = exiting ? ease((0.331 + delay - retreat) / 0.216) : ease((0.285 + delay - retreat) / 0.15);
        const weight = exiting ? ease((0.381 + delay - retreat) / 0.204) : ease((0.29 + delay - retreat) / 0.127);
        const lock = ease(1 - retreat / ((exiting ? 0.269 : 0.151) + delay));
        const target = new Vector3().fromArray(pad.wrist);
        target.applyMatrix4(spine.matrixWorld).applyQuaternion(spin).multiplyScalar(ratio).add(origin);
        return {
          open,
          weight,
          lock,
          target,
          route: t < e.start ? pad.before : pad.after,
          swivel: pad.swivel,
          orientation: new Quaternion().fromArray(pad.rotation).premultiply(q),
        };
      });
      return frame;
    };
  });
}
