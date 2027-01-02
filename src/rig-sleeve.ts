import { MathUtils, Quaternion, Vector3 } from 'three';
import { solveBentChain } from './rig-humanoid';
import { freeTurn, rapidSweep } from './rig-wrist';
import { STICK_PROFILE } from './stick-geometry';
import type { BodyGeometry, Hit, RigProfile } from './types';

const smooth = MathUtils.smoothstep;
const shaftRadius = STICK_PROFILE.terminal.at(-1)![1];
const capSlope = Math.max(...STICK_PROFILE.terminal.slice(1).map(([s, r]) => r / s));
const rimWidth = Math.sqrt(1 - capSlope ** 2);
const fraction = (value: number) => MathUtils.clamp(value, 0, 1);
export interface Capsule { start: Vector3; line: Vector3; radius: number }

/** Closest vector from the second finite segment to the first. Capsules
 * can degenerate to a sphere for an older hand measurement. */
export function separation(a: Capsule, b: Capsule) {
  const d = a.start.clone().sub(b.start), u = a.line, v = b.line;
  const aa = u.lengthSq(), bb = v.lengthSq(), uv = u.dot(v), du = d.dot(u), dv = d.dot(v);
  const det = aa * bb - uv * uv;
  let s = det > 1e-14 ? fraction((uv * dv - bb * du) / det) : 0;
  const t = bb > 1e-12 ? fraction((uv * s + dv) / bb) : 0;
  s = aa > 1e-12 ? fraction((uv * t - du) / aa) : 0;
  return d.addScaledVector(u, s).addScaledVector(v, -t);
}

export function shaft(body: RigProfile, limb: number, tip: Vector3, grip: Quaternion): Capsule {
  const back = body.tipOffsets[limb][2] + STICK_PROFILE.buttLength;
  return { start: tip, line: new Vector3(0, 0, -back).applyQuaternion(grip), radius: shaftRadius };
}

export function hand(geometry: BodyGeometry, limb: number, wrist: Vector3, grip: Quaternion): Capsule {
  const capsule = geometry.handCapsules?.[limb];
  if (!capsule) {
    const center = new Vector3(...(geometry.handCenters?.[limb] ?? [0, 0, 0]));
    return { start: center.applyQuaternion(grip).add(wrist), line: new Vector3(), radius: geometry.handRadii[limb] };
  }
  const start = new Vector3(...capsule.start);
  const line = new Vector3(...capsule.end).sub(start).applyQuaternion(grip);
  return { start: start.applyQuaternion(grip).add(wrist), line, radius: capsule.radius };
}

/** Keep a separating plane between the complete shafts, including both
 * butts. Bound how far the rotating butt can travel toward the
 * opposite shaft along the initial separation normal. */
function planeRoom(a: Capsule, b: Capsule, swing: Quaternion) {
  const normal = separation(a, b);
  const gap = normal.length() - a.radius - b.radius;
  normal.normalize();
  const axis = new Vector3(swing.x, swing.y, swing.z);
  const theta = 2 * Math.atan2(axis.length(), swing.w);
  // The projection derivative is sinusoidal. Its most negative value
  // is bounded by the worse endpoint rate divided by cos(theta / 2).
  const tangent = axis.normalize().cross(a.line);
  const rate = Math.min(0, tangent.dot(normal), tangent.applyQuaternion(swing).dot(normal));
  const loss = -rate * theta / swing.w - Math.max(0, normal.dot(a.line));
  return { gap, loss: 1.25 * Math.max(0, loss), normal };
}

/** A rounded capsule at the stick tip can overlap the opposite
 * shaft even when the actual taper has room. Bound the gap for
 * the full swing along a fixed separating normal. */
function taperRoom(a: Capsule, b: Capsule, swing: Quaternion, normal: Vector3) {
  const length = a.line.length();
  const dir = a.line.clone().normalize();
  const end = dir.clone().applyQuaternion(swing);
  const axis = new Vector3(swing.x, swing.y, swing.z).normalize();
  // The projection of a rotating unit shaft has the form
  // c + u cos(t) + v sin(t). Over an arc shorter than pi, a minimum
  // inside the interval requires a negative then positive derivative.
  const tangent = normal.clone().cross(axis);
  const rate = tangent.dot(dir);
  let along = Math.min(normal.dot(dir), normal.dot(end));
  if (rate < 0 && tangent.dot(end) > 0) {
    const fixed = normal.dot(axis) * axis.dot(dir);
    along = fixed - Math.hypot(normal.dot(dir) - fixed, rate);
  }
  // Bound each lathe ring by its radius. All faces between successive
  // rings lie inside their convex hull. Keep the full opposing capsule.
  let extent = length * along - a.radius;
  for (const [station, radius] of STICK_PROFILE.terminal) extent = Math.min(extent, station * along - radius);
  return normal.dot(a.start.clone().sub(b.start)) - Math.max(0, normal.dot(b.line)) - b.radius + extent;
}

function turnRoom(a: Capsule, b: Capsule, swing: Quaternion, hits: readonly Hit[], limb: number, time: number) {
  const { gap, loss } = planeRoom(a, b, swing);
  if (gap >= loss) return 1;
  if (!rapidSweep(hits, limb, time, .20)) return loss ? fraction(gap / loss) : 1;
  // With overlapping capsules, a vanishing loss alone would switch
  // from a blocked turn to a full turn in one sample.
  const available = loss ? fraction(gap / loss) : 0;
  const end = { ...a, line: a.line.clone().applyQuaternion(swing) };
  const back = planeRoom(end, b, swing.clone().invert());
  const reverse = smooth(back.gap - back.loss, 0, shaftRadius);
  if (reverse === 1) return 1;
  // Near the tip, try the end normal and the normals from the first
  // rings up to the widest part of the bead. Each must clear the
  // entire moving stick and the full opposite capsule on its own.
  const reserve = .00065;
  let margin = taperRoom(a, b, swing, back.normal);
  for (let i = 1; i <= STICK_PROFILE.beadStation && margin < reserve; ++i) {
    const [station] = STICK_PROFILE.terminal[i];
    const center = a.start.clone().addScaledVector(a.line, station / a.line.length());
    const normal = separation({ start: center, line: new Vector3(), radius: 0 }, b).normalize();
    margin = Math.max(margin, taperRoom(a, b, swing, normal));
  }
  if (margin >= reserve) return 1;
  // When both sticks meet near an end, the closest normal to a
  // ring may point through the next one. Try the taper's supporting
  // cone at both ends of the turn as well.
  const nose = separation({ start: a.start, line: new Vector3(), radius: 0 }, b);
  for (const line of [a.line, end.line]) {
    if (margin >= reserve) break;
    const dir = line.clone().normalize();
    const normal = nose.clone().addScaledVector(dir, -nose.dot(dir)).setLength(rimWidth).addScaledVector(dir, capSlope);
    margin = Math.max(margin, taperRoom(a, b, swing, normal));
  }
  return Math.max(available, reverse, smooth(margin, 0, reserve));
}

function room(before: Capsule, after: Capsule, obstacle: Capsule) {
  const next = separation(after, obstacle).length() - after.radius - obstacle.radius;
  if (next >= .006) return 1;
  const gap = separation(before, obstacle).length() - before.radius - obstacle.radius;
  const loss = gap - next;
  if (loss <= 0) return 1;
  return 1 - smooth(loss, 0, .00065) * (1 - fraction((gap - .001) / (loss + .002)));
}

/** Nearest section of the sleeve in the moving chest's horizontal
 * ellipse. Return its outward normal with a first-order distance in
 * metres. Let the pressure die away above and below the measured box. */
function sleevePressure(g: BodyGeometry, limb: number, center: Vector3, inverse: Quaternion,
  elbow: Vector3, wrist: Vector3) {
  const [x, y, z] = g.torso.halfExtents, r = g.armRadii[limb][1];
  if (r <= 0) return;
  const scale = new Vector3(1 / (x + r), 0, 1 / (z + r));
  const local = elbow.clone().sub(center).applyQuaternion(inverse);
  const forearm = wrist.clone().sub(elbow).applyQuaternion(inverse);
  const line = forearm.clone().multiply(scale);
  const t = fraction(-local.clone().multiply(scale).dot(line) / Math.max(1e-9, line.lengthSq()));
  const normal = local.addScaledVector(forearm, t), height = Math.abs(normal.y);
  normal.multiply(scale);
  const radius = normal.length();
  // A wider cuff can sweep back across the jacket even when the
  // forearm axis already clears it. Bound the reserve for a flared sleeve.
  const flare = Math.max(0, r - g.armRadii[limb][0]);
  const clearance = .024 + Math.min(.012, flare) * smooth(t, .36, .70);
  if (radius >= 1 + clearance / Math.min(x + r, z + r) || height >= y + r || radius < 1e-8) return;
  normal.multiply(scale);
  const depth = clearance + (1 - radius) * radius / normal.length();
  if (depth <= 0) return;
  // At the centre the escape normal is undefined. Fade both the
  // correction and its slope before it reverses under a folded arm.
  // Near the wrist, release pressure closer to the centre so it does
  // not fall away twice as the wrist approaches its next strike.
  const width = .35 - .18 * smooth(t, .7, 1);
  const weight = smooth(radius, 0, width) * (1 - smooth(height, y, y + r));
  return { normal: normal.normalize(), depth, weight };
}

function handDirection(body: RigProfile, limb: number, grip: Quaternion) {
  return new Vector3(...body.handFrames![limb].forearm)
    .applyQuaternion(new Quaternion(...body.contactRotations[limb]).invert()).applyQuaternion(grip);
}

/** Share the same smooth transition for both the passing stroke and
 * the swivel of a sleeve that projects beyond the wrist. */
export function cuffWeight(body: RigProfile, limb: number, extensions?: readonly [number, number]) {
  return smooth((extensions?.[limb] ?? 0) / body.lengths[limb][1], .45, 1);
}

/** If elbow swivel alone ran out of room, let the wrist travel on a
 * sphere around the existing tip. Keep both arm lengths and the shoulder
 * fixed. Apply in a fixed order so each turn sees the other full shaft. */
export function easeSleeves(pose: Float32Array, body: RigProfile, torso: Quaternion,
  hits: readonly Hit[], spans: readonly [number, number][], time: number, freedom: number,
  cuffExtensions?: readonly [number, number]) {
  const g = body.bodyGeometry;
  if (!body.torsoPivot || !body.handFrames || !g || !hits.length || !freedom) return;
  const pivot = new Vector3(...body.torsoPivot);
  const center = new Vector3(...g.torso.center).sub(pivot).applyQuaternion(torso).add(pivot)
    .add(new Vector3().fromArray(pose, 48)).sub(new Vector3(...body.pelvis));
  const inverse = torso.clone().invert();
  const finish = smooth(time - hits[hits.length - 1].time, .08, .32);
  for (const limb of [0, 1]) {
    const [start, end] = spans[limb];
    if (time <= start || start === end) continue;
    const i = limb * 12, q = 57 + 4 * limb;
    const elbow = new Vector3().fromArray(pose, i + 3), wrist = new Vector3().fromArray(pose, i + 6);
    const pressure = sleevePressure(g, limb, center, inverse, elbow, wrist);
    if (!pressure) continue;
    const root = new Vector3().fromArray(pose, i), grip = new Quaternion().fromArray(pose, q);
    const lengths = body.lengths[limb], reach = lengths[0] + lengths[1], extension = wrist.distanceTo(root);
    const flex = wrist.clone().sub(elbow).angleTo(handDirection(body, limb, grip));
    const lateral = (limb ? 1 : -1) * (wrist.x - root.x) / reach;
    const rest = (1 - finish) * freeTurn(hits, limb, time, .36, .60);
    const weight = freedom * (1 - smooth(lateral, .28, .35)) * pressure.weight
      * freeTurn(hits, limb, time, .010, .034) * (1 - rest)
      * (1 - smooth(flex, .53, .86)) * (1 - smooth(extension / reach, .73 + .11 * finish, .91 + .06 * finish));
    if (!weight) continue;
    // Bound displacement by both reach limits, even at a tight fold.
    const limit = Math.min(.075, .98 * reach - extension, extension - Math.abs(lengths[0] - lengths[1]) - .01);
    if (limit <= 0) continue;
    const { depth, normal } = pressure;
    const push = weight * limit * Math.tanh(1.24 * depth * depth / (limit * Math.hypot(depth, .014)));
    const offset = normal.applyQuaternion(torso).multiplyScalar(push);
    // At the end of the phrase let a low crossed wrist settle nearer
    // chest height. Fade this extra freedom in with the measured deficit.
    const closing = finish * smooth(-lateral, .04, .24) * smooth((root.y - wrist.y) / reach, .18, .40);
    offset.y += .085 * weight * reach * closing * smooth(depth, .001, .008);
    const tip = new Vector3().fromArray(pose, i + 9), back = wrist.clone().sub(tip);
    if (back.length() <= 2 * offset.length()) continue;
    const aim = back.clone().add(offset).normalize();
    const swing = new Quaternion().setFromUnitVectors(back.clone().normalize(), aim);
    const other = 1 - limb, j = 12 * other;
    const otherGrip = new Quaternion().fromArray(pose, 57 + 4 * other);
    const otherWrist = new Vector3().fromArray(pose, j + 6), otherTip = new Vector3().fromArray(pose, j + 9);
    const stick = shaft(body, limb, tip, grip), opposite = shaft(body, other, otherTip, otherGrip);
    const nextGrip = grip.clone().premultiply(swing), goal = back.clone().applyQuaternion(swing).add(tip);
    const palm = hand(g, limb, wrist, grip), nextPalm = hand(g, limb, goal, nextGrip);
    const otherPalm = hand(g, other, otherWrist, otherGrip);
    // Keep both the measured hand and the conservative wrist-to-tip
    // reach clear as the wrist turns around the fixed tip.
    const reachLine = (a: Vector3, b: Vector3) => ({ start: a, line: b.clone().sub(a), radius: shaftRadius });
    const strength = Math.min(turnRoom(stick, opposite, swing, hits, limb, time),
      room(palm, nextPalm, opposite), room(palm, nextPalm, otherPalm),
      room(stick, shaft(body, limb, tip, nextGrip), otherPalm),
      room(palm, nextPalm, reachLine(otherWrist, otherTip)),
      room(reachLine(wrist, tip), reachLine(goal, tip), otherPalm));
    if (!strength) continue;
    if (strength < 1) swing.slerp(new Quaternion(), 1 - strength);
    const endPoint = back.applyQuaternion(swing).add(tip);
    const span = endPoint.distanceTo(root);
    if (span >= reach - 1e-6 || span <= Math.abs(lengths[0] - lengths[1]) + 1e-6) continue;
    const bend = elbow.sub(root).addScaledVector(offset, 1.35 * strength);
    solveBentChain(root, endPoint, lengths, bend).toArray(pose, i + 3);
    endPoint.toArray(pose, i + 6);
    grip.premultiply(swing).toArray(pose, q);
  }
  for (const limb of [0, 1]) {
    swivelSleeve(pose, body, center, inverse, limb, freedom, cuffWeight(body, limb, cuffExtensions));
  }
}

/** A full upper sleeve can still catch the side of the chest after the
 * forearm clears. Test 65% of the way down the upper arm, away
 * from the shared armpit seam. Swivel about the shoulder-wrist line. */
function swivelSleeve(pose: Float32Array, body: RigProfile, center: Vector3, inverse: Quaternion,
  limb: number, freedom: number, overhang: number) {
  const g = body.bodyGeometry!, radius = Math.max(...g.armRadii[limb]);
  const [x, y, z] = g.torso.halfExtents;
  if (radius <= 0) return;
  const i = 12 * limb;
  const root = new Vector3().fromArray(pose, i), elbow = new Vector3().fromArray(pose, i + 3);
  const wrist = new Vector3().fromArray(pose, i + 6);
  const scale = new Vector3(1 / (x + radius), .60 / (y + radius), 1 / (z + radius));
  const sample = root.clone().lerp(elbow, .65).sub(center).applyQuaternion(inverse).multiply(scale);
  const distance = sample.length(), overlap = Math.max(0, 1.01 - distance);
  if (!overlap && !overhang) return;
  const axis = wrist.clone().sub(root).normalize(), arm = elbow.clone().sub(root);
  const tangent = axis.clone().cross(arm);
  const [upper, lower] = body.lengths[limb], reach = upper + lower;
  const vertical = tangent.y / upper;
  const slope = tangent.applyQuaternion(inverse).dot(sample.multiply(scale).normalize());
  const flex = wrist.clone().sub(elbow).angleTo(handDirection(body, limb, new Quaternion().fromArray(pose, 57 + 4 * limb)));

  // A low wrist already outside the shoulder has little room beside a
  // cymbal. Allow more turn for a folded arm with the elbow tucked back.
  const lateral = (limb ? 1 : -1) * (wrist.x - root.x) / reach;
  const close = 1 - smooth(distance, .915, .962);
  const tucked = 1 - smooth(distance, .80, .885);
  const room = 1 - smooth(lateral, .14 + .117 * close, .343) * (1 - .72 * tucked);
  const weight = freedom * room * smooth(-arm.y / upper, .015, .24)
    * (1 - smooth(flex, .58, .98)) * smooth(Math.abs(slope), .004, .036);
  let angle = Math.sign(slope) * weight * .36 * Math.tanh(8 * overlap * overlap / Math.hypot(.035, overlap));
  if (overhang) {
    // Cloth past a fixed wrist swings opposite to the elbow. Lower the
    // elbow on the crossing arm to lift its cuff over the other hand.
    const other = new Vector3().fromArray(pose, 12 * (1 - limb) + 6);
    const across = smooth(-lateral, -.18, .34);
    const near = 1 - smooth(wrist.distanceTo(other) / reach, .74, 1.32);
    const open = 1 - smooth(flex, .58, 1.00);
    const h = (wrist.y - other.y) / reach;
    const above = smooth(h, -.36, .02) * (1 - smooth(h, .24, .68));
    const gate = freedom * across * near * open * above * smooth(Math.abs(vertical), .10, .32);
    const depth = sleevePressure(g, limb, center, inverse, elbow, wrist)?.depth ?? 0;
    const lift = -Math.sign(vertical) * (.38 - .14 * smooth(depth, 0, .030)) * gate;
    angle = (1 - overhang) * angle + overhang * lift;
  }
  if (angle) arm.applyAxisAngle(axis, angle).add(root).toArray(pose, i + 3);
}
