import { MathUtils, Quaternion, Vector3 } from 'three';
import type { Hit } from './types';

/** Return the fraction of the turn available between this hand's strikes. */
export function freeTurn(hits: readonly Hit[], limb: number, time: number, start: number, window: number) {
  let low = 0, high = hits.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (hits[mid].time < time - window) low = mid + 1;
    else high = mid;
  }
  let nearest = window;
  for (let i = low; i < hits.length && hits[i].time <= time + window; i++) {
    if (hits[i].limb === limb) nearest = Math.min(nearest, Math.abs(hits[i].time - time));
  }
  return MathUtils.smoothstep(nearest, start, window);
}

/** The forearm lies on a cone around the shoulder-to-wrist line. If its
 * closest direction still forces a sharp wrist bend, turn the grip about
 * the fixed tip to give the elbow more freedom before solving the chain. */
export function easeWrist(target: Vector3, offset: Vector3, tool: Quaternion, forward: Vector3,
  lengths: readonly number[], hits: readonly Hit[], limb: number, time: number, gap: number, shaftGap: number) {
  const [upper, lower] = lengths, reach = upper + lower;
  const arm = target.clone().sub(offset), distance = arm.length(), extension = distance / reach;
  if (extension <= .40 || extension >= 1.06 || gap <= .12 || shaftGap <= .15 || lower <= 0) return;
  const cosine = (lower ** 2 + distance ** 2 - upper ** 2) / (2 * distance * lower);
  const minimum = forward.angleTo(arm) - Math.acos(MathUtils.clamp(cosine, -1, 1));
  if (minimum <= .78) return;
  // Keep helping through full extension. Turning the offset toward the
  // target shortens the required reach. Let the approaching shafts ease
  // out that turn before the hands pass one another.
  const turn = .115 * MathUtils.smoothstep(minimum, .78, 1.40) * freeTurn(hits, limb, time, .01, .095)
    * MathUtils.smoothstep(extension, .40, .70) * (1 - MathUtils.smoothstep(extension, .94, 1.06))
    * MathUtils.smoothstep(gap, .12, .26) * MathUtils.smoothstep(shaftGap, .15, .30);
  const axis = offset.clone().cross(target);
  if (!turn || axis.lengthSq() < 1e-12) return;
  const swing = new Quaternion().setFromAxisAngle(axis.normalize(), Math.min(turn, offset.angleTo(target)));
  const next = offset.clone().applyQuaternion(swing);
  if (next.distanceTo(target) <= Math.abs(upper - lower) + 1e-6) return;
  offset.copy(next);
  tool.premultiply(swing);
}
