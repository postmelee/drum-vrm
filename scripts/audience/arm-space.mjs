import { Matrix4, Vector3 } from 'three';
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
    return { arms, body, head: joint('Head'), scale, toChest };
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
