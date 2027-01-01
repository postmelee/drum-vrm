import { MathUtils, Quaternion, Vector3 } from 'three';
import { freeTurn, rapidSweep } from './rig-wrist';
import type { BodyGeometry, Hit, RigProfile } from './types';

/** Let the stick pitch without steering the entire elbow on a low
 * lateral stroke. Fade out if the two bend directions oppose. */
export function guideSideStroke(pole: Vector3, root: Vector3, wrist: Vector3, torso: Quaternion,
  limb: number, weight: number) {
  const axis = wrist.clone().sub(root).normalize();
  const down = new Vector3(limb ? 1.2 : -1.2, -1, -.65).normalize().applyQuaternion(torso);
  const a = down.clone().projectOnPlane(axis), b = pole.clone().projectOnPlane(axis);
  const agreement = a.dot(b) / Math.sqrt(.0001 + a.lengthSq() * b.lengthSq());
  pole.lerp(down, .40 * weight * MathUtils.smoothstep(agreement, -.70, 0));
}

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
export function lowerElbows(pose: Float32Array, body: RigProfile, torso: Quaternion, shoulders?: readonly Vector3[],
  rest = 0, roll?: { x: number; weight: number }, hits?: readonly Hit[], time = 0): void {
  const geometry = body.bodyGeometry;
  if (geometry?.source !== 'mesh-estimate') return;
  const inverse = torso.clone().invert();
  const right = new Vector3(1, 0, 0).applyQuaternion(torso);
  right.y = 0;
  right.normalize();
  // The chest follows the articulated spine and translated pelvis.
  let center: Vector3 | undefined;
  if (body.torsoPivot) {
    const pivot = new Vector3(...body.torsoPivot);
    center = new Vector3(...geometry.torso.center).sub(pivot).applyQuaternion(torso).add(pivot)
      .add(new Vector3().fromArray(pose, 48)).sub(new Vector3(...body.pelvis));
  }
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
    const forearm = wrist.clone().sub(elbow);
    const bend = forearm.angleTo(forward);
    const { free, crossing } = crossingRoom(pose, geometry, limb, elbow, wrist);
    if (!crossing) continue;
    if (bend >= 1.02) {
      // At a tight wrist, use the elbow circle to turn the forearm
      // towards the hand. Its alignment derivative vanishes when the
      // wrist is already at the best angle on this circle.
      const ease = MathUtils.smoothstep(bend, 1.02, 1.08) * (1 - MathUtils.smoothstep(bend, 1.15, 1.40));
      if (free && ease) {
        const slope = axis.normalize().dot(forearm.normalize().cross(forward));
        const error = Math.cos(.98) - Math.cos(bend);
        const swivel = MathUtils.clamp(error * slope / (.08 + slope * slope), -.16, .16);
        arm.applyAxisAngle(axis, swivel * extension * free * ease).add(root).toArray(pose, i + 3);
      }
      continue;
    }
    const room = (1 - MathUtils.smoothstep(bend, 0, 1.02)) * free;
    const side = limb ? 1 : -1;
    const lateral = side * axis.dot(right) / (upper + lower);
    const across = MathUtils.smoothstep(-lateral, .06, .28);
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
    const radius = Math.max(...geometry.armRadii[limb]) * 1.25;
    if (rx + radius <= 0 || rz + radius <= 0) continue;
    const scale = new Vector3(1 / (rx + radius), 0, 1 / (rz + radius));
    const local = (v: Vector3) => v.applyQuaternion(inverse).add(shift).multiply(scale);
    const e = local(arm.clone()), d = local(wrist.clone().sub(root)).sub(e);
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
      // Near a diameter the projected sleeve normal reverses. Smooth the
      // radial part while the forearm is free to cross the torso.
      const fadeRadius = .08;
      const fade = nearest < fadeRadius && hits && rapidSweep(hits, limb, time)
        ? (1 - MathUtils.smoothstep(nearest, 0, fadeRadius)) * freeTurn(hits, limb, time, .002, .008) : 0;
      const motion = MathUtils.clamp(outward + away, -.45, .45);
      const correction = MathUtils.lerp(motion, MathUtils.clamp(outward, -.45, .45), fade);
      swivel += correction * across * extension * crossing * ease;
    }
    arm.applyAxisAngle(axis, swivel);
    // Leave a crossing to the existing forward swivel. As the wrist
    // moves outward, the elbow can start to open around its own flank.
    if (center && lateral > 0) {
      const { swing } = sleeveSupport(geometry, limb, right, center, arm.clone().add(root), wrist, axis.clone().cross(arm));
      const sideRoom = MathUtils.smoothstep(lateral, 0, .28) * MathUtils.smoothstep(side * arm.dot(right) / upper, 0, .26);
      const ease = 1 - MathUtils.smoothstep(bend, .65, .95);
      // Share the angular allowance used to clear the other hand.
      const roomLeft = Math.max(0, .45 * crossing - Math.abs(swivel));
      // Ease out before a high rebound so the sleeve correction does
      // not turn a tip lift into a second elbow motion.
      const lowTip = MathUtils.smoothstep((root.y - pose[i + 10]) / (upper + lower), .35, .82);
      const release = swing * extension * crossing * ease * sideRoom * lowTip;
      arm.applyAxisAngle(axis, MathUtils.clamp(release, -roomLeft, roomLeft));
    }
    if (roll && center && free && lateral > 0) {
      // The wrist can turn much faster than the upper arm. Favor one
      // torso-relative direction through a run, bringing the far elbow
      // forward for a cross-body reach. Project onto the elbow circle
      // so the grip, shaft, tip and both bone lengths stay unchanged.
      const inward = MathUtils.smoothstep(side * (body.roots[limb][0] - roll.x) / upper, .1, .9);
      const goal = new Vector3(side * (1.2 + .15 * inward), -1, -.65 + .50 * inward)
        .setLength(upper).applyQuaternion(torso);
      const direction = axis.clone().cross(arm);
      const turn = goal.dot(direction) / (.03 * upper * upper + direction.lengthSq());
      const overhang = rx + Math.max(...geometry.armRadii[limb]) - Math.abs(body.roots[limb][0] - geometry.torso.center[0]);
      const current = wrist.clone().sub(root).sub(arm).angleTo(forward);
      const weight = roll.weight * free * MathUtils.smoothstep(lateral, 0, .14)
        * (1 - MathUtils.smoothstep(current, .60, .98))
        * (1 - MathUtils.smoothstep(overhang / upper, .60, .70));
      const adjustment = .4 * Math.tanh(turn / .4) * weight;
      const gap = (angle: number) => sleeveSupport(geometry, limb, right, center,
        arm.clone().applyAxisAngle(axis, angle).add(root), wrist).gap;
      const clearance = Math.min(gap(0), gap(adjustment));
      arm.applyAxisAngle(axis, adjustment * MathUtils.smoothstep(clearance, 0, .008));
    }
    arm.add(root).toArray(pose, i + 3);
  }
}

/** One damped step on the elbow circle. Blend the support point between
 * the elbow and the closest forearm section in the torso ellipse. Only
 * the elbow share of that section moves since the wrist is pinned. */
function sleeveSupport(geometry: BodyGeometry, limb: number, right: Vector3, center: Vector3,
  elbow: Vector3, wrist: Vector3, tangent?: Vector3) {
  const { torso, armRadii } = geometry;
  const [rx, ry, rz] = torso.halfExtents, r = Math.min(rx, rz);
  if (!(r > 0)) return { gap: 0, swing: 0 };
  const x = (v: Vector3) => right.dot(v) / rx;
  const z = (v: Vector3) => (v.z * right.x - v.x * right.z) / rz;
  const e = elbow.clone().sub(center), d = wrist.clone().sub(elbow);
  const ex = x(e), ez = z(e), dx = x(d), dz = z(d);
  const t = MathUtils.clamp(-(ex * dx + ez * dz) / Math.max(1e-8, dx * dx + dz * dz), 0, 1);
  const [upper, lower] = armRadii[limb];
  const gap = (f: number, radius: number) => Math.max(
    (Math.hypot(ex + f * dx, ez + f * dz) - 1) * r, Math.abs(e.y + f * d.y) - ry) - radius;
  const a = gap(0, upper), b = gap(t, lower);
  const clearance = Math.min(a, b);
  const deficit = .008 - clearance;
  if (!tangent || deficit <= 0) return { gap: clearance, swing: 0 };
  const f = t * MathUtils.smoothstep(a - b, -.01, .01);
  const nx = ex + f * dx, nz = ez + f * dz;
  const slope = (1 - f) * r * (nx * x(tangent) + nz * z(tangent)) / Math.max(.1, Math.hypot(nx, nz));
  // The wrist is pinned. As the nearest section approaches it, a swivel
  // loses leverage. Dampen the correction there so the elbow does not
  // jump out and back as the closest point passes onto the hand.
  const damping = .0012 * (1 + 2 * f * f);
  return { gap: clearance, swing: MathUtils.clamp(deficit * slope / (damping + slope * slope), -.34, .34) };
}
