import { Quaternion } from 'three';
import { ease } from './model';
import { v, type V } from './space';

/** Predict which side of the curled fingers will pass closest to the
 * strings. Use the measured free, intermediate and saddle postures, each
 * with a light and a firm grip. Keep the pivot through the tip, gradually
 * turning it onto the actual heel axis as the hand lands on the bridge. */
export function clearStrings(
  shapes: V[][], plate: Quaternion, heel: V, bridge: number, effort: number, plane: number,
) {
  const axis = v(-1, 0, 0).lerp(heel.clone().applyQuaternion(plate).normalize(), bridge).normalize();
  const inverse = plate.clone().invert();
  const up = v(0, 0, 1);
  const slope = up.clone().cross(axis).applyQuaternion(inverse);
  up.applyQuaternion(inverse);
  const k = bridge < 0.5 ? 0 : 2, t = 2 * bridge - k / 2;
  const lower = v(), upper = v();
  let roll = 0;
  for (let i = 0; i < shapes[k].length; i++) {
    const p = lower.lerpVectors(shapes[k][i], shapes[k + 1][i], effort)
      .lerp(upper.lerpVectors(shapes[k + 2][i], shapes[k + 3][i], effort), t);
    const gap = up.dot(p) - plane;
    if (gap >= 0.0017) continue;
    const lever = slope.dot(p);
    if (lever <= 0.005) continue;
    // Ease into the correction 1.7 mm above the wire. A point near the
    // palm support must not torque the wrist to cover a tiny residual.
    const lift = gap < -0.0005 ? 0.0006 - gap : (0.0017 - gap) ** 2 / 0.0044;
    const weight = ease((lever - 0.005) / 0.011);
    roll = Math.max(roll, weight * lift / Math.max(0.016, lever));
  }
  return new Quaternion().setFromAxisAngle(axis, Math.min(0.2, roll));
}

// Turning away from the strings on just one side can bury the thumb.
// In the tangent plane about the pick tip each vertex constrains the
// tilt to a half-plane. Project onto their intersection, keeping a
// smaller angular budget as the heel takes the weight.
export function seatGrip(
  plate: Quaternion, roll: Quaternion, bridge: number, plane: number, grip: V[],
  shapes: V[][], effort: number, low: V[] = [],
) {
  const q = roll.clone().multiply(plate);
  const k = bridge < 0.5 ? 0 : 2, t = 2 * bridge - k / 2;
  const max = 0.24 * (1 - bridge) + 0.018;
  let count = 0;
  const p = v(), upper = v();
  const target = plane + 0.00062;
  function add() {
    p.applyQuaternion(q);
    if (p.z - target <= max * (Math.abs(p.x) + Math.abs(p.y))) (low[count++] ??= v()).copy(p);
  }
  for (const point of grip) {
    p.copy(point);
    add();
  }
  for (let i = 0; i < shapes[k].length; i++) {
    p.lerpVectors(shapes[k][i], shapes[k + 1][i], effort)
      .lerp(upper.lerpVectors(shapes[k + 2][i], shapes[k + 3][i], effort), t);
    add();
  }
  let x = 0, y = 0;
  for (let i = 0; i < count; i++) {
    const a = low[i], h = target - a.z;
    if (a.x * x + a.y * y >= h - 1e-8) continue;
    const r = Math.hypot(a.x, a.y);
    if (r < 0.005) continue;
    const u = a.x / r, w = a.y / r;
    const cx = u * h / r, cy = w * h / r;
    let from = -Infinity, to = Infinity;
    for (let j = 0; j < i; j++) {
      const b = low[j], along = b.y * u - b.x * w;
      const room = target - b.z - cx * b.x - cy * b.y;
      if (along > 1e-7) from = Math.max(from, room / along);
      if (along < -1e-7) to = Math.min(to, room / along);
    }
    if (from > to) break;
    const d = Math.max(from, Math.min(to, 0));
    x = cx - d * w;
    y = cy + d * u;
  }
  const slope = Math.hypot(x, y);
  if (slope > 1e-6) {
    const axis = v(y / slope, -x / slope, 0);
    roll.premultiply(new Quaternion().setFromAxisAngle(axis, Math.min(max, Math.atan(slope))));
  }
}
