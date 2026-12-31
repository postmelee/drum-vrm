import { Quaternion, type Object3D, type Group, SkinnedMesh } from 'three';
import { distalPole, type PlayerRig } from './human';
import { solveBentChain } from '../rig-humanoid';
import { basis, turn, v, type V } from './space';
import { ease, mix } from './model';
import type { StrokePose } from './picking';

// Contact measured from the pick tip. Cross the thumb over the side of
// the distal index, leaving a few millimetres of blade beyond the pads.
// Blade dimensions are fixed, while pad thickness scales with the digit.
const gripHeight = 0.02053;
const attackDepth = 0.0018;
function gripContact(index: 0 | 1, tip: number, mute: number) {
  const offset = mix(0.00084, 0.00132, mute);
  const height = mix(gripHeight, 0.02066, mute);
  return index
    ? v(-offset, height, 0.001 + tip * mix(0.351, 0.508, mute))
    : v(offset, height + mix(0.0027, 0.00245, mute), -tip * mix(0.363, 0.369, mute));
}

// Solve in the plane of the blade. The thumb pad and the side of the
// curled index support opposite faces. Their centres are offset along the
// normal by the estimated pad radius. Only part of the distal segment is
// consumed reaching that bearing, so the nail can continue past it.
export function pickFinger(index: 0 | 1, base: V, [a, b]: [number, number], tip: number, mute: number) {
  const target = gripContact(index, tip, mute);
  // Lead into opposition, then slow the thumb as the palm rolls fastest.
  // The blade contact and both endpoint poses stay fixed.
  const opposition = mute + mute * (1 - mute) * (1 - 2 * mute);
  const pole = index
    ? v(0.481, 0.255, 0.254).lerp(v(0.217, 1.033, -0.03), mute)
    : v(-0.016, 0.532, 0.648).lerp(v(0.588, 0.969, 0.524), opposition);
  const bearing = tip * (index ? mix(0.62, 0.578, mute) : mix(0.406, 0.488, mute));
  const curl = index ? mix(0.48, 0.644, mute) : mix(0.178, 0.475, mute);
  const span = Math.sqrt(b * b + bearing * bearing + 2 * b * bearing * Math.cos(curl));
  // The chain solver projects unreachable goals. Keep the requested
  // bearing separately so the pinch diagnostic still measures the miss.
  const aim = target.clone();
  const middle = solveBentChain(base, aim, [a, span], pole);
  const last = solveBentChain(middle, aim, [b, bearing], distalPole(base, middle, aim, pole));
  return { target, middle, last, bearing, direction: aim.sub(last).normalize() };
}

function bend(rig: PlayerRig, frame: Quaternion, joint: Object3D, rest: V, direction: V) {
  const parent = rig.sideQ.clone().multiply(joint.parent!.getWorldQuaternion(new Quaternion()));
  const axis = rest.clone().applyQuaternion(parent);
  const travel = direction.clone().normalize().applyQuaternion(frame);
  rig.orient(joint, new Quaternion().setFromUnitVectors(axis, travel).multiply(parent));
}

function holdPick(rig: PlayerRig, origin: V, plate: Quaternion, mute: number) {
  const inverse = plate.clone().invert();
  rig.pinchError = 0;
  for (const index of [0, 1] as const) {
    const { limb, tip } = rig.fingers.right[index];
    const base = rig.local(limb.a).sub(origin).applyQuaternion(inverse);
    const { target, middle, last, bearing, direction } = pickFinger(index, base, limb.lengths, tip, mute);
    bend(rig, plate, limb.a, limb.axes[0], middle.clone().sub(base));
    bend(rig, plate, limb.b, limb.axes[1], last.sub(middle));
    bend(rig, plate, limb.end, limb.axes[1], direction);
    const end = rig.sideQ.clone().multiply(limb.end.getWorldQuaternion(new Quaternion()));
    const actual = rig.local(limb.end).addScaledVector(limb.axes[1].clone().applyQuaternion(end), bearing);
    rig.pinchError = Math.max(rig.pinchError, actual.distanceTo(target.applyQuaternion(plate).add(origin)));
  }
}

// Locate the blade of the palm at the pinky side of the hand. Ignore
// clothing, watches and other attachments far from the metacarpals.
function measureHeel(rig: PlayerRig, rest: Quaternion) {
  const hand = rig.vrm.humanoid.getRawBoneNode('rightHand');
  const little = rig.fingers.right[4].offset;
  const w = rig.fingerWidth;
  const fallback = v(-0.02, -0.85, -0.394).multiplyScalar(rig.handLength);
  let best = Infinity;
  let support: V | undefined;
  rig.root.updateMatrixWorld(true);
  const inverse = rig.arms.right.end.matrixWorld.clone().invert();
  rig.vrm.scene.traverse(obj => {
    if (!(obj instanceof SkinnedMesh) || !hand) return;
    const slot = obj.skeleton.bones.findIndex(bone => bone === hand);
    if (slot < 0) return;
    const { skinWeight, skinIndex } = obj.geometry.attributes;
    if (!skinWeight || !skinIndex) return;
    obj.skeleton.update();
    const m = inverse.clone().multiply(obj.matrixWorld);
    for (let i = 0; i < skinIndex.count; i++)
      for (let k = 0; k < 4; k++) {
        if (skinIndex.getComponent(i, k) !== slot || skinWeight.getComponent(i, k) < 0.45) continue;
        const p = obj.getVertexPosition(i, v()).applyMatrix4(m);
        if (p.distanceTo(little) > w * 0.48 || p.y > little.y) continue;
        p.applyQuaternion(rest);
        // Prefer low points on the ulnar edge, close to the intended
        // rocking axis. A remote vertex can cause a visible lever arm.
        const score = p.z + 0.033 * Math.abs(p.y + rig.handLength * 0.85) + 0.032 * Math.abs(p.x);
        if (score < best) {
          support = p;
          best = score;
        }
      }
  });
  return support ?? fallback;
}

// For a compact stroke the hand swings around the wrist. For a wider
// one, hand and forearm share the work. Calculate rotation before solving
// the elbow so a fast pick cannot translate the upper arm by the same amount.
export function wristSweep(lever: V, travel: number, lift: number) {
  const line = v(-lever.z, 0, lever.x);
  const r = Math.max(0.044, line.length());
  const radial = new Quaternion().setFromAxisAngle(line.normalize(), travel / r);
  return turn(0, (-lift * 0.55) / r, 0).multiply(radial);
}

// Middle, ring and little finger. Opening the base joints frees the
// middle finger from the index and gives the little finger room to
// fan out. The two outer joints keep progressively more curl.
const freeFlex = [24, 28, 26];
const bridgeFlex = [5, 12.4, 3.8];
export function pickingCurl(index: number, pressure: number, force: number, mute: number) {
  const j = index - 2;
  const effort = (pressure * 0.6 + force * 0.4 - 0.35) * (1 - 0.82 * mute);
  const proximal = mix(freeFlex[j], bridgeFlex[j], mute) + effort * (3.5 - j);
  const middle = mix(58 + 6 * j, 48 + 1.5 * j, mute) + effort * (6 - j);
  const distal = mix(25 + 4 * j, 22 + 2 * j, mute) + effort * (2 + j);
  const rad = Math.PI / 180;
  const spread = 0.2 - 1.4 * j + 16 * mute;
  const direction = (angle: number, splay = 0) =>
    v(-Math.cos(angle * rad), -Math.sin(angle * rad), Math.sin((spread + splay) * rad)).normalize();
  return [
    direction(proximal, index === 4 ? -12 : 0),
    direction(proximal + middle),
    direction(proximal + middle + distal),
  ];
}

// On the return toward the bass strings the wrist is already folded
// toward the bridge. Let the arm carry more of that side of the arc.
// At the centre both the pick and the loaded heel keep their alignment.
export function bridgeRoll(swing: number, radius: number) {
  const returnWeight = 0.5 + 0.5 * Math.tanh(swing / 0.006);
  const share = 0.94 - 0.61 * returnWeight;
  return Math.asin(Math.max(-0.46, Math.min(0.46, (swing * share) / radius)));
}

// Lift the heel by rocking around the pick tip. A loaded hand can
// follow part of a wide return towards the low strings. Holding it
// completely still there squeezes the thumb through the index.
// While unloading, let the hand and pick rotate together as one grip.
export function bridgeBearing(swing: number, lift: number, height: number, mute: number) {
  const radius = 0.0412;
  const hover = 0.006 * (1 - mute);
  const roll = turn(0, -Math.atan((lift - hover) / radius), bridgeRoll(swing, radius));
  const pivot = v(-radius, -0.00032, height).applyQuaternion(roll);
  const bearing = v(-radius - 0.29 * swing, -0.00032 - swing, height + hover - 0.89 * lift);
  const give = 0.4 * ease(swing / 0.011);
  bearing.x = mix(bearing.x, pivot.x, give);
  bearing.y = mix(bearing.y, pivot.y, give);
  bearing.lerp(pivot, 1 - mute * mute);
  // Once the tip leaves the string plane, ease the edge of the palm
  // clear of the short string returns behind the saddles.
  bearing.z += 0.00075 * mute * ease((lift - attackDepth) / 0.0034);
  return { roll, bearing };
}

// Turn the entire grip about the tip in the string plane. The angle
// softens the wrist on a free stroke. Fade it out before the palm
// settles on the saddles, otherwise one edge lifts off its course.
export function alignGrip(offset: V, hand: Quaternion, blade: Quaternion, mute: number) {
  const turnIn = turn(0, 0, mix(-0.24, 0, mute));
  offset.applyQuaternion(turnIn);
  hand.premultiply(turnIn);
  blade.premultiply(turnIn);
}

// A long bass neck and bridge-side picking can put the forearm well
// outside the hand's neutral line. Estimate that line in pick-tip space,
// then carry the hand and blade together about the fixed string contact.
// The new wrist position also changes the elbow, so share the correction.
export function alignBassGrip(
  offset: V,
  hand: Quaternion,
  blade: Quaternion,
  middle: V,
  shoulder: V,
  lengths: [number, number],
  pole: V,
  free: number,
) {
  const forearm = offset.clone();
  const elbow = solveBentChain(shoulder, forearm, lengths, pole);
  const axis = middle.clone().normalize().applyQuaternion(hand);
  const correction = new Quaternion().setFromUnitVectors(axis, forearm.sub(elbow).normalize());
  const turnIn = new Quaternion().slerp(correction, 0.5 * free);
  offset.applyQuaternion(turnIn);
  hand.premultiply(turnIn);
  blade.premultiply(turnIn);
}

export function pickingArm(rig: PlayerRig, root: Group, pick: Object3D, bass: boolean, loose: boolean) {
  const digits = rig.fingers.right;
  const arm = rig.arms.right;
  // Wrist aim and dorsal normal in the instrument frame. Roll the heel
  // down at the bridge while keeping the pick's attack angle independent.
  const open = basis(v(-0.225, 1, -0.06), v(1, 0, -0.331));
  const closed = turn(0.011, 0, 0).multiply(basis(v(-0.1465, 1, -0.108), v(0.661, 0, 1)));
  const heel = measureHeel(rig, closed);
  const index = digits[1];
  const reach = index.limb.lengths[0] + index.limb.lengths[1] + index.tip;
  const knuckle = v(-0.186, 0.6294, -0.1566)
    .multiplyScalar(reach)
    .add(v(0, gripHeight, 0));
  const openPitch = turn(1.64, -0.075, 0);
  const bridgePitch = turn(1.941, 0.172, 0);
  const faceInverse = turn(-0.72, 0, 0); // Cancel the mesh rotation in players.ts.

  // Wrist positions that would put a knuckle at its contact point.
  // The actual wrist lies at the measured finger reach from each of them.
  const centre = (i: 0 | 1, weight: number, plate: Quaternion, hand: Quaternion) =>
    gripContact(i, digits[i].tip, weight)
      .applyQuaternion(plate)
      .sub(digits[i].offset.clone().applyQuaternion(hand));

  return function play(f: StrokePose, force: number, phrasing: number) {
    const { tip, stroke, swing, pressure, rake } = f;
    // The bridge posture can stay in place while the palm unloads.
    const bridge = mix(f.mute, 1, f.bridge);
    const q = root.quaternion;
    const axis = (p: V) => p.clone().applyQuaternion(q);
    const point = (p: V) => axis(p).add(root.position);
    const pole = v(
      -0.95,
      bass ? -0.563 : loose ? -0.53 : -0.55,
      (bass ? mix(0.36, 0.21, bridge) : loose ? 0.44 : 0.54) +
        (loose && !bass ? 0.11 : 0.095) * bridge +
        0.042 * phrasing,
    );
    const lift = tip.z + attackDepth;
    const slant = turn(0, 0, -0.65 + 0.3 * rake);
    const openBlade = slant.clone().multiply(openPitch);
    const offset = knuckle.clone().applyQuaternion(openBlade).sub(index.offset.clone().applyQuaternion(open));
    const sweep = wristSweep(offset.clone().negate(), stroke, lift);
    const attitude = sweep.clone().multiply(open);
    const plate = sweep.clone().multiply(openBlade);
    offset.applyQuaternion(sweep);
    if (bridge > 0) {
      const height = (bass ? 0.00264 : 0.00194) + 0.011 * (tip.y - swing);
      const { roll, bearing } = bridgeBearing(swing, lift, height, f.mute);
      const pinned = bearing.sub(heel.clone().applyQuaternion(roll));
      const pressed = roll.clone().multiply(closed);
      const bridgeBlade = slant.multiply(bridgePitch);
      const mutedPlate = roll.clone().multiply(bridgeBlade);
      if (bridge < 1) {
        // Straight wrist interpolation shortens the pinch as the hand
        // rolls. Intersect the two reach spheres, selecting the point
        // nearest the blended wrist. Both pads stay loaded throughout.
        const radiusAt = (i: 0 | 1) =>
          mix(
            centre(i, 0, plate, attitude).distanceTo(offset),
            centre(i, 1, mutedPlate, pressed).distanceTo(pinned),
            bridge,
          );
        const radii: [number, number] = [radiusAt(0), radiusAt(1)];
        offset.lerp(pinned, bridge);
        attitude.slerp(pressed, bridge);
        plate.copy(sweep.slerp(roll, bridge)).multiply(openBlade.slerp(bridgeBlade, bridge));
        const thumb = centre(0, bridge, plate, attitude);
        offset.copy(
          solveBentChain(thumb, centre(1, bridge, plate, attitude), radii, offset.clone().sub(thumb)),
        );
      } else {
        offset.copy(pinned);
        attitude.copy(pressed);
        plate.copy(mutedPlate);
      }
    }
    // A floating palm can use some of the normal in-plane wrist turn
    // even while the pick is playing close to the saddles.
    alignGrip(offset, attitude, plate, mix(f.mute, bridge, 0.56));
    if (bass && bridge < 1) {
      const inverse = q.clone().invert();
      const shoulder = rig.local(arm.a).sub(root.position).applyQuaternion(inverse).sub(tip);
      alignBassGrip(
        offset,
        attitude,
        plate,
        digits[2].offset,
        shoulder,
        arm.lengths,
        pole.clone().applyQuaternion(inverse),
        1 - bridge,
      );
    }
    pick.position.copy(tip);
    pick.quaternion.copy(plate).multiply(faceInverse);
    const stance = q.clone().multiply(attitude);
    rig.solve(arm, point(tip.clone().add(offset)), pole, stance);
    holdPick(rig, point(tip), q.clone().multiply(plate), bridge);
    for (let i = 2; i <= 4; i++) {
      const { limb } = digits[i];
      const [a, b, c] = pickingCurl(i, pressure, force, bridge);
      bend(rig, stance, limb.a, limb.axes[0], a);
      // A small axial roll presents the soft edge of the hand to the
      // strings without moving the bearing or changing finger length.
      if (i === 4 && bridge > 0)
        limb.a.quaternion.multiply(
          new Quaternion().setFromAxisAngle(limb.axes[0], (-2 * bridge * Math.PI) / 180),
        );
      bend(rig, stance, limb.b, limb.axes[1], b);
      bend(rig, stance, limb.end, limb.axes[1], c);
    }
  };
}
