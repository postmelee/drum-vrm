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
  root.updateMatrixWorld(true);
  return { root, bones };
}

// Forward is +Z. Arms start in a T pose. Drive humerus elevation,
// outward travel and swivel separately so elbow flexion is anatomical.
function swing(bones, n, s, pose, [reach, out, fold, swivel, hand = 0, sweep = 0]) {
  const raise = Math.min(1, Math.max(0, (Math.max(out, Math.abs(reach)) - 45) / 90));
  const shoulder = bones[n + 'Shoulder'];
  shoulder.quaternion
    .copy(Y(-s * (7 * Math.sin(reach * rad) + 0.15 * Math.max(0, -sweep))))
    .multiply(Z(s * (18 * raise - 4)));
  const q = Y(pose.yaw + s * sweep)
    .multiply(Z(pose.roll * 0.83))
    .multiply(X(0.59 * pose.lean - reach))
    .multiply(Z(s * out))
    .multiply(Y(-s * swivel))
    .multiply(Z(-s * 90));
  place(bones[n + 'UpperArm'], q);
  bones[n + 'LowerArm'].quaternion.copy(Y(-s * fold));
  bones[n + 'Hand'].quaternion.copy(Y(-s * hand)).multiply(X(s * (9 + fold * 0.28)));
}

// Pose the sole first. Positive pitch lifts the heel and pivots on the toe.
// During flat stance the ankle and the entire shoe stay fixed in world space.
function shoe([x, h, z, pitch, yaw, pole = 0]) {
  const q = Y(yaw).multiply(X(pitch));
  const pivot = vec(0, -0.095, pitch > 0 ? 0.195 : -0.078);
  const pos = vec(x, 0.095 + Math.max(0, h), z).add(
    pivot.clone().applyQuaternion(Y(yaw)).sub(pivot.applyQuaternion(q)),
  );
  return { pos, q, pole: yaw + pole, heel: h };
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
  const across = vec(1, 0, 0).applyQuaternion(Y(t.pole));
  const axis = across.addScaledVector(dir, -across.dot(dir) / (d * d)).normalize();
  const forward = axis.clone().cross(dir).normalize().negate();
  if (d < 0.1 || !Number.isFinite(d) || axis.lengthSq() < 0.9) throw Error('Degenerate leg target');
  const base = dir.setLength(Math.min(d, reach) * 0.5);
  const offset = forward.multiplyScalar(Math.sqrt(Math.max(0, 0.43 ** 2 - base.lengthSq())));
  place(thigh, segment(base.clone().add(offset), axis));
  place(shin, segment(base.clone().sub(offset), axis));
  place(foot, t.q);
  // In flight let the toes follow the tibia, without moving the ankle
  // target. Fade to the authored sole rotation before ground contact.
  if (t.heel > 0) {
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

export function applyPose({ root, bones: b }, p) {
  const [x, y, z, heading, tilt, bank] = p.hip;
  const { lean, roll, yaw } = p;
  const hipQ = Y(heading).multiply(Z(bank)).multiply(X(tilt));
  b.Hips.quaternion.copy(hipQ);
  const chestQ = Y(yaw).multiply(Z(roll)).multiply(X(lean));
  const bend = hipQ.clone().invert().multiply(chestQ);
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
    if (heel > 0.12) continue;
    const r2 = (a.x + x - pos.x) ** 2 + (a.z + z - pos.z) ** 2;
    const limit = pos.y - a.y + Math.sqrt(Math.max(0, reach * reach - r2));
    // Round only the last few millimetres approaching full extension.
    const diff = level - limit;
    level -= 0.5 * (diff + Math.sqrt(diff * diff + 0.000024));
  }
  b.Hips.position.set(x, level, z);
  let err = 0;
  for (const [i, [s, n]] of sides.entries()) {
    swing(b, n, s, p, p.arms[i]);
    err = Math.max(err, solveLeg(b, n, feet[i]));
  }
  root.updateMatrixWorld(true);
  return { err, level, feet };
}
