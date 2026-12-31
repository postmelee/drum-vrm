import { ease, mix } from '../model.ts';
import type { Pose } from '../../../scripts/audience/floor-rig.mjs';

// The first and last free gestures can still pass through the shoulders
// beside a catch. The same curve is read backwards for the anticipation.
export type Swing = {
  at: number;
  direction: -1 | 1;
  join: number;
  width: number;
  tail: number;
  turn?: [yaw: number, roll: number, lean: number];
  bends?: (number[][] | null)[];
  knots: (number[][] | null)[];
};

// Return a proposed duration in recording seconds. The two clock anchors
// stay put, including when preparing a guard backwards from its first touch.
export function extendedGuard(
  s: Swing,
  occupied: { lo: number; hi: number }[],
  duration: number,
  reserved: { start: number; end: number }[],
) {
  if (s.turn || !occupied.length) return;
  const width = Math.max(...occupied.map(o => (s.direction < 0 ? s.at - o.lo : o.hi - s.at))) + 0.04;
  if (width <= s.width || width - s.width > 1.65) return;
  const edge = s.at + s.direction * (width + s.tail);
  const lo = Math.min(s.at, edge),
    hi = Math.max(s.at, edge);
  if (lo < 0 || hi > duration || reserved.some(a => a.start < hi && a.end > lo)) return;
  return width;
}

// Non-negative cubic B-spline weights. Repeated end controls let the
// guard continue at the edge while the return to the beat eases in.
export function swingBasis(u: number, n: number) {
  const x = Math.max(0, Math.min(n - 1, (n - 1) * u)),
    i = Math.floor(x),
    f = x - i;
  const b = new Array<number>(n).fill(0);
  b[Math.max(0, i - 1)] += (1 - f) ** 3 / 6;
  b[i] += (4 - 6 * f * f + 3 * f * f * f) / 6;
  b[Math.min(n - 1, i + 1)] += (1 + 3 * f + 3 * f * f - 3 * f * f * f) / 6;
  b[Math.min(n - 1, i + 2)] += f ** 3 / 6;
  return b;
}

export function swingWeight(x: number, s: Swing) {
  if (x <= 0 || x >= s.width + s.tail) return 0;
  return ease(x / s.join) * ease((s.width + s.tail - x) / s.tail);
}

export function swingPose(
  pose: Pose,
  side: number,
  w: number,
  path: number[][],
  basis: number[],
  delta?: number[],
) {
  if (!w || pose.support || pose.palms?.[side]?.weight) return;
  const a = pose.arms[side];
  const sh: [number, number] = pose.shoulders?.[side] ?? [0, 0];
  for (let j = 0; j < 8; j++) {
    let v = delta?.[j] ?? 0;
    for (let k = 0; k < basis.length; k++) if (basis[k]) v += basis[k] * path[k][j];
    if (j < 6) a[j] = mix(a[j] ?? 0, v, w);
    else sh[j - 6] = mix(sh[j - 6], v, w);
  }
  pose.shoulders ??= [];
  pose.shoulders[side] = sh;
  if (pose.push?.side === side) pose.push.weight *= 1 - w;
}

// A short excursion joins the fitted guard to the next regular beat.
// The original pose and its tangent are fixed at both ends.
export function easingWeights(u: number) {
  const w = 16 * u * u * (1 - u) * (1 - u);
  return [w * (1 - u) ** 3, 3 * w * (1 - u) ** 2 * u, 3 * w * (1 - u) * u * u, w * u * u * u];
}

// This correction only folds within the remaining elbow travel. A
// smooth limit avoids snapping to maximum flexion in a raised guard.
export function easingPose(p: Pose, side: number, a: number[]) {
  const arm = p.arms[side];
  for (let k = 0; k < 5; k++) {
    const j = k === 4 ? 5 : k;
    const current = arm[j] ?? 0;
    if (j === 2) {
      const space = Math.max(0, a[k] < 0 ? current - 12 : 144 - current);
      const amount = Math.abs(a[k]);
      const d =
        amount <= 0.72 * space
          ? amount
          : space === 0
            ? 0
            : space * (0.72 + 0.28 * Math.tanh((amount / space - 0.72) / 0.28));
      arm[j] = current + Math.sign(a[k]) * d;
    } else arm[j] = current + a[k];
  }
  p.shoulders ??= [];
  const [yaw, roll] = p.shoulders[side] ?? [0, 0];
  p.shoulders[side] = [yaw + a[5], roll + a[6]];
}
export function swingArms(pose: Pose, time: number, s: Swing) {
  const x = s.direction * (time - s.at),
    w = swingWeight(x, s);
  if (!w || pose.support) return;
  if (s.turn && !pose.palms?.some(a => a?.weight)) {
    const [yaw, roll, lean] = s.turn;
    pose.yaw += yaw * w;
    pose.lean += lean * w;
    pose.roll += roll * w;
    pose.head[0] += lean * w * 0.38;
    pose.head[1] += yaw * w * 0.44;
    pose.head[2] += roll * w * 0.4;
  }
  for (const [side, path] of s.knots.entries())
    if (path) {
      swingPose(pose, side, w, path, swingBasis(x / s.width, path.length));
      const bend = s.bends?.[side];
      if (bend && x > s.width && !pose.palms?.[side]?.weight) {
        const b = easingWeights((x - s.width) / s.tail);
        easingPose(
          pose,
          side,
          bend[0].map((_, k) => b.reduce((n, q, i) => n + q * bend[i][k], 0)),
        );
      }
    }
}
