import { Quaternion, type Object3D, type Group, SkinnedMesh } from 'three';
import type { PlayerRig } from './human';
import { solveBentChain } from '../rig-humanoid';
import { basis, turn, v, type V } from './space';
import { ease, mix } from './model';
import type { StrokePose } from './picking';
import { gaugeRadius } from './gear/neck';
import { seatGrip, clearStrings } from './grip-clearance';
import { bend, fitPick, holdPick } from './pick-grip';

const attackDepth = 0.0018;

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
const freeFlex = [23, 28, 7];
const bridgeFlex = [6, 11, 4];
export function pickingCurl(index: number, pressure: number, force: number, mute: number) {
  const j = index - 2;
  const effort = (pressure * 0.6 + force * 0.4 - 0.35) * (1 - 0.82 * mute);
  const proximal = mix(freeFlex[j], bridgeFlex[j], mute) + effort * (3.5 - j);
  const middle = mix(58 + 3 * j, 41 + 3 * j, mute) + effort * (6 - j);
  const distal = mix(29 + 3 * j, 21 + 2.5 * j, mute) + effort * (2 + j);
  const rad = Math.PI / 180;
  const spread = mix(3 + j, 14 - 1.5 * j, mute);
  const direction = (angle: number, splay = 0) =>
    v(-Math.cos(angle * rad), -Math.sin(angle * rad), Math.sin((spread + splay) * rad)).normalize();
  return [
    direction(proximal, index === 4 ? -mix(12.6, 13.2, mute) : 0),
    direction(proximal + middle),
    direction(proximal + middle + distal),
  ];
}

// On the return toward the bass strings the wrist is already folded
// toward the bridge. Let the arm carry more of that side of the arc.
// At the centre both the pick and the loaded heel keep their alignment.
export function bridgeRoll(swing: number, radius: number) {
  const returnWeight = 0.5 + 0.5 * Math.tanh(swing / 0.006);
  const share = 0.94 - 0.75 * returnWeight;
  return Math.asin(Math.max(-0.46, Math.min(0.46, (swing * share) / radius)));
}

// Lift the heel by rocking around the pick tip. A loaded hand can
// follow part of a wide return towards the low strings. Holding it
// completely still there squeezes the thumb through the index.
// While unloading, let the hand and pick rotate together as one grip.
export function bridgeBearing(swing: number, lift: number, height: number, mute: number, support = v(-0.0412, -0.00032, height)) {
  const radius = Math.max(0.022, -support.x), rest = support.z;
  const hover = 0.006 * (1 - mute);
  const rollZ = bridgeRoll(swing, radius);
  const clearance = 0.00075 * mute * ease((lift - attackDepth) / 0.0034);
  // Rock the whole grip so the measured heel reaches the requested
  // height. Translating the wrist alone squeezes the index through
  // the blade on wide returns.
  const z = height + hover - mix(1, 0.89, mute * mute) * lift + clearance;
  const lever = radius * Math.cos(rollZ) + support.y * Math.sin(rollZ);
  const pitch = Math.asin(Math.max(-1, Math.min(1, z / Math.hypot(lever, rest)))) - Math.atan2(rest, lever);
  const roll = turn(0, pitch, rollZ);
  return { roll, bearing: support.clone().applyQuaternion(roll) };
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
export function alignForearm(
  offset: V,
  hand: Quaternion,
  blade: Quaternion,
  middle: V,
  shoulder: V,
  lengths: [number, number],
  pole: V,
  share: number,
) {
  const forearm = offset.clone();
  const elbow = solveBentChain(shoulder, forearm, lengths, pole);
  const axis = middle.clone().normalize().applyQuaternion(hand);
  const correction = new Quaternion().setFromUnitVectors(axis, forearm.sub(elbow).normalize());
  const turnIn = new Quaternion().slerp(correction, share);
  offset.applyQuaternion(turnIn);
  hand.premultiply(turnIn);
  blade.premultiply(turnIn);
}

// A muted stroke can turn in the string plane while both the end of
// the blade and the height of the heel stay fixed. Use the projected
// forearm to steer the grip, with a soft stop for steep approaches.
export function rockGrip(
  offset: V, hand: Quaternion, blade: Quaternion, middle: V, shoulder: V,
  lengths: [number, number], pole: V, weight: number,
) {
  const forearm = offset.clone();
  const elbow = solveBentChain(shoulder, forearm, lengths, pole);
  forearm.sub(elbow).normalize();
  const axis = middle.clone().normalize().applyQuaternion(hand);
  const crossing = axis.x * forearm.y - axis.y * forearm.x;
  const adjustment = turn(0, 0, 0.225 * weight * Math.tanh(crossing * 2.45));
  offset.applyQuaternion(adjustment);
  hand.premultiply(adjustment);
  blade.premultiply(adjustment);
}

function spares(rig: PlayerRig, stance: Quaternion, pressure: number, force: number, bridge: number) {
  for (let i = 2; i <= 4; i++) {
    const { limb } = rig.fingers.right[i];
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
}

export function pickingArm(rig: PlayerRig, root: Group, pick: Object3D, bass: boolean, loose: boolean) {
  const gauge = gaugeRadius(bass ? 4 : 6, 1, bass);
  const digits = rig.fingers.right;
  const arm = rig.arms.right;
  const hand = turn(0.011, 0, 0).multiply(basis(v(-0.1465, 1, -0.108), v(0.661, 0, 1)));
  const blade = turn(0, 0, -0.567).multiply(turn(1.939, 0.245, 0));
  const release = bass ? turn(-0.27, 0.56, 0.04) : turn(-0.165, 0.49, -0.025);
  const { offset: neutral, relief, shapes, exposure, grip } = fitPick(rig, hand, blade, release,
    (q, strength, bridge) => spares(rig, q, strength, strength, bridge));
  const heel = measureHeel(rig, hand).add(neutral);
  const bearing = heel.clone().applyQuaternion(blade.clone().invert());
  const rest = bass ? 0.00264 : 0.00188;
  const lever = neutral.clone().applyQuaternion(release).negate();

  // Reuse projected vertices across frames within this hand only.
  const low: V[] = [];
  function target(f: StrokePose, force: number, phrasing: number) {
    const { tip, stroke, swing, pressure, rake } = f;
    // The bridge posture can stay in place while the palm unloads.
    const bridge = mix(f.mute, 1, f.bridge);
    const q = root.quaternion;
    const axis = (p: V) => p.clone().applyQuaternion(q);
    const point = (p: V) => axis(p).add(root.position);
    const pole = v(
      -0.95,
      bass ? -0.563 : loose ? -0.53 : -0.55,
      // Draw the elbow back gradually for the whole bridge phrase.
      // This avoids a flick of the wrist at each stroke of a muted pair.
      mix(bass ? 0.36 : loose ? 0.44 : 0.54, bass ? 0.305 : 0.32, bridge) + 0.042 * phrasing,
    );
    const lift = tip.z + attackDepth;
    // Carry the fitted shape through both articulations. A return, even
    // over all six strings, cannot lever the thumb away from the blade.
    const sweep = wristSweep(lever, 0.72 * stroke, lift).multiply(release);
    if (bridge > 0) {
      const height = rest + 0.011 * (tip.y - swing);
      sweep.slerp(bridgeBearing(0.68 * swing, lift, height, f.mute, heel).roll, bridge);
    }
    sweep.premultiply(turn(0, 0, 0.3 * rake - 0.03 * f.mute));
    const offset = neutral.clone().applyQuaternion(sweep);
    const attitude = sweep.clone().multiply(hand);
    const plate = sweep.multiply(blade);
    // A floating palm can use some of the normal in-plane wrist turn
    // even while the pick is playing close to the saddles.
    alignGrip(offset, attitude, plate, f.mute);
    if (bridge > 0) {
      const inverse = q.clone().invert();
      const shoulder = rig.local(arm.a).sub(root.position).applyQuaternion(inverse).sub(tip);
      rockGrip(offset, attitude, plate, digits[2].offset, shoulder, arm.lengths,
        pole.clone().applyQuaternion(inverse), bridge);
    }
    if (bridge < 1) {
      const inverse = q.clone().invert();
      const shoulder = rig.local(arm.a).sub(root.position).applyQuaternion(inverse).sub(tip);
      alignForearm(
        offset,
        attitude,
        plate,
        digits[2].offset,
        shoulder,
        arm.lengths,
        pole.clone().applyQuaternion(inverse),
        (bass ? 0.59 : 0.41) * (1 - bridge),
      );
    }
    // Plan clearance for the next attack even on the way out. On bass
    // the larger gap between courses otherwise lets the fingers drop
    // into the strings, forcing an abrupt roll on the very next stroke.
    const plane = gauge + attackDepth - (bass ? 0 : 0.57 * lift);
    const effort = pressure * 0.6 + force * 0.4;
    const roll = clearStrings(shapes, plate, bearing, bridge, effort, plane);
    // During a rest the wrist can settle further as the hand rises.
    const margin = bass ? 0.68 * Math.max(0, lift - 0.007) : 0;
    seatGrip(plate, roll, bridge, plane - margin, grip, shapes, effort, low);
    offset.applyQuaternion(roll);
    attitude.premultiply(roll);
    plate.premultiply(roll);
    return { stance: q.clone().multiply(attitude), wrist: point(tip.clone().add(offset)), pole,
      tip, plate, bridge, pressure };
  }

  function play(f: StrokePose, force: number, phrasing: number) {
    const { stance, wrist, pole, tip, plate, bridge, pressure } = target(f, force, phrasing);
    pick.position.copy(tip);
    pick.quaternion.copy(plate);
    rig.solve(arm, wrist, pole, stance);
    holdPick(rig, tip.clone().applyQuaternion(root.quaternion).add(root.position),
      root.quaternion.clone().multiply(plate), relief, exposure);
    spares(rig, stance, pressure, force, bridge);
  }
  return Object.assign(play, { target });
}
