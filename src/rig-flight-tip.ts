import { Quaternion, Vector3 } from 'three';
import { solveBentChain } from './rig-humanoid';
import type { Flight } from './rig-flight';
import type { RigProfile } from './types';

const radians = Math.PI / 180;

/** When the shaft needs to clear the chest even during an attack, turn
 * the grip around the actual bead. Solve the arm again in the original
 * elbow plane. A clamped wrist would move the bead, so reject it. */
export function turnAroundBead(
  pose: Float32Array, body: RigProfile, hand: number, bead: Vector3, turn: Quaternion,
) {
  const i = hand * 12;
  const shoulder = new Vector3().fromArray(pose, i);
  const pole = new Vector3().fromArray(pose, i + 3).sub(shoulder);
  const wrist = new Vector3().fromArray(pose, i + 6).sub(bead).applyQuaternion(turn).add(bead);
  const target = wrist.clone();
  const elbow = solveBentChain(shoulder, wrist, body.lengths[hand], pole);
  if (wrist.distanceToSquared(target) > 1e-12) return false;
  elbow.toArray(pose, i + 3);
  wrist.toArray(pose, i + 6);
  const q = 57 + 4 * hand;
  new Quaternion().fromArray(pose, q).premultiply(turn).normalize().toArray(pose, q);
  return true;
}

/** Only after a rigid turn failed. Sweep in the plane perpendicular
 * to the shaft at closest approach. Pivot 3 is the held bead. */
export function* beadTurns(
  hand: number, shaft: Vector3, peak: number, enter: number, exit: number,
) {
  const dir = shaft.clone().normalize();
  const across = dir.clone().cross(new Vector3(0, 1, 0));
  if (across.lengthSq() < 1e-9) across.set(1, 0, 0);
  const normal = dir.clone().cross(across.normalize()).normalize();
  const axes = Array.from({ length: 32 }, (_, j) => {
    const v = (j * Math.PI) / 16;
    return across.clone().multiplyScalar(Math.cos(v)).addScaledVector(normal, Math.sin(v));
  });
  for (let degrees = 1; degrees <= 16; degrees++) {
    const angle = degrees * radians;
    for (const [from, to, before, after] of [
      [peak, peak, 0.16, 0.16],
      [peak, peak, 0.08, 0.14],
      [enter, exit, 0.24, 0.2],
    ]) {
      for (const axis of axes) {
        yield {
          hand, pivot: 3, pinTip: true, axis, angle, start: from - before,
          enter: from, exit: to, end: to + after,
        } satisfies Flight;
      }
    }
  }
}
