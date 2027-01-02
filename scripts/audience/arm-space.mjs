import { Matrix4, Quaternion, Vector3 } from 'three';
import { clearance as clothGap } from './cloth-envelope.mjs';
import { applyPose, makeRig } from './rig.mjs';
import { ease } from '../../src/band/model.ts';

const { sin, cos, sqrt, hypot, tanh, atan2, abs, min, max } = Math;

// Measure the ribcage, sleeve and forearm on the dressed T pose. A thick
// cuff can continue past a slim upper arm. The rig itself remains intact.
function allowance({ mesh, bones }) {
  const points = mesh.geometry.attributes.position;
  const shoulder = bones.LeftUpperArm.matrixWorld.elements;
  const length = bones.LeftLowerArm.position.length();
  let ribs = 0,
    sleeve = 0,
    forearm = 0;
  for (let i = 0; i < points.count; i++) {
    const x = abs(points.getX(i)),
      y = shoulder[13] - points.getY(i);
    const u = (x - shoulder[12]) / length;
    if (y > length * 0.45 && y < length * 0.88) ribs = max(ribs, x);
    if (u >= 0.44 && u <= 0.79) sleeve = max(sleeve, abs(y));
    if (u >= 1.11 && u < 1.58) forearm = max(forearm, abs(y), abs(points.getZ(i)));
  }
  return max(0.234, ribs + max(0.825 * sleeve, 1.17 * forearm) + 0.013);
}

export function shirtRadii(people, dress) {
  const gear = new Map();
  return people.map(p => {
    if (!gear.has(p.style)) gear.set(p.style, allowance(dress(p.style)));
    return gear.get(p.style);
  });
}

const sideNames = ['Left', 'Right'];
export function sampler() {
  const rig = makeRig(),
    place = new Matrix4(),
    size = new Vector3();
  const joint = name => new Vector3().setFromMatrixPosition(rig.bones[name].matrixWorld).applyMatrix4(place);
  return ({ pose, mark }, scale) => {
    applyPose(rig, pose);
    place.makeRotationY(mark.yaw).scale(size.setScalar(scale)).setPosition(mark.x, 0, mark.z);
    const hips = joint('Hips'),
      chest = joint('UpperChest');
    const body = [];
    const arms = sideNames.map(side => {
      const a = joint(side + 'UpperArm'),
        b = joint(side + 'LowerArm');
      const h = joint(side + 'Hand'),
        g = joint(side + 'Grip');
      const leg = joint(side + 'UpperLeg');
      body.push([hips.clone().lerp(leg, 0.64), chest.clone().lerp(a, 0.34), 0.15 * scale]);
      body.push([leg, joint(side + 'LowerLeg'), 0.107 * scale]);
      body.push([a, b, 0.082 * scale], [b, g, 0.055 * scale]);
      return [a.clone().lerp(b, 0.616), b, b.clone().lerp(h, 0.5), h, g];
    });
    const matrix = rig.bones.UpperChest.matrixWorld;
    const toChest = new Matrix4().multiplyMatrices(place, matrix).invert();
    return { arms, body, head: joint('Head'), scale, toChest, pose, mark };
  };
}

function distance(p, a, b) {
  const x = p.x - a.x,
    y = p.y - a.y,
    z = p.z - a.z;
  const dx = b.x - a.x,
    dy = b.y - a.y,
    dz = b.z - a.z;
  const dot = x * dx + y * dy + z * dz;
  const u = max(0, min(1, dot / max(1e-9, dx * dx + dy * dy + dz * dz)));
  return (x - u * dx) ** 2 + (y - u * dy) ** 2 + (z - u * dz) ** 2;
}

const sizes = [0.081, 0.062, 0.054, 0.044, 0.05];
const rad = Math.PI / 180;
const X = new Vector3(1, 0, 0),
  Z = new Vector3(0, 0, 1);

// Test the sleeve hem, elbow, forearm, wrist and knuckles. When checking
// one's own shirt the humerus uses an elliptical section in chest space.
export function clearance(arm, scale, body, own = false, gap = 0.07) {
  for (let i = own ? 1 : 0; i < arm.length; i++) {
    const p = arm[i],
      s = sizes[i] * scale;
    for (let j = 0; j < body.length; j++) {
      if (own && j % 4 >= 2) continue;
      const [a, b, r] = body[j];
      const d = distance(p, a, b);
      if (d < (gap + r + s) ** 2) gap = min(gap, sqrt(d) - r - s);
    }
  }
  return gap;
}

export function shirt(arm, raw, radius) {
  const p = arm[0].clone().applyMatrix4(raw.toChest);
  const hem = radius - hypot(p.x, 1.34 * p.z);
  const cloth = -clearance(arm, raw.scale, raw.body, true) / raw.scale;
  const cuff = arm[4].clone().applyMatrix4(raw.toChest);
  const between = 0.053 - abs(cuff.x);
  return { p, hem, cloth, cuff: max(0, between), loss: max(0, hem) ** 2 + max(0, cloth) ** 2 };
}

// Use measured rib clearance to set the scale of this gesture. Offer a
// lateral elbow roll, a shoulder-led reach, a shorter counter-swing and
// a raised guard. Aim the folded arm back at the original wrist.
export function offers(arm, shape, idleCap = 0) {
  const [, out, fold, swivel] = arm;
  const gain = ease((-shape.p.y + 0.084) / 0.088) * ease((55 - out) / 17);
  if (gain < 0.01 || shape.loss < 0.000004) return;
  const low = ease((shape.cloth + 0.002) / 0.046);
  const lift = min(idleCap || 26, max(low * 16, (shape.hem + 0.005) * 320)) * gain;
  if (lift < 0.5) return;
  const b = out * rad,
    f = fold * rad,
    t = swivel * rad;
  const upper = new Vector3(sin(b), -cos(b), 0);
  const normal = new Vector3(-cos(b) * sin(t), -sin(b) * sin(t), cos(t));
  const wrist = upper.multiplyScalar(0.305 + 0.26 * cos(f)).addScaledVector(normal, 0.26 * sin(f));
  const flex = idleCap ? 0.36 + 0.64 * ease((fold - 8) / 16) : ease((fold - 11) / 24);
  const room = flex * ease((63 - abs(swivel)) / 22);
  function bend(pitch, open, lead, clear, twist) {
    const goal = wrist.clone();
    goal.x += clear * low;
    goal.z += 0.043 * low - 0.002 * lead;
    goal.y += 0.028 * low;
    goal.applyAxisAngle(X, pitch * rad).applyAxisAngle(Z, -(out + open) * rad);
    goal.y += 0.305;
    goal.normalize();
    const k = room * ease(goal.z / 0.24);
    const elbow = Math.acos(max(-1, min(1, -goal.y))) / rad;
    const turn = atan2(-goal.x, goal.z) / rad;
    const roll = 37 * tanh((turn - swivel) / 37) * k * twist;
    return [pitch, open, 25 * tanh((elbow - fold) / 25) * k + 6 * low * (1 - k), roll, -lead];
  }
  const lateral = bend(lift * 0.48, lift, 0, idleCap ? 0.032 : 0.088, 1);
  if (idleCap) return [lateral];
  const reachIn = min(30, max(0, (0.139 - shape.p.z) * 222)) * ease(lift / 13);
  return [
    lateral,
    bend(reachIn, lift * 0.4, reachIn * 0.47, 0.09, 0.89),
    bend(-0.68 * lift, lift * 1.07, -lift * 0.5, 0.055, 0.95),
    bend(lift * 0.67, lift * 0.75, lift * 0.46, 0.03, 1.04),
    [lift * 0.33, lift, low * 8, lift * (1 - low) * 1.42 * room, 0],
  ];
}

export function face(arm, scale, other) {
  return distance(other.head, arm[1], arm[4]) < (0.131 * (scale + other.scale)) ** 2;
}

export function move(frame, moves = []) {
  const pose = { ...frame.pose, arms: frame.pose.arms.map(a => a.slice()) };
  for (const [side, v] of moves.entries()) {
    if (!v) continue;
    for (let j = 0; j < 4; j++) pose.arms[side][j] += v[j];
    if (v[4]) (pose.shoulders ??= [])[side] = [v[4], 0];
  }
  return { pose, mark: frame.mark };
}

const Y = new Vector3(0, 1, 0);
const rotation = (axis, degrees) => new Quaternion().setFromAxisAngle(axis, degrees * rad);
const clamp = (v, lo, hi) => max(lo, min(hi, v));

// The short-sleeve hem starts 166 mm down the humerus. The existing
// 61.6% point is near its outer edge. Estimate the inner ring in the
// same chest frame, without changing the mesh or the final triangle test.
const inner = 0.166,
  aspect = 1.39;
const wristLimit = 0.142,
  elbowLimit = 0.138;
function seam(raw, side, fit) {
  const shoulder = raw.body[4 * side + 2][0].clone().applyMatrix4(raw.toChest);
  return shoulder.lerp(fit.p, inner / 0.188);
}

// Project the forward step on the broader part of the dressed ribcage.
// Charge displacement at both ends of the forearm and stop the reach
// once the projected sleeve clears. The wrist returns towards its own
// path instead of following the elbow outwards.
export function leadArm(frame, raw, neutral, side, fit, person, radius, route) {
  const { pose, mark } = frame;
  if (pose.upperLocal) return;
  const [pitch, out, fold, turn, , sweep = 0] = pose.arms[side];
  if (pitch > 55 || pitch < -25 || out > 30 || fold > 110 || abs(turn) > 60) return;
  const point = seam(raw, side, fit),
    x = abs(point.x),
    z = point.z;
  const room = max(radius, 0.235) + 0.014;
  const gap = room - hypot(x, aspect * z);
  const tight = ease((gap - 0.005) / 0.056);
  const cuff = ease((fit.cloth - 0.008) / 0.044);
  const gain =
    max(ease((gap + 0.002) / 0.023), 0.84 * cuff) * ease((0.01 - fit.p.y) / 0.08) * ease((36 - pitch) / 14);
  if (gain < 0.05) return;
  const s = side ? -1 : 1;
  const accent = 0.95 + 0.08 * person.mood + 0.043 * s * person.handed;
  const yaw = -22.8 * gain * accent * (0.84 + 0.16 * tight);
  const advance = 14.3 * gain * accent * (0.81 + 0.19 * ease((fold - 8) / 20)) * (0.85 + 0.15 * tight);
  const reach = max(0.12, inner * cos(out * rad));
  const dz = reach * rad * advance * cos(pitch * rad) - 0.118 * sin(yaw * rad);
  const dx = 0.118 * (cos(yaw * rad) - 1);
  const target = sqrt(max(0, room * room - (aspect * (z + dz)) ** 2));
  const need = max(0, target - x - dx) / (reach * rad);
  const away = min(max(0, 27.6 - out), 13.1, max(5.6 * gain, need)) * (0.32 + 0.68 * gain);

  // Intersect the estimated travel ray with an elliptical cross section.
  const step = reach * away * rad + dx;
  const square = step * step + (aspect * dz) ** 2;
  const projection = x * step + aspect ** 2 * z * dz;
  const depth = room * room - x * x - (aspect * z) ** 2;
  const root = (sqrt(max(0, projection * projection + square * depth)) - projection) / max(0.0001, square);
  const amount = clamp(root + 0.14, max(0.35, 0.85 * cuff), 1);
  const weight = ease((gain * amount) / 0.66);

  // Match swing() in rig.mjs. Project the desired wrist into the
  // humerus frame. The bend must leave enough lateral travel to
  // aim the forearm back in without straightening or over-rotating it.
  const base = raw.arms[side][3].clone().applyMatrix4(raw.toChest);
  const rest = neutral.arms[side][3].clone().applyMatrix4(raw.toChest);
  const low = ease((-rest.y - 0.24) / 0.16) * ease((0.32 - abs(rest.z)) / 0.11);
  const energy = ease(gain / 0.72) * accent;
  const m = raw.toChest.elements;
  function solve(factor) {
    // Keep the primary fit and every detour inside the same reach solve.
    const lift = (route ? route[0] * energy : advance * amount) * factor,
      open = (route ? min(route[1] * energy, max(0, 27.5 - out)) : away * amount) * factor,
      lead = (route ? -route[2] * energy : yaw * amount) * factor;
    const up = pitch + lift,
      across = out + open;
    const raise = clamp((max(across, abs(up)) - 45) / 90, 0, 1);
    const clavicle = rotation(Y, -s * (7 * sin(up * rad) + 0.15 * max(0, -sweep)))
      .multiply(rotation(Z, s * (18 * raise - 4)))
      .multiply(rotation(Y, s * lead));
    const origin = new Vector3(s * 0.118, 0, 0).applyQuaternion(clavicle).add(new Vector3(s * 0.072, 0.075, 0));
    const basis = rotation(Y, mark.yaw / rad + pose.yaw + s * sweep)
      .multiply(rotation(Z, pose.roll * 0.83))
      .multiply(rotation(X, 0.59 * pose.lean - up))
      .multiply(rotation(Z, s * across))
      .invert();
    const project = point => {
      const { x, y, z } = point.clone().sub(origin);
      return new Vector3(
        m[0] * x + m[1] * y + m[2] * z,
        m[4] * x + m[5] * y + m[6] * z,
        m[8] * x + m[9] * y + m[10] * z,
      )
        .multiplyScalar(raw.scale)
        .applyQuaternion(basis);
    };
    const follow = weight * factor;
    const aim = base.clone().lerp(rest, 0.76 * follow);
    // Leave the fingertips room to pass the thigh on a low swing.
    aim.x += s * (low * follow * clamp(0.268 - s * aim.x, 0.003, 0.048) + 0.008 * cuff * factor);
    aim.y += 0.018 * cuff * factor;
    aim.z += 0.024 * cuff * factor;
    if (route) aim.x -= s * follow * min(route[3], max(0, s * aim.x - 0.246));
    const goal = project(aim);
    goal.y += 0.305;
    const lateral = new Vector3(m[0], m[4], m[8]).multiplyScalar(raw.scale).applyQuaternion(basis);
    const request = clamp((s * goal.dot(lateral)) / 0.26, -0.78, 0.87);
    const down = -s * lateral.y,
      outer = lateral.x,
      front = s * lateral.z;
    const limit = min(68, turn + 58);
    const edge = outer * sin(limit * rad) - front * cos(limit * rad);
    const forward = atan2(max(0, goal.z), max(0.02, -goal.y)) / rad;
    const required = (atan2(down, edge) - Math.asin(clamp(request / max(0.03, hypot(down, edge)), -1, 1))) / rad;
    const bend = clamp(max(12, 0.84 * fold, forward, required), max(9, fold - 7), min(128, fold + 19));
    const ratio = (down * cos(bend * rad) - request) / max(0.02, hypot(outer, front) * sin(bend * rad));
    const swivel = (atan2(front, outer) + Math.asin(clamp(ratio, -1, 1))) / rad;
    const blend = ease(hypot(lift, open) / 6);
    const flex = (bend - fold) * blend,
      twist = (clamp(swivel, max(-48, turn - 38), limit) - turn) * blend;
    const result = [lift, open, flex, twist, lead];
    if (factor < 1) return result;

    // Re-solve at a shorter distance before the final dressed FK check.
    const w = project(base);
    const e = project(raw.arms[side][1].clone().applyMatrix4(raw.toChest));
    const b = (fold + flex) * rad,
      r = (turn + twist) * rad,
      lever = 0.26 * sin(b);
    const wrist = hypot(w.x + s * lever * sin(r), w.y + 0.305 + 0.26 * cos(b), w.z - lever * cos(r));
    const elbow = hypot(e.x, e.y + 0.305, e.z);
    const shorten = clamp(min((wristLimit - 0.007) / wrist, (elbowLimit - 0.005) / elbow), 0.35, 1);
    return shorten < 1 ? solve(shorten) : result;
  }
  return solve(1);
}

export function improvesArm(raw, next, side, prior, radius, v) {
  const a = raw.arms[side],
    b = next.arms[side];
  const wrist = b[3].distanceTo(a[3]),
    elbow = b[1].distanceTo(a[1]);
  if (wrist > wristLimit * raw.scale || elbow > elbowLimit * raw.scale) return false;
  const fit = shirt(b, raw, radius);
  if (fit.cloth > -0.012 && fit.cloth > prior.cloth + 0.005) return false;
  const cost = (state, shape) => {
    const p = seam(state, side, shape);
    const pinch = max(0, radius + 0.014 - hypot(p.x, aspect * p.z));
    return pinch ** 2 + 0.87 * max(0, shape.cloth - 0.008) ** 2;
  };
  const effort = 0.004 * wrist ** 2 + 0.003 * elbow ** 2 + 1.3e-8 * (v[2] ** 2 + v[3] ** 2);
  return cost(next, fit) + effort < cost(raw, prior);
}

// Pitch, lateral opening, shoulder lead (degrees), inward wrist aim (m).
// Try a balanced fold, a lateral roll, a forward reach and a compact fold.
// Only the five usual spline controls are recorded, never the route index.
const detours = [
  [11, 16, 26, 0.017],
  [8, 14, 27, 0.004],
  [13, 8, 25, 0.024],
  [6, 10, 22, 0.02],
  null, // Keep the original shorter stroke as the last option.
];

function suit(owner, state) {
  return (state.suit ??= owner.cloth(owner.person, state));
}

// Check the hand and forearm separately. A deep crease at the sleeve
// can otherwise hide a fingertip passing into the trouser leg.
function pinches(me, side, trial, rerouted = true) {
  const gap = (state, elbow) => {
    const body = suit(me, state);
    return clothGap(body, side, body, 0.008, false, elbow)?.gap ?? 0.008;
  };
  for (const elbow of [false, true]) {
    const d = gap(trial, elbow);
    // A negative gap at the forearm can conceal a new finger contact.
    if (!elbow && rerouted && d < 0.002) return true;
    if (d < 0.008 && d < gap(me.raw, elbow) - 0.0005) return true;
  }
  return false;
}

// Measure both directions. A forearm can pass the other chest while
// the other hand is still at the moving shoulder. Existing overlaps
// need two empty controls and tight approaches need one. When only
// the proposed movement fails, test other folds at this knot.
function reachPad(me, side, frames, trial) {
  const { id, mark, raw, travel } = me;
  const source = [raw.body[4 * side + 2]];
  const tip = trial && [trial.body[4 * side + 2]];
  let pad = -1;
  for (const other of frames) {
    const d2 = (mark.x - other.mark.x) ** 2 + (mark.z - other.mark.z) ** 2;
    if (id === other.id || d2 > 1.35 ** 2) continue;
    const speed = max(travel, other.travel);
    const margin = max(other.busyNearby ? 0.027 : 0.016, min(0.17, 0.47 * speed - 0.036));
    const near = (arm, upper, body, gap, reverse) => {
      if (face(arm, raw.scale, body)) return true;
      const approaching = clearance(arm, raw.scale, body.body, false, gap) < gap;
      const returning =
        d2 < 0.89 ** 2 && body.arms.some(a => clearance(a, body.scale, upper, false, reverse) < reverse);
      if (!approaching && !returning) return false;
      // Keep the padded veto for inactive arms and fast sweeps. Otherwise
      // test the entire posed sleeve against every patch at the larger gap.
      if (!trial || me.atThigh || speed > 0.37) return true;
      const moving = suit(me, upper === source ? raw : trial);
      // A tip can graze another torso on the way into a detour. Leave
      // space for the rotation that the cubic blend carries past a knot.
      const keep = max(gap, reverse);
      const pad = upper === source && gap > 0.002 ? 0.012 : 0;
      const hit = clothGap(moving, side, suit(other, body), keep + pad);
      if (hit && (hit.gap < keep || (hit.band >= 5 && hit.side < 0))) return true;
      me.refined = true;
      return false;
    };
    if (near(raw.arms[side], source, other.raw, 0.002, 0.002)) return 2;
    // A cubic blend reaches across one empty control. Also leave the
    // adjacent knots free if the first reach would pass near a face.
    if (!me.atThigh && trial && face(trial.arms[side], raw.scale, other.raw)) pad = 1;
    if (near(raw.arms[side], source, other.raw, margin, 0.008)) pad = 1;
    if (!trial || pad >= 0) continue;
    const risk = body => near(trial.arms[side], tip, body, margin, 0.008);
    if (risk(other.raw) || (other.next !== other.raw && risk(other.next))) pad = 0;
  }
  return pad;
}

export function fitReachKnot(me, side, frames, at, radius, data, k) {
  const { raw, next, frame, shapes } = me;
  let v = me.arms[side];
  // A taper into the next beat can pass through the trousers even if
  // the full stroke is clear. Keep the conservative wrist path nearby.
  me.atThigh =
    v &&
    [1, 5].some(j => {
      const [a, b, r] = raw.body[j];
      const close = distance(raw.arms[side][4], a, b) < (r + 0.025 * raw.scale) ** 2;
      return distance(next.arms[side][4], a, b) < (r + (close ? 0.11 : 0.09) * raw.scale) ** 2;
    });
  me.refined = false;
  let pad = reachPad(me, side, frames, v && next);
  if (v && pad < 0 && me.refined && pinches(me, side, next)) pad = 0;
  if (v && pad === 0 && data[k * 5] >= 0) {
    for (const route of me.atThigh ? [null] : detours) {
      const alt = route
        ? leadArm(frame, raw, me.neutral, side, shapes[side], me.person, radius, route)
        : v.map(x => x * 0.665);
      if (!alt) continue;
      const moves = me.arms.slice();
      moves[side] = alt;
      const trial = at(move(frame, moves), raw.scale);
      if (!improvesArm(raw, trial, side, shapes[side], radius, alt)) continue;
      if (reachPad(me, side, frames, trial) >= 0 || (!me.atThigh && pinches(me, side, trial, !!route))) continue;
      v = alt;
      pad = -1;
      // Update both collision models before the opposite arm or a neighbour is fitted.
      me.arms[side] = alt;
      next.arms[side] = trial.arms[side];
      next.pose.arms[side] = trial.pose.arms[side];
      if (trial.pose.shoulders?.[side]) (next.pose.shoulders ??= [])[side] = trial.pose.shoulders[side];
      next.suit = undefined;
      for (let j = 4 * side; j < 4 * side + 4; j++) next.body[j] = trial.body[j];
      break;
    }
    // A rejected fold between two strokes must still leave enough time
    // for the fingers to clear the thigh before reaching again.
    if (
      pad === 0 &&
      me.refined &&
      !me.atThigh &&
      [1, 5].some(j => {
        const [a, b, r] = raw.body[j];
        return distance(raw.arms[side][4], a, b) < (r + 0.05 * raw.scale) ** 2;
      })
    ) {
      me.atThigh = true;
      pad = Math.max(pad, reachPad(me, side, frames, next));
    }
  }
  if (pad >= 0) {
    for (let j = max(0, k - pad); j <= min(data.length / 5 - 1, k + pad); j++) data[5 * j] = -1;
  } else if (v && data[k * 5] >= 0) {
    for (let j = 0; j < 5; j++) data[5 * k + j] = Math.round(v[j] * 10);
  }
}
