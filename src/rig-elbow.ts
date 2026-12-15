import { MathUtils, Quaternion, Vector3 } from 'three';
import type { BodyGeometry, RigProfile } from './types';

/** Keep a crossing hand clear while the opposite forearm settles. A sphere
 * enclosing the hand capsule lets us test one point against the forearm. */
function crossingRoom(pose: Float32Array, geometry: BodyGeometry, limb: number, elbow: Vector3, wrist: Vector3) {
  const other = 1 - limb;
  const hand = new Vector3().fromArray(pose, other * 12 + 6);
  const capsule = geometry.handCapsules?.[other];
  let radius = geometry.handRadii[other];
  if (capsule) {
    const centre = new Vector3(...capsule.start).lerp(new Vector3(...capsule.end), .5);
    radius = capsule.radius + centre.distanceTo(new Vector3(...capsule.start));
    hand.add(centre.applyQuaternion(new Quaternion().fromArray(pose, 57 + 4 * other)));
  }
  const line = wrist.clone().sub(elbow);
  hand.sub(wrist);
  const projection = hand.dot(line);
  const t = MathUtils.clamp(-projection / Math.max(1e-8, line.lengthSq()), 0, 1);
  const gap = hand.clone().addScaledVector(line, t).length() - radius - geometry.armRadii[limb][1];
  const free = MathUtils.smoothstep(gap, .005, .14);
  // Beyond the wrist the closest point stays fixed during a small swivel.
  // For positive cosine c, .45 * smoothstep(c, 0, .54) <= c <= asin(c),
  // so this extra allowance cannot swing the forearm past that endpoint.
  const beyond = projection > 0 ? projection / Math.sqrt(hand.lengthSq() * line.lengthSq()) : 0;
  return { free, crossing: Math.max(free, MathUtils.smoothstep(beyond, 0, .54)) };
}

/** Swivel free elbows downhill and carry crossing sleeves around the chest.
 * Solve after both wrists so this cannot steer the tool or depend on order. */
export function lowerElbows(pose: Float32Array, body: RigProfile, torso: Quaternion, shoulders?: readonly Vector3[], rest = 0): void {
  const geometry = body.bodyGeometry;
  if (geometry?.source !== 'mesh-estimate') return;
  const inverse = torso.clone().invert();
  const right = new Vector3(1, 0, 0).applyQuaternion(torso);
  right.y = 0;
  right.normalize();
  for (const limb of [0, 1]) {
    const frame = body.handFrames?.[limb];
    if (frame?.palmReference !== 'shaftHeading') continue;
    const i = 12 * limb;
    const root = new Vector3().fromArray(pose, i);
    const elbow = new Vector3().fromArray(pose, i + 3);
    const wrist = new Vector3().fromArray(pose, i + 6);
    const arm = elbow.clone().sub(root), axis = wrist.clone().sub(root);
    const [upper, lower] = body.lengths[limb];
    const height = MathUtils.smoothstep(arm.y / upper, -1, -.15);
    const extension = MathUtils.smoothstep(axis.length() / (upper + lower), .25, .68);
    if (!extension) continue;
    const forward = new Vector3(...frame.forearm).applyQuaternion(new Quaternion(...body.contactRotations[limb]).invert())
      .applyQuaternion(new Quaternion().fromArray(pose, 57 + 4 * limb));
    const bend = wrist.clone().sub(elbow).angleTo(forward);
    const { free, crossing } = crossingRoom(pose, geometry, limb, elbow, wrist);
    const room = (1 - MathUtils.smoothstep(bend, 0, 1.02)) * free;
    if (!crossing || bend >= 1.02) continue;
    const side = limb ? 1 : -1;
    const across = MathUtils.smoothstep(-side * axis.dot(right) / (upper + lower), .06, .28);
    const tangent = axis.normalize().clone().cross(arm);
    const slope = tangent.y / upper;
    const gravity = MathUtils.clamp(1.6 * slope, -.50, .50) * (1 - MathUtils.smoothstep(bend, .76, .98));
    const angle = -MathUtils.clamp(slope, -.66, .66) * height * extension * room
      - gravity * free * rest;

    // In the torso plane the expanded elliptical chest becomes a unit
    // circle. Use the nearest point along the forearm as a support normal.
    const shift = new Vector3(...body.roots[limb]).sub(new Vector3(...geometry.torso.center));
    if (shoulders) shift.add(shoulders[limb]);
    const [rx, , rz] = geometry.torso.halfExtents;
    const radius = Math.max(...geometry.armRadii[limb]) * 1.09;
    if (rx + radius <= 0 || rz + radius <= 0) continue;
    const scale = new Vector3(1 / (rx + radius), 0, 1 / (rz + radius));
    const local = (v: Vector3) => v.applyQuaternion(inverse).add(shift).multiply(scale);
    const e = local(arm.clone()), d = local(wrist.sub(root)).sub(e);
    const t = MathUtils.clamp(-e.dot(d) / Math.max(1e-8, d.lengthSq()), 0, 1);
    const normal = d.multiplyScalar(t).add(e);
    const nearest = normal.length();
    normal.normalize();
    const distance = e.dot(normal);
    const inward = distance - local(arm.clone().applyAxisAngle(axis, angle)).dot(normal);
    const gap = Math.max(0, distance - 1);
    const gain = gap / Math.hypot(gap, .22 + Math.max(0, inward));
    let swivel = angle * gain;
    if (across) {
      // A high crossing can fold the upper arm inward even with the
      // forearm clear. Open the elbow gradually before it passes the root.
      const fold = Math.max(0, .20 - side * arm.dot(right) / upper);
      const outward = 1.6 * fold * Math.tanh(4 * side * tangent.dot(right) / upper);
      // On a low crossing, move the nearest sleeve point away from the
      // torso. Only its elbow share (1 - t) moves as the wrist stays fixed.
      const lever = tangent.applyQuaternion(inverse).multiply(scale).dot(normal) * (1 - t);
      const away = Math.max(0, 1.12 - nearest) * lever / (.18 + lever * lever);
      const ease = 1 - MathUtils.smoothstep(bend, .77, .98);
      swivel += MathUtils.clamp(outward + away, -.45, .45) * across * extension * crossing * ease;
    }
    arm.applyAxisAngle(axis, swivel).add(root).toArray(pose, i + 3);
  }
}
