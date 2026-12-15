import { MathUtils, Quaternion, Vector3 } from 'three';
import type { Hit, PerformancePlan, RigProfile } from './types';

/** Keep the hand solver's longest preparation and release intact. A stick
 * click uses both hands even though it isn't an instrument strike. */
export function handBreaks(plan: PerformancePlan, hands: readonly Hit[]) {
  const times = hands.map(hit => hit.time);
  for (const event of plan.contactEvents ?? []) {
    if (event.role === 'pairedTool') times.push(event.time);
  }
  if (times.length > hands.length) times.sort((a, b) => a - b);
  const breaks: [number, number][] = [];
  for (let i = 1; i < times.length; ++i) {
    if (times[i] - times[i - 1] >= 2) breaks.push([times[i - 1], times[i]]);
  }
  return breaks;
}

/** Release into a high, uncrossed two-stick wait. Let the chest settle
 * back, then lean in before the next attack. Use absolute time throughout. */
export function restMotion(breaks: readonly [number, number][], time: number,
  pose: Float32Array, body: RigProfile) {
  if (!breaks.length || body.bodyGeometry?.source !== 'mesh-estimate') return;
  let lo = 0, hi = breaks.length;
  while (lo < hi) {
    const i = (lo + hi) >>> 1;
    if (breaks[i][1] < time) lo = i + 1;
    else hi = i;
  }
  const gap = breaks[lo];
  if (!gap) return;
  const after = time - gap[0], before = gap[1] - time;
  // On wide cuffs the returned wrist can enter the torso before the
  // trunk starts to settle. Open the grip first, leaving those beats
  // and the body timing intact.
  const { torso, armRadii } = body.bodyGeometry;
  const overhang = Math.max(...[0, 1].map(l => torso.halfExtents[0] + armRadii[l][1]
    - Math.abs(body.roots[l][0] - torso.center[0])));
  const need = MathUtils.smoothstep(overhang, .112, .145);
  const lead = .65 - .45 * need;
  if (after <= lead || before <= lead) return;
  let weight = 1;
  for (const limb of [0, 1]) {
    if (body.handFrames?.[limb].palmReference !== 'shaftHeading') return;
    const i = 12 * limb, side = limb ? 1 : -1;
    const height = pose[i + 10] - pose[i + 1];
    const reach = pose[i + 11] - pose[i + 2];
    weight *= MathUtils.smoothstep(side * (pose[i + 9] - pose[48]), .08, .16)
      * MathUtils.smoothstep(side * (pose[i + 6] - pose[48]), .10, .20)
      * MathUtils.smoothstep(height, -.42, -.30) * (1 - MathUtils.smoothstep(height, -.16, 0))
      * MathUtils.smoothstep(reach, .20, .36) * (1 - MathUtils.smoothstep(reach, .52, .66));
  }
  if (!weight) return;
  const grip = weight * MathUtils.smoothstep(after, lead, 1.35 - .88 * need)
    * MathUtils.smoothstep(before, lead, 1.25 - .78 * need);
  weight *= MathUtils.smoothstep(after, .65, 1.35) * MathUtils.smoothstep(before, .65, 1.25);
  const rise = MathUtils.smoothstep(after / (after + before), .14, .95);
  const prepare = 1 - MathUtils.smoothstep(before, 1.2, 2.1);
  return { weight, grip, tilt: weight * (-.10 + .06 * rise + .05 * prepare) };
}

/** Drop the wrist about the fixed tip. Steer both sleeves toward an
 * uncrossed lane outside the torso before swivelling the elbows down. */
export function restGrip(body: RigProfile, limb: number, target: Vector3, offset: Vector3,
  rotation: Quaternion, weight: number) {
  const geometry = body.bodyGeometry!, side = limb ? 1 : -1;
  const width = geometry.torso.halfExtents[0] + geometry.armRadii[limb][1] + .07;
  const delta = width - side * (target.x - geometry.torso.center[0] - offset.x);
  const angle = -side * weight * MathUtils.clamp(delta * offset.z / (.01 + offset.z ** 2), -.12, .24);
  const swing = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), angle);
  swing.premultiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -.085 * weight));
  rotation.premultiply(swing);
  offset.applyQuaternion(swing);
}
