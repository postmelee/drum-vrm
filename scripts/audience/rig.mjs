import { Bone, Euler, Group, Matrix4, Quaternion, Vector3 } from 'three';

const rad = Math.PI / 180;
export const vec = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
const angle = axis => deg => new Quaternion().setFromAxisAngle(axis, deg * rad);
const X = angle(vec(1, 0, 0)),
  Y = angle(vec(0, 1, 0)),
  Z = angle(vec(0, 0, 1));
const world = b => b.getWorldPosition(vec());
const rotation = b => b.getWorldQuaternion(new Quaternion());
const place = (bone, q) => bone.quaternion.copy(rotation(bone.parent).invert().multiply(q).normalize());
const sides = [
  [1, 'Left'],
  [-1, 'Right'],
];

export function makeRig() {
  const root = new Group(),
    bones = {};
  root.name = 'Floor';
  function joint(parent, name, x, y, z = 0) {
    const bone = (bones[name] = new Bone());
    bone.name = name;
    bone.position.set(x, y, z);
    (bones[parent] || root).add(bone);
  }
  joint(null, 'Hips', 0, 0.955);
  joint('Hips', 'Spine', 0, 0.105);
  joint('Spine', 'Chest', 0, 0.15);
  joint('Chest', 'UpperChest', 0, 0.145);
  joint('UpperChest', 'Neck', 0, 0.14);
  joint('Neck', 'Head', 0, 0.07);
  for (const [s, n] of sides) {
    joint('UpperChest', n + 'Shoulder', s * 0.072, 0.075);
    joint(n + 'Shoulder', n + 'UpperArm', s * 0.118, 0);
    joint(n + 'UpperArm', n + 'LowerArm', s * 0.305, 0);
    joint(n + 'LowerArm', n + 'Hand', s * 0.26, 0);
    joint('Hips', n + 'UpperLeg', s * 0.101, 0);
    joint(n + 'UpperLeg', n + 'LowerLeg', 0, -0.43);
    joint(n + 'LowerLeg', n + 'Foot', 0, -0.43);
    joint(n + 'Foot', n + 'Toes', 0, -0.05, 0.135);
  }
  // Preserve the body joint indices. Paired finger chains uncurl before
  // the hand bears weight, the thumb folds across them after release.
  for (const [s, n] of sides) {
    joint(n + 'Hand', n + 'Grip', s * 0.078, 0);
    joint(n + 'Grip', n + 'Tips', s * 0.036, -0.001);
    joint(n + 'Hand', n + 'Thumb', s * 0.032, -0.009, 0.035);
  }
  root.updateMatrixWorld(true);
  return { root, bones };
}

// Forward is +Z. Arms start in a T pose. Drive humerus elevation,
// outward travel and swivel separately so elbow flexion is anatomical.
function swing(bones, n, s, pose, [reach, out, fold, swivel, hand = 0, sweep = 0], basis) {
  const raise = Math.min(1, Math.max(0, (Math.max(out, Math.abs(reach)) - 45) / 90));
  const shoulder = bones[n + 'Shoulder'];
  shoulder.quaternion
    .copy(Y(-s * (7 * Math.sin(reach * rad) + 0.15 * Math.max(0, -sweep))))
    .multiply(Z(s * (18 * raise - 4)));
  const shrug=pose.shoulders?.[s===1?0:1];
  if(shrug) shoulder.quaternion.multiply(Y(s*shrug[0])).multiply(Z(s*shrug[1]));
  const q = Y(pose.yaw + s * sweep)
    .multiply(Z(pose.roll * 0.83))
    .multiply(X(0.59 * pose.lean - reach))
    .multiply(Z(s * out))
    .multiply(Y(-s * swivel))
    .multiply(Z(-s * 90));
  if (basis) q.premultiply(basis);
  place(bones[n + 'UpperArm'], q);
  bones[n + 'LowerArm'].quaternion.copy(Y(-s * fold));
  bones[n + 'Hand'].quaternion.copy(Y(-s * hand)).multiply(X(s * (9 + fold * 0.28)));
}

// Pose the sole first. Positive pitch lifts the heel and pivots on the toe.
// During flat stance the ankle and the entire shoe stay fixed in world space.
function shoe([x, h, z, pitch, yaw, pole = 0, elevation]) {
  const q = Y(yaw).multiply(X(pitch));
  const pivot = vec(0, -0.095, pitch > 0 ? 0.195 : -0.078);
  const pos = vec(x, 0.095 + Math.max(0, h), z).add(
    pivot.clone().applyQuaternion(Y(yaw)).sub(pivot.applyQuaternion(q)),
  );
  return { pos, q, pole: yaw + pole, elevation, heel: h };
}

// Rest femur and shin point down. Keep +Z as the front of the knee.
function segment(d, normal) {
  const y = d.clone().normalize().negate();
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(normal, y, normal.clone().cross(y)));
}
const reach = 0.858;
function solveLeg(b, n, t) {
  const thigh = b[n + 'UpperLeg'],
    shin = b[n + 'LowerLeg'],
    foot = b[n + 'Foot'];
  const dir = t.pos.clone().sub(world(thigh));
  const d = dir.length();
  // Resolve the pole in the sagittal plane even when the boot passes
  // hip height. No division by the forward projection near a high kick.
  const across = vec(1, 0, 0);
  // A lifted leg can rotate its knee plane independently of the boot.
  // Apply the tilt in local space before the unwrapped world heading.
  if (t.elevation) across.applyQuaternion(Z(t.elevation));
  across.applyQuaternion(Y(t.pole));
  const axis = across.addScaledVector(dir, -across.dot(dir) / (d * d));
  if (t.elevation !== undefined) {
    // During a side kick the shin may pass through the pelvis' lateral
    // axis. Carry the bend plane by the shortest arc from a standing leg
    // before trusting its projection, which changes sign at this point.
    const transport = new Quaternion().setFromUnitVectors(vec(0, -1, 0), dir.clone().normalize());
    const carried = vec(1, 0, 0).applyQuaternion(Y(t.pole)).applyQuaternion(transport);
    const w = Math.min(1, Math.max(0, (axis.dot(carried) - 0.17) / 0.59));
    // Straight, lifted legs provide little evidence about the bend plane.
    // Keep the knee and shoe moving together through the top of a kick.
    const straight = Math.min(1, Math.max(0, (d - 0.658) / 0.168));
    const high = Math.min(1, Math.max(0, (t.heel - 0.31) / 0.47));
    const confidence = 1 - 0.89 * straight * straight * (3 - 2 * straight) * high * high * (3 - 2 * high);
    axis.lerp(carried, 1 - w * w * (3 - 2 * w) * confidence);
  }
  axis.normalize();
  const forward = axis.clone().cross(dir).normalize().negate();
  if (d < 0.1 || !Number.isFinite(d) || axis.lengthSq() < 0.9) throw Error('Degenerate leg target');
  const base = dir.setLength(Math.min(d, reach) * 0.5);
  const offset = forward.multiplyScalar(Math.sqrt(Math.max(0, 0.43 ** 2 - base.lengthSq())));
  place(thigh, segment(base.clone().add(offset), axis));
  place(shin, segment(base.clone().sub(offset), axis));
  place(foot, t.q);
  // In flight let the toes follow the tibia, without moving the ankle
  // target. Fade to the authored sole rotation before ground contact.
  if (t.heel > 0 && t.elevation !== undefined) {
    // A measured knee can face well across the dancer during a wheel kick.
    // Clamping YXZ Euler yaw there flips the foot at the branch cut.
    // Instead let the foot follow the shin, gradually extending the toes.
    const target = X(6 + 21 * Math.min(1, t.heel / 0.25));
    const q = foot.quaternion;
    const delta = q.angleTo(target);
    const room = t.heel / (0.226 * Math.max(1e-6, delta));
    const h = Math.min(1, t.heel / 0.123);
    q.slerp(target, Math.min(room, h * h * (3 - 2 * h)));
  } else if (t.heel > 0) {
    const e = new Euler().setFromQuaternion(foot.quaternion, 'YXZ');
    e.x = rad * Math.max(-20, Math.min(37, e.x / rad));
    e.z = rad * Math.max(-12, Math.min(12, e.z / rad));
    e.y = rad * Math.max(-17, Math.min(17, e.y / rad));
    const h = Math.min(1, t.heel / 0.092);
    // On a long lateral step the tibia can point down before the toe
    // clears the floor. Limit the follow-through by the swept shoe radius.
    const follow = new Quaternion().setFromEuler(e);
    const angle = foot.quaternion.angleTo(follow);
    const room = t.heel / (0.226 * Math.max(1e-6, angle));
    foot.quaternion.slerp(follow, Math.min(room, h * h * (3 - 2 * h)));
  }
  return world(foot).distanceTo(t.pos);
}

function reachHand(b, n, s, anchor, weight) {
  const upper = b[n + 'UpperArm'],
    forearm = b[n + 'LowerArm'],
    hand = b[n + 'Hand'];
  const origin = world(upper);
  const goal = world(hand).lerp(anchor, weight).sub(origin);
  const a = forearm.position.length(),
    c = hand.position.length();
  goal.setLength(Math.max(0.129 * weight, Math.min(a + c - 0.007 * weight, goal.length())));
  const fold = Math.acos(Math.max(-1, Math.min(1, (goal.lengthSq() - a * a - c * c) / (2 * a * c))));
  forearm.quaternion.copy(Y((-s * fold) / rad));
  const from = world(hand).sub(origin).normalize();
  const turn = new Quaternion().setFromUnitVectors(from, goal.normalize());
  place(upper, turn.multiply(rotation(upper)));
}

// A short supporting hand can arrest a wheel kick. Lower the pelvis until
// the wrist target is reachable, then flex the elbow and swing the shoulder
// by the shortest rotation. Both original segment lengths stay unchanged.
function supportHand(b, p, level) {
  const { side, weight, x, z } = p.support;
  const [s, n] = sides[side];
  swing(b, n, s, p, p.arms[side]);
  const upper = b[n + 'UpperArm'],
    hand = b[n + 'Hand'];
  const anchor = vec(x, 0.125, z);
  const shoulder = world(upper);
  const distance = (shoulder.x - x) ** 2 + (shoulder.z - z) ** 2;
  const lower = Math.min(
    level - 0.49,
    Math.max(0, shoulder.y - anchor.y - Math.sqrt(Math.max(0.018, 0.544 ** 2 - distance))),
  );
  b.Hips.position.y = level -= weight * lower;
  reachHand(b, n, s, anchor, weight);
  const down = Y(p.yaw).multiply(Z(-s * 90));
  place(hand, rotation(hand).slerp(down, weight));
  return level;
}

// The pole sits down and out from the ribs. Construct the upper-arm
// frame with its +Z axis in the flexion plane, then close the elbow
// about local Y. The wrist can follow a cloth tangent independently.
function pressPalm(b, n, s, palm) {
  const { weight: k, target, lock } = palm;
  if (!target || !k) return;
  const upper = b[n + 'UpperArm'],
    elbow = b[n + 'LowerArm'],
    hand = b[n + 'Hand'];
  // Raise the palm in a compact guard first. Only then open the
  // elbow towards the moving patch. Following its normal all the
  // way out can flip an elbow behind the shoulder on a glancing hit.
  const ready = new Quaternion().setFromRotationMatrix(
    new Matrix4().makeBasis(vec(0, s, 0), vec(0, 0, -1), vec(-s, 0, 0)),
  );
  const orientation = Y(-s * 13)
    .multiply(ready)
    .slerp(palm.orientation, lock);
  const axis = palm.gather ? vec(palm.gather[0] * s, palm.gather[1], palm.gather[2]) : vec(-0.031 * s, -0.152, 0.142);
  if (palm.route && lock < 1) {
    axis.applyQuaternion(X(-palm.route[0]));
    if (palm.route[2]) axis.x -= s * palm.route[2];
  }
  axis.lerp(target.clone().sub(world(upper)), lock);
  const normal = vec(0, 1, 0).applyQuaternion(palm.orientation);
  if(palm.drop)axis.y-=palm.drop;
  axis.addScaledVector(normal, (palm.gather ? 0.149 : 0.166) * lock * (1 - lock));
  const a = elbow.position.length(),
    c = hand.position.length();
  const distance = Math.max(0.136, Math.min(a + c - 0.004, axis.length()));
  axis.normalize();
  const pole = vec(s * 0.43, -1, -0.25).addScaledVector(vec(s, 0, 0).applyQuaternion(orientation), -0.38);
  pole.addScaledVector(axis, -pole.dot(axis)).normalize();
  const bendAngle = (palm.swivel ?? 0) * lock + (palm.route?.[1] ?? 0) * (1 - lock);
  if (bendAngle) pole.applyAxisAngle(axis, s * bendAngle * rad);
  const along = (a * a - c * c + distance * distance) / (2 * distance);
  const bend = Math.sqrt(Math.max(0, a * a - along * along));
  const x = axis.clone().multiplyScalar(along).addScaledVector(pole, bend).normalize().multiplyScalar(s);
  const y = axis.clone().cross(x).normalize();
  const z = x.clone().cross(y);
  const reach = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, z));
  const delta = rotation(upper.parent).invert().multiply(reach);
  const fold = Math.acos((distance * distance - a * a - c * c) / (2 * a * c));
  const hinge = Y((-s * fold) / rad);
  const wrist = reach.multiply(hinge).invert().multiply(orientation);
  upper.quaternion.slerp(delta, k);
  elbow.quaternion.slerp(hinge, k);
  hand.quaternion.slerp(wrist, k);
  if (lock < 1) {
    const armAxis = vec(1,0,0);
    const direction = armAxis.clone().applyQuaternion(hand.quaternion);
    const angle = armAxis.angleTo(direction);
    // Preserve hand roll while easing wrist extension below 85 degrees
    // in the interval between the released palm and the relaxed hand.
    if(angle > 82*rad){
      const limit=82*rad+2.8*rad*Math.tanh((angle/rad-82)/2.8);
      hand.quaternion.premultiply(new Quaternion().setFromUnitVectors(direction,armAxis).slerp(new Quaternion(),limit/angle));
    }
  }
}

export function applyPose({ root, bones: b }, p) {
  const [x, y, z, heading, tilt, bank] = p.hip;
  const { lean, roll, yaw } = p;
  const hipQ = Y(heading).multiply(Z(bank)).multiply(X(tilt));
  b.Hips.quaternion.copy(hipQ);
  const chestQ = Y(yaw).multiply(Z(roll)).multiply(X(lean));
  // A separately loaded upper layer already describes the spine relative to the hips.
  const bend = p.upperLocal ? chestQ : hipQ.clone().invert().multiply(chestQ);
  for (const [name, share] of [
    ['Spine', 0.39],
    ['Chest', 0.36],
    ['UpperChest', 0.25],
  ])
    b[name].quaternion.identity().slerp(bend, share);
  const [headPitch, headYaw, headRoll] = p.head;
  const look = chestQ
    .clone()
    .invert()
    .multiply(Y(headYaw).multiply(Z(headRoll)).multiply(X(headPitch)));
  b.Neck.quaternion.identity().slerp(look, 0.45);
  b.Head.quaternion.identity().slerp(look, 0.55);
  const feet = p.feet.map(shoe);
  let level = y;
  for (const [i, [, n]] of sides.entries()) {
    const a = b[n + 'UpperLeg'].position.clone().applyQuaternion(hipQ);
    const { pos, heel } = feet[i];
    // A long running stride can still limit reach in the middle of the
    // swing. Exclude only an ankle already above its hip. Lowering the
    // pelvis would move that target farther away.
    if (heel > 0 && pos.y >= level + a.y) continue;
    const r2 = (a.x + x - pos.x) ** 2 + (a.z + z - pos.z) ** 2;
    const limit = pos.y - a.y + Math.sqrt(Math.max(0, reach * reach - r2));
    // Bend a running knee before the leg locks. Preserve the measured
    // turn and quiet standing heights, where the exact ankle is already
    // comfortably in range.
    const softness = feet[i].elevation === undefined ? Math.min(1, Math.max(0, (r2 - 0.026) / 0.108)) : 0;
    const diff = level - limit + 0.014 * softness;
    level -= 0.5 * (diff + Math.sqrt(diff * diff + 0.000024 + 0.00184 * softness));
  }
  b.Hips.position.set(x, level, z);
  if (p.support) level = supportHand(b, p, level);
  let err = 0;
  for (const [i, [s, n]] of sides.entries()) {
    if (p.support?.side !== i) swing(b, n, s, p, p.arms[i], p.upperLocal ? hipQ : undefined);
    if (p.push?.side === i && !p.support) {
      const { x, y, z, weight } = p.push;
      reachHand(b, n, s, vec(x, y, z), weight);
    }
    if (p.palms?.[i] && !p.support) pressPalm(b, n, s, p.palms[i]);
    const curl = 1 - (p.palms?.[i]?.open ?? 0);
    b[n + 'Grip'].quaternion.copy(Z(-s * 53 * curl));
    b[n + 'Tips'].quaternion.copy(Z(-s * 89 * curl));
    b[n + 'Thumb'].quaternion.copy(Z(-s * 29 * curl)).multiply(Y(s * 16 * curl));
    err = Math.max(err, solveLeg(b, n, feet[i]));
  }
  root.updateMatrixWorld(true);
  return { err, level, feet };
}
