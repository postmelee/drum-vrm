import type { Pose } from '../../../scripts/audience/floor-rig.mjs';
import { arcAt, arcPose } from './withdrawal.ts';
import { mix, ease } from '../model.ts';
import type { Listener } from './people.ts';
import type { Response } from './drive.ts';

type Mark = { x: number; z: number; yaw: number };
export type Avoidance = { time: number; x: number; z: number; amount: number };
type Point = [number, number, number];
export type Push = { time: number; other: number; side: number; targets: Point[] };

// A bystander's elbow draws in before crossing the receiving arms.
// Choose one safe stance for a whole sweep, without replacing the beat
// or the backward impulse of the torso. A planted or engaged hand wins.
export type Cover = { start: number; end: number; angles?: number[]; bend?: number[][] };
export const coverClock = (t: number, h: Cover) => 1.2 * ((t - h.start + 0.304) / (h.end - h.start + 0.654)) - 0.3;
export const coverWeight = (t: number, h: Cover) =>
  ease(Math.min((t - h.start + 0.304) / 0.245, (h.end + 0.35 - t) / 0.285));

export function coverArm(pose: Pose, hand: number, t: number, h: Cover) {
  if (pose.support) return;
  const grip = pose.palms?.[hand]?.weight ?? 0;
  const shove = pose.push?.side === hand ? pose.push.weight : 0;
  const k = (1 - Math.max(grip, shove)) * coverWeight(t, h);
  if (!k) return;
  // A neighbour without a guard pose can yield by a few degrees
  // relative to the current beat. Keep their underlying arm in motion.
  if (h.angles) {
    const a = pose.arms[hand];
    const fold = ease((a[0] - 32) / 67) * 4 * k * (1 - k);
    for (let i = 0; i < a.length; i++) a[i] = mix(a[i], h.angles[i], k);
    a[0] -= 25 * fold;
    a[2] = mix(a[2], 132, fold);
    a[3] = mix(a[3], 22, fold);
  }
  // The neighbour needs the same extra room while the elbow comes back.
  if (h.bend && !grip && !shove)
    arcPose(
      pose,
      hand,
      arcAt(coverClock(t, h), h.bend).map(x => x * k),
    );
}

export function respondToNeighbours(pose: Pose, p: Listener, mark: Mark, time: number, q: Response) {
  if (pose.support) return;
  let load = 0,
    dx = 0,
    dz = 0;
  for (const h of q.avoid?.[p.id] ?? []) {
    if (h.time > time + 0.25) break;
    const w = h.amount * (1 - ease(Math.abs(h.time - time) / 0.25));
    if (w <= 0) continue;
    load = Math.max(load, w);
    dx += w * h.x;
    dz += w * h.z;
  }
  if (load > 0) {
    const c = Math.cos(mark.yaw),
      s = Math.sin(mark.yaw);
    const k = load / Math.max(0.001, Math.hypot(dx, dz));
    const side = (dx * c - dz * s) * k;
    const forward = (dx * s + dz * c) * k;
    // Yield at the shoulder before a head-to-head crossing. The standing
    // feet and the primary impulse remain those of the dynamics pass.
    pose.lean += forward * 7;
    pose.roll -= side * 7;
    pose.hip[0] += 0.013 * side;
    pose.hip[2] += 0.013 * forward;
    pose.head[0] += 9 * forward;
    pose.head[2] -= 10 * side;
  }
  for (const h of q.pushes?.[p.id] ?? []) {
    const dt = time - h.time;
    if (dt < -0.22) break;
    if (dt > 0.274) continue;
    const weight = ease(Math.min((dt + 0.22) / 0.22, (0.274 - dt) / 0.203));
    if (!weight) continue;
    const at = Math.min(h.targets.length - 1, Math.max(0, dt / 0.04 + 2));
    const i = Math.min(h.targets.length - 2, Math.floor(at));
    const [x, y, z] = h.targets[i].map((v, j) => mix(v, h.targets[i + 1][j], at - i));
    const c = Math.cos(mark.yaw) / p.scale,
      s = Math.sin(mark.yaw) / p.scale;
    pose.push = {
      side: h.side,
      weight,
      x: (x - mark.x) * c - (z - mark.z) * s,
      y: y / p.scale,
      z: (x - mark.x) * s + (z - mark.z) * c,
    };
    break;
  }
}
