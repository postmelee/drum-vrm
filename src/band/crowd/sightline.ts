import type { Vector3 } from 'three';
import { ease, mix } from '../model.ts';
import { floorY } from './room.ts';
export type Point = { x: number; z: number };
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);

// Estimate how much of the sightline between a subject and the camera
// passes through another listener. Test both chest and foot sightlines.
// The pair's overlap with each other is scored separately on screen.
export function blocked(eye: Vector3, subject: Point, others: Point[]) {
  const length = distance(eye, subject);
  if (length < 1e-6) return 1;
  const dx = (eye.x - subject.x) / length,
    dz = (eye.z - subject.z) / length;
  let worst = 0;
  for (const other of others) {
    const x = other.x - subject.x,
      z = other.z - subject.z;
    const u = (x * dx + z * dz) / length;
    if (u <= 0 || u >= 1) continue;
    const lateral = Math.abs(x * dz - z * dx);
    const falloff = ease((0.4 - lateral) / 0.22);
    if (!falloff) continue;
    const obscured = (y: number) => ease((floorY + 2.13 - mix(y, eye.y, u)) / 0.28);
    worst = Math.max(worst, falloff * (0.67 * obscured(floorY + 1.22) + 0.33 * obscured(floorY)));
  }
  return worst;
}
