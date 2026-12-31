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
