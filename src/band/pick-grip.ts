import { Object3D, Quaternion } from 'three';
import { solveBentChain } from '../rig-humanoid';
import { adjacentFingers } from './finger-audit';
import { distalPole, type PlayerRig } from './human';
import { ease } from './model';
import { bladeContact, thickness } from './gear/plectrum';
import { collectPads } from './skin-fit';
import { v, type V } from './space';

const thumbBearing = 0.35;

// The measured distal length estimates pad thickness until we have a
// deformed surface. Both targets are expressed in the pick's own frame.
function gripContact(index: 0 | 1, tip: number, relief: number) {
  return index
    ? v(-0.0018, 0.0213, thickness + 0.508 * tip + 0.00062 + relief)
    : v(0.0018, 0.02155, -0.369 * tip + 0.00047 - relief);
}

export function pickFinger(
  index: 0 | 1, base: V, [a, b]: [number, number], tip: number, fit = { relief: 0 },
) {
  const target = gripContact(index, tip, fit.relief);
  // Thumb pad across the wide face, curved index along the back. Only
  // part of the distal segment is needed to reach the bearing.
  const pole = index ? v(0.163, 1.227, -0.035) : v(0.515, 0.872, 0.419);
  // A knuckle high above the blade needs room to fold sideways,
  // otherwise the fingertip points into the face instead of crossing it.
  if (index) pole.lerp(v(1.2, 1, 0.7), ease((base.z - target.z) / tip));
  const bearing = tip * (index ? 0.476 : thumbBearing);
  const curl = index ? 0.511 : 0.29;
  const span = Math.sqrt(b * b + bearing * bearing + 2 * b * bearing * Math.cos(curl));
  // The chain solver projects unreachable goals. Keep the requested
  // bearing separately so the pinch diagnostic still measures the miss.
  const aim = target.clone();
  const middle = solveBentChain(base, aim, [a, span], pole);
  const last = solveBentChain(middle, aim, [b, bearing], distalPole(base, middle, aim, pole));
  return { target, middle, last, bearing, direction: aim.sub(last).normalize() };
}

export function bend(rig: PlayerRig, frame: Quaternion, joint: Object3D, rest: V, direction: V) {
  const parent = rig.sideQ.clone().multiply(joint.parent!.getWorldQuaternion(new Quaternion()));
  const axis = rest.clone().applyQuaternion(parent);
  const travel = direction.clone().normalize().applyQuaternion(frame);
  rig.orient(joint, new Quaternion().setFromUnitVectors(axis, travel).multiply(parent));
}

export function holdPick(rig: PlayerRig, origin: V, plate: Quaternion, relief: number[], exposure = 0) {
  if (exposure) origin = origin.clone().add(v(0, exposure, 0).applyQuaternion(plate));
  const inverse = plate.clone().invert();
  rig.pinchError = 0;
  for (const index of [0, 1] as const) {
    const { limb, tip } = rig.fingers.right[index];
    const base = rig.local(limb.a).sub(origin).applyQuaternion(inverse);
    const { target, middle, last, bearing, direction } = pickFinger(index, base, limb.lengths, tip, { relief: relief[index] });
    bend(rig, plate, limb.a, limb.axes[0], middle.clone().sub(base));
    bend(rig, plate, limb.b, limb.axes[1], last.sub(middle));
    bend(rig, plate, limb.end, limb.axes[1], direction);
    const end = rig.sideQ.clone().multiply(limb.end.getWorldQuaternion(new Quaternion()));
    const actual = rig.local(limb.end).addScaledVector(limb.axes[1].clone().applyQuaternion(end), bearing);
    rig.pinchError = Math.max(rig.pinchError, actual.distanceTo(target.applyQuaternion(plate).add(origin)));
  }
}

// The first knuckle gives the long axis of the grip. Preserve all three
// phalanges and let a short thumb limit the reach of the whole hand.
function wristOffset(rig: PlayerRig, hand: Quaternion, blade: Quaternion, shift: number, bearing: V) {
  const [thumb, index] = rig.fingers.right;
  const reach = index.limb.lengths[0] + index.limb.lengths[1] + index.tip;
  const offset = bearing.clone().multiplyScalar(reach)
    .add(v(shift, 0.02066, thickness * 0.5)).applyQuaternion(blade)
    .sub(index.offset.clone().applyQuaternion(hand));
  const centre = gripContact(0, thumb.tip, 0).applyQuaternion(blade)
    .sub(thumb.offset.clone().applyQuaternion(hand));
  const limit = 0.95 * (thumb.limb.lengths[0] + thumb.limb.lengths[1] + thumb.tip * thumbBearing);
  const dist = offset.distanceTo(centre);
  if (dist > limit) offset.lerp(centre, 1 - limit / dist);
  return offset;
}

/** Calibrate in the resting wrist frame once per rig. Vary the bearing
 * along the thumb only if the first fit leaves the two digits crossing.
 * Pose evaluation never accumulates a correction from the previous frame. */
export function pickExposure(thumb: number, index: number) {
  // Keep the bearing on the wide part of the blade even with thick pads.
  return Math.min(0.0038, Math.max(0, 0.009 - Math.min(thumb, index)));
}

type Curl = (q: Quaternion, strength: number, bridge: number) => void;

export function fitPick(rig: PlayerRig, hand: Quaternion, blade: Quaternion, release: Quaternion, curl: Curl) {
  // A long thumb or glove can put the base of the thumb below the
  // strings even when both pads lie perfectly on the plate. Test a
  // more open grip only if the neutral one would require a large roll.
  const up = v(0, 0, 1).applyQuaternion(release.clone().multiply(blade).invert());
  const height = (points: V[]) => points.reduce((h, p) => Math.min(h, up.dot(p)), Infinity);
  const score = (fit: ReturnType<typeof fitBearing>) => fit.cost +
    0.25 * Math.max(0, -height(fit.grip), -height(fit.shapes[0]), -height(fit.shapes[1]));
  let best = fitBearing(rig, hand, blade, curl, v(-0.546, 0.393, 0.05));
  if (height(best.grip) < -0.003) {
    for (const aim of [v(-0.55, 0.493, 0.05), v(-0.49, 0.593, 0.12), v(-0.49, 0.543, 0.12)]) {
      const trial = fitBearing(rig, hand, blade, curl, aim);
      if (trial.cost < 0.0005 && score(trial) < score(best)) best = trial;
    }
  }
  return best;
}

function fitBearing(rig: PlayerRig, hand: Quaternion, blade: Quaternion, curl: Curl, bearing: V) {
  const wrist = rig.arms.right.end;
  const change = rig.sideQ.clone().multiply(wrist.getWorldQuaternion(new Quaternion())).multiply(hand.clone().invert());
  const plate = change.clone().multiply(blade);
  const plane = new Object3D();
  plane.quaternion.copy(rig.root.quaternion).multiply(plate);
  const skin = collectPads(rig.vrm, 'right', ['Thumb', 'Index', 'Middle', 'Ring', 'Little']);
  const shapes: V[][] = [];
  const fingerCheck = adjacentFingers(rig, plane, 'right', 0);
  const clip = bladeContact();
  const saved = rig.fingers.right.flatMap(({ limb }) =>
    [limb.a, limb.b, limb.end].map(joint => ({ joint, q: joint.quaternion.clone() })));
  let exposure = 0;
  let grip: V[] = [];
  let best = { cost: Infinity, offset: wristOffset(rig, hand, blade, 0, bearing), relief: [0, 0] };
  try {
    for (const shift of [0, 0.001, -0.001, 0.0025, -0.0025, 0.004, -0.004]) {
      const offset = wristOffset(rig, hand, blade, shift, bearing);
      const origin = rig.local(wrist).sub(offset.clone().applyQuaternion(change));
      plane.position.copy(rig.world(origin));
      plane.updateMatrixWorld(true);
      const relief = [0, 0];
      for (let step = 0; step < 6; step++) {
        holdPick(rig, origin, plate, relief);
        rig.vrm.humanoid.update();
        rig.root.updateMatrixWorld(true);
        const [thumb, index] = skin(plane);
        const gaps = [clip(thumb, 'thumb').gap, clip(index, 'index').gap];
        if (!gaps.every(Number.isFinite)) break;
        const pairs = fingerCheck.read([thumb, index, [], [], []]);
        const worst = Math.max(...gaps.map(g => Math.abs(g + 0.00008)));
        const cost = 0.002 * pairs + worst + 2 * rig.pinchError + 0.015 * Math.abs(shift);
        if (cost < best.cost) best = { cost, offset, relief: relief.slice() };
        if (worst < 0.000035) break;
        for (const [i, gap] of gaps.entries())
          relief[i] = Math.min(0.004, Math.max(-0.003, relief[i] - 0.9 * (gap + 0.00008)));
      }
      if (best.cost < 0.00014) break;
    }
    // Capture corresponding skin vertices in pick space. During playback
    // a small interpolation replaces another skinning pass and IK probe.
    const origin = rig.local(wrist).sub(best.offset.clone().applyQuaternion(change));
    plane.position.copy(rig.world(origin));
    plane.updateMatrixWorld(true);
    holdPick(rig, origin, plate, best.relief);
    rig.vrm.humanoid.update();
    rig.root.updateMatrixWorld(true);
    const [thumb, index] = skin(plane);
    const lift = pickExposure(clip(thumb, 'thumb').exposed, clip(index, 'index').exposed);
    // Slide the entire grip back along the plate. Keep both pads seated
    // without asking a shorter thumb to reach any farther.
    for (let shift = lift; shift > 0.00005; shift *= 0.5) {
      plane.position.copy(rig.world(origin.clone().sub(v(0, shift, 0).applyQuaternion(plate))));
      plane.updateMatrixWorld(true);
      const [t, i] = skin(plane);
      if (Math.max(Math.abs(clip(t, 'thumb').gap), Math.abs(clip(i, 'index').gap)) < 0.00025) {
        exposure = shift;
        best.offset.add(v(0, shift, 0).applyQuaternion(blade));
        break;
      }
    }
    plane.position.copy(rig.world(origin.clone().sub(v(0, exposure, 0).applyQuaternion(plate))));
    plane.updateMatrixWorld(true);
    grip = [...new Set(skin(plane).slice(0, 2).flat(2))].map(p => p.clone());
    const stance = change.clone().multiply(hand);
    for (const bridge of [0, 0.5, 1]) {
      for (const strength of [0, 1]) {
        curl(stance, strength, bridge);
        rig.vrm.humanoid.update();
        rig.root.updateMatrixWorld(true);
        const free = skin(plane).slice(2);
        shapes.push([...new Set(free.flat(2))].map(point => point.clone()));
      }
    }
  } finally {
    for (const { joint, q } of saved) joint.quaternion.copy(q);
    rig.pinchError = 0;
    rig.vrm.humanoid.update();
    rig.root.updateMatrixWorld(true);
  }
  return { ...best, shapes, exposure, grip };
}
