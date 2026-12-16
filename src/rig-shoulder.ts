import { MathUtils, Vector3 } from 'three';
import type { Hit, RigProfile, Vec3 } from './types';

/** A cross-body stroke followed by the other hand reaching past it needs
 * both wrists to make room together. Read the score, not the instantaneous
 * height order, which can reverse twice in a single rebound. */
function crossingPass(hits: readonly Hit[], i: number, dt: number, side: number) {
  const hit = hits[i], next = hits[i + 1];
  if (!next || next.limb === hit.limb || dt <= -.16 || dt >= .10) return 0;
  const across = -side * hit.target[0], ahead = next.target[2] - hit.target[2];
  if (across <= .22 || ahead <= .30) return 0;
  // Both hands need the entire lead-in. A paired destination also needs
  // the crossing hand for the next attack, so keep its planned route.
  if (hit.time - (hits[i - 1]?.time ?? -Infinity) < .16 || hits[i + 2]?.time === next.time) return 0;
  const interval = next.time - hit.time;
  // Leave neighbouring contacts untouched. A long wait already gives
  // the hands enough room to uncross without changing either grip.
  const space = MathUtils.smoothstep(interval, .10, .15)
    * (1 - MathUtils.smoothstep(interval, .21, .32));
  if (!space) return 0;
  const travel = MathUtils.smoothstep(across, .22, .38) * MathUtils.smoothstep(ahead, .30, .40);
  return space * travel * (1 - MathUtils.smoothstep(Math.abs(dt + .03), .03, .13));
}

/** Start the shoulder before the wrist, let it follow through the rebound.
 * Use only the score around this instant so seeks need no pose history. */
export function shoulderReach(body: RigProfile, levers: readonly (Vec3 | null)[], hits: readonly Hit[], time: number, release = 0) {
  const advance = [0, 0], lift = [0, 0];
  let yaw = 0, pass = 0, lean = 0;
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
    const other = 1 - limb;
    if (levers[other] && body.handFrames?.[other].palmReference === 'shaftHeading'
      && body.bodyGeometry?.source === 'mesh-estimate') {
      // Lead a low crossing with the clavicle when a deep chest or
      // wide cuff leaves little room for the forearm.
      const geo = body.bodyGeometry;
      const front = Math.max(0, geo.torso.center[2] - root[2]);
      const depth = geo.torso.halfExtents[2] + geo.armRadii[limb][1] + front;
      // A narrow body can clear the crossing with the clavicle alone.
      // As the cuff overhang grows, share the reach with the torso.
      const flank = geo.torso.halfExtents[0] + geo.armRadii[limb][1] - side * (root[0] - geo.torso.center[0]);
      const cuff = MathUtils.smoothstep(geo.armRadii[limb][1] - geo.armRadii[limb][0], 0, .015);
      const deep = MathUtils.smoothstep(depth, .19 - .01 * cuff, .24);
      const crossing = wide * weight * (1 - high);
      const sleeve = deep * crossing, overhang = MathUtils.smoothstep(flank, .03, .075);
      // Lead a flared cuff with the clavicle before the stick comes
      // down. Finish after the shafts pass without a deeper torso dip.
      const flare = crossing * cuff * overhang * MathUtils.smoothstep(front, .010, .025)
        * MathUtils.smoothstep(dt, -.10, 0);
      advance[limb] += .45 * sleeve * overhang + .85 * flare;
      lean += sleeve * deep * MathUtils.smoothstep(flank, .06, .115) + 1.50 * flare;
      // Give the elbow room before a close head strike on a broad torso.
      // Use the shoulder envelope so the rebound cannot reverse the lean.
      if (hit.articulation === 'center' || hit.articulation === 'rimshot') {
        lean += 1.2 * weight * MathUtils.smoothstep(flank, .115, .155)
          * (1 - MathUtils.smoothstep(across, .65, .95)) * (1 - MathUtils.smoothstep(high, .60, .85));
      }
      const amount = crossingPass(hits, i, dt, side);
      advance[other] += .07 * amount;
      lift[other] -= .04 * amount;
      pass += side * amount;
    }
  }
  const offsets = [0, 1].map(limb => {
    const lever = levers[limb];
    if (!lever) return new Vector3();
    const axis = new Vector3(0, -advance[limb], lift[limb] - .10 * release).multiplyScalar(limb ? 1 : -1);
    const angle = .35 * Math.tanh(axis.length() / .35);
    const rest = new Vector3(...lever);
    return rest.clone().applyAxisAngle(axis.normalize(), angle).sub(rest);
  });
  const limit = .16 + .08 * MathUtils.smoothstep(body.bodyGeometry?.torso.halfExtents[2] ?? 0, .12, .14);
  return { offsets, lean: limit * Math.tanh(lean), yaw: .30 * Math.tanh(yaw / .30), pass: MathUtils.clamp(pass, -1, 1) };
}
