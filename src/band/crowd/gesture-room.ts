import type { Pose } from '../../../scripts/audience/floor-rig.mjs';
import { ease } from '../model.ts';
import { hz } from './drive.ts';

// Control points start on the recording grid immediately before a free
// phrase. Store additive angles in tenths of a degree, in arm order.
export type GestureArc = { start: number; end: number; offsets: number[] };
export type GestureRoom = [left: GestureArc[], right: GestureArc[]];

function sample(arc: GestureArc, t: number) {
  const step = Math.floor(t * hz);
  const k = step - Math.floor(arc.start * hz);
  const u = t * hz - step;
  const b = [
    (1 - u) ** 3 / 6,
    (4 - 6 * u * u + 3 * u ** 3) / 6,
    (1 + 3 * u + 3 * u * u - 3 * u ** 3) / 6,
    u ** 3 / 6,
  ];
  const v = [0, 0, 0, 0, 0];
  // A neighbour can leave less than two full ramps between holds.
  // Meet at zero slope instead of reversing the fade at partial weight.
  const ramp = Math.min(0.18, (arc.end - arc.start) / 2);
  const fade = ease(Math.min(t - arc.start, arc.end - t) / ramp);
  for (let j = 0; j < 4; j++) {
    const i = (k + j - 1) * v.length;
    if (i < 0 || i >= arc.offsets.length) continue;
    for (let d = 0; d < v.length; d++) v[d] += b[j] * 0.1 * fade * arc.offsets[i + d];
  }
  return v;
}

// A short cubic arc anticipates the restricted part of a swing. Each
// arm returns to the captured gesture with zero offset and speed at
// both ends. No pose or playhead survives a seek.
export function gestureRoom(pose: Pose, t: number, plan?: GestureRoom) {
  if (!plan || pose.support || pose.push || pose.palms?.some(p => p?.weight) || pose.shoulders) return;
  for (let side = 0; side < 2; side++) {
    for (const arc of plan[side]) {
      if (t <= arc.start) break;
      if (t >= arc.end) continue;
      const v = sample(arc, t);
      for (let i = 0; i < 4; i++) pose.arms[side][i] += v[i];
      if (v[4]) {
        pose.shoulders ??= [];
        pose.shoulders[side] = [v[4], 0];
      }
      break;
    }
  }
}

// Coarser idle grooves are independent of the fitted reference phrases.
// Each span starts at a recording tick followed by triples in tenths of
// degrees (outward rotation, elbow bend and upper arm turn). Pitch follows
// the same lateral movement used to compute the wrist-preserving candidate.
export const idleHz = 8;
export type IdleRoom = [left: number[][], right: number[][]];

// The optional second pass has five independent channels. Each row stores
// pitch, lateral angle, flexion, axial turn and clavicle yaw at the same rate.
export function idleRoom(pose: Pose, t: number, plan?: IdleRoom, reach?: IdleRoom) {
  if ((!plan && !reach) || pose.support || pose.push || pose.palms?.some(p => p?.weight) || pose.shoulders) return;
  if (plan) groove(pose, t, plan, 3);
  if (reach) groove(pose, t, reach, 5);
}

function groove(pose: Pose, t: number, plan: IdleRoom, width: 3 | 5) {
  const u = t * idleHz,
    step = Math.floor(u),
    f = u - step;
  for (let side = 0; side < 2; side++) {
    const spans = plan[side];
    let lo = 0,
      hi = spans.length;
    while (lo < hi) {
      const k = (lo + hi) >>> 1;
      if (spans[k][0] < u + 2) lo = k + 1;
      else hi = k;
    }
    const arc = spans[lo - 1];
    if (!arc) continue;
    const offset = step - arc[0],
      n = (arc.length - 1) / width;
    if (offset < -2 || offset >= n + 1) continue;
    const arm = pose.arms[side];
    let lead = 0;
    // Two zero controls past either end close both velocity and
    // acceleration. The packed controls never extend into a reservation.
    for (let k = -1; k <= 2; k++) {
      const i = offset + k;
      if (i < 0 || i >= n) continue;
      const d = Math.abs(k - f);
      const w = (d < 1 ? 4 - 6 * d * d + 3 * d ** 3 : (2 - d) ** 3) / 60;
      const index = 1 + width * i;
      if (width === 3) {
        arm[0] += 0.48 * w * arc[index];
        for (let j = 1; j < 4; j++) arm[j] += w * arc[index + j - 1];
      } else {
        for (let j = 0; j < 4; j++) arm[j] += w * arc[index + j];
        lead += w * arc[index + 4];
      }
    }
    if (lead) (pose.shoulders ??= [])[side] = [lead, 0];
  }
}
