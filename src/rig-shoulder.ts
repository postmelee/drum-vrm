import { MathUtils, Vector3 } from 'three';
import type { Hit, RigProfile, Vec3 } from './types';

/** Start the shoulder before the wrist, let it follow through the rebound.
 * Use only the score around this instant so seeks need no pose history. */
export function shoulderReach(body: RigProfile, levers: readonly (Vec3 | null)[], hits: readonly Hit[], time: number) {
  const advance = [0, 0], lift = [0, 0];
  let yaw = 0;
  let lo = 0, hi = hits.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (hits[mid].time < time - .28) lo = mid + 1;
    else hi = mid;
  }
  for (let i = lo; i < hits.length && hits[i].time <= time + .30; i++) {
    const hit = hits[i], limb = hit.limb!;
    if (!levers[limb] || body.handFrames?.[limb].palmReference !== 'shaftHeading') continue;
    const root = body.roots[limb], [a, b] = body.lengths[limb], arm = a + b;
    const side = limb ? 1 : -1, dt = time - hit.time;
    const across = side * (root[0] - hit.target[0]) / arm;
    const high = MathUtils.smoothstep((hit.target[1] - root[1]) / arm, -.48, .16);
    const wide = MathUtils.smoothstep(across, .70, 1.15);
    const demand = high * MathUtils.smoothstep((hit.target[2] - root[2]) / arm, .28, .95);
    const weight = 1 - MathUtils.smoothstep(Math.abs(dt + .022), 0, dt < -.022 ? .278 : .302);
    const effort = (.60 + .40 * hit.velocity / 127) * weight;
    advance[limb] += effort * (.09 * demand + .28 * high * wide + .09 * (1 - high));
    lift[limb] += effort * (.10 * high + .16 * high * wide - .0432 * (1 - high));
    yaw -= side * .23 * wide * MathUtils.smoothstep(high, .5, .98) * weight;
  }
  const offsets = [0, 1].map(limb => {
    const lever = levers[limb];
    if (!lever) return new Vector3();
    const axis = new Vector3(0, -advance[limb], lift[limb]).multiplyScalar(limb ? 1 : -1);
    const angle = .35 * Math.tanh(axis.length() / .35);
    const rest = new Vector3(...lever);
    return rest.clone().applyAxisAngle(axis.normalize(), angle).sub(rest);
  });
  return { offsets, yaw: .30 * Math.tanh(yaw / .30) };
}
