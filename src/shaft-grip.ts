import { Object3D, Quaternion, Vector3 } from 'three';

/** The thumb stays on the barrel. Guide the index along its opposite side,
 * then fan the other pads towards the head instead of curling under the
 * planted stick. Construct once in hand space using the measured links. */
export function crossStickFinger(base: Vector3, centre: Vector3, shaft: Vector3, forward: Vector3,
  palm: Vector3, lengths: number[], clearance: number, finger: number): Vector3[] {
  const reach = forward.clone().addScaledVector(shaft, -forward.dot(shaft)).normalize();
  const side = reach.clone().sub(palm).normalize();
  const up = reach.add(palm).normalize().negate();
  const radial = base.clone().sub(centre);
  // At the supported roll the palm faces diagonally into the head.
  // Keep neighbouring fingertips separate as they extend along the stick.
  const spread = clearance * (1 + .9 * finger);
  return lengths.map((length, i) => {
    const target = side.clone().multiplyScalar(spread + (i === 0 ? clearance * .28 : 0))
      .addScaledVector(up, clearance * [.66, .26, .02][i]);
    const delta = target.sub(radial).clampLength(0, length * .88);
    radial.add(delta);
    return delta.addScaledVector(shaft, Math.sqrt(Math.max(0, length ** 2 - delta.lengthSq()))).normalize();
  });
}

/** Successive fixed-length phalanges clear the cylinder along tangents.
 * Checking only the two joints would allow the chord between them to cut the shaft. */
export function wrapFinger(base: Vector3, centre: Vector3, shaft: Vector3, forward: Vector3,
  lengths: readonly number[], clearance: number): Vector3[] {
  const radial = base.clone().sub(centre);
  const sense = shaft.clone().cross(radial).dot(forward) >= 0 ? 1 : -1;
  const directions: Vector3[] = [];
  for (const [i, length] of lengths.entries()) {
    const outward = radial.clone().normalize();
    const tangent = shaft.clone().cross(outward).multiplyScalar(sense);
    // If the first link barely reaches the tangent point, two successive
    // tangents coincide. Leave a little space at the base so the middle
    // knuckle can bend instead of concentrating all curl in the fingertip.
    const past = length - Math.sqrt(Math.max(0, radial.lengthSq() - clearance ** 2));
    const ease = i === 0 ? .0009 * Math.min(1, Math.max(0, 2 - 2 * past / clearance)) : 0;
    const cos = Math.min(1, (clearance + ease) / radial.length());
    const direction = tangent.multiplyScalar(cos).addScaledVector(outward, -Math.sqrt(1 - cos * cos));
    // Opening the last joint from its tangent only increases clearance.
    const tipLimit = 70 * Math.PI / 180;
    if (i === 2 && directions[1].angleTo(direction) > tipLimit) {
      direction.copy(directions[1]).applyAxisAngle(shaft, sense * tipLimit);
    }
    directions.push(direction);
    radial.addScaledVector(direction, length);
  }
  return directions;
}

/** A thumb pad and its distal axis constrain the same shaft. Joint rotations
 * are bounded about the model's rest pose; no fingers are stretched. */
export function fitThumbToShaft(joints: readonly Object3D[], pad: Object3D, target: Vector3, shaft: Vector3): void {
  const rest = joints.map(joint => joint.quaternion.clone());
  const direction = shaft.clone().normalize();
  const axis = new Vector3(), tip = new Vector3(), pivot = new Vector3();
  const distalLength = pad.getWorldPosition(new Vector3()).distanceTo(joints.at(-1)!.getWorldPosition(new Vector3()));
  const delta = new Vector3(), proximal = new Vector3(), distalOffset = new Vector3();
  const score = () => {
    joints[0].updateWorldMatrix(true, true);
    pad.getWorldPosition(tip); joints.at(-1)!.getWorldPosition(pivot);
    axis.copy(tip).sub(pivot).normalize();
    // The pad may slide along the barrel. Fit its bearing surface first and
    // let both thumb segments follow the shaft without straightening by force.
    delta.copy(tip).sub(target);
    const slide = delta.dot(direction);
    delta.addScaledVector(direction, -slide);
    proximal.copy(pivot).sub(joints[1].getWorldPosition(new Vector3())).normalize();
    distalOffset.copy(pivot).sub(target);
    distalOffset.addScaledVector(direction, -distalOffset.dot(direction));
    return 3 * delta.lengthSq() + distalOffset.lengthSq() + .01 * slide * slide
      + distalLength ** 2 * (6 * (1 - axis.dot(direction)) + 1.5 * (1 - proximal.dot(direction)));
  };
  // Start from the nearest reachable point on the pad line at each joint.
  // Sliding toward the tip keeps a long thumb extended without moving the hand.
  const limits = [1.2, 1.3, 1.3];
  const initial = score();
  for (const [i, joint] of joints.entries()) {
    const pivot = joint.getWorldPosition(new Vector3());
    const segment = (joints[i + 1] ?? pad).getWorldPosition(new Vector3()).sub(pivot);
    const offset = target.clone().sub(pivot);
    offset.addScaledVector(direction, -offset.dot(direction));
    const goal = i === joints.length - 1 ? direction : offset.addScaledVector(direction,
      Math.sqrt(Math.max(0, segment.lengthSq() - offset.lengthSq()))).normalize();
    if (!goal.lengthSq() || !segment.lengthSq()) continue;
    const rotation = new Quaternion().setFromUnitVectors(segment.normalize(), goal)
      .multiply(joint.getWorldQuaternion(new Quaternion()));
    const local = joint.parent ? joint.parent.getWorldQuaternion(new Quaternion()).invert().multiply(rotation) : rotation;
    joint.quaternion.copy(rest[i]).rotateTowards(local, limits[i]);
  }
  if (score() > initial) joints.forEach((joint, i) => joint.quaternion.copy(rest[i]));
  let best = score();
  const axes = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)];
  for (const step of [.24, .12, .06, .025, .01]) for (let pass = 0; pass < 10; pass++) {
    let improved = false;
    for (let i = 0; i < joints.length; i++) for (const axis of axes) {
      const joint = joints[i], before = joint.quaternion.clone();
      let selected = before;
      for (const sign of [-1, 1]) {
        joint.quaternion.copy(before).multiply(new Quaternion().setFromAxisAngle(axis, step * sign));
        if (rest[i].angleTo(joint.quaternion) > limits[i]) continue;
        const cost = score();
        if (cost < best - 1e-12) { best = cost; selected = joint.quaternion.clone(); improved = true; }
      }
      joint.quaternion.copy(selected);
    }
    if (!improved) break;
  }
  joints[0].updateWorldMatrix(true, true);
}
