import { MathUtils, Vector3 } from 'three';
import { pedalToolRotation } from './pedal-frame';
import type { HumanoidCalibration } from './rig-humanoid';
import type { KitPiece, RigProfile } from './types';

function meanArm(body: RigProfile) {
  const [[a, b], [c, d]] = body.lengths;
  return (a + b + c + d) / 2;
}

function shoulder(body: RigProfile, axis: 1 | 2) {
  return (body.roots[0][axis] + body.roots[1][axis]) / 2 - body.pelvis[axis];
}

/** Bound the additional translation by the smaller knee reserve. The sole
 * follows the source board rotation, even when the avatar has longer shoes. */
function pedalReserve(seat: HumanoidCalibration, source: RigProfile, body: RigProfile,
  limb: 2 | 3, piece: KitPiece, soleDepth?: number) {
  const hip = new Vector3(...body.roots[limb]).sub(new Vector3(...body.pelvis))
    .add(new Vector3(0, seat.seatHeight, seat.seatForward));
  const sole = new Vector3(...body.gripOffsets[limb]);
  if (soleDepth !== undefined) sole.y = -soleDepth;
  sole.add(new Vector3(...body.tipOffsets[limb]));
  // equipment::pedal_contact rotates the socket 130 mm ahead and 12 mm
  // above the hinge. With the native neutral sole, the ankle follows the
  // same arc. Bound its displacement through the full 0.18 rad release.
  const base = source.contactRotations[limb];
  const radius = base[0] === 0 && base[1] === 0 && base[2] === 0
    ? Math.hypot(.012 - sole.y, .13 - sole.z)
    : Math.hypot(.012, .13) + sole.length();
  const travel = 2 * Math.sin(.09) * radius;
  const ankle = new Vector3(...piece.position).sub(sole.applyQuaternion(pedalToolRotation(piece, base)));
  const distance = ankle.distanceTo(hip), [a, b] = body.lengths[limb];
  return Math.min(.97 * (a + b) - distance, distance - Math.abs(a - b) - 1e-6) - travel;
}

/** Fit only the displayed pelvis. Recover room in front of a short torso
 * by trading some of its forward advance for a small rise. */
export function sharedModelSeat(seat: HumanoidCalibration, source: RigProfile, body: RigProfile,
  kit?: readonly KitPiece[], soleDepths?: readonly [number, number]): HumanoidCalibration {
  const shortfall = meanArm(source) - meanArm(body);
  const advance = MathUtils.clamp(.5 * shortfall + shoulder(source, 2) - shoulder(body, 2), 0, .12);
  const result = { ...seat, seatForward: Math.min(.5, seat.seatForward + advance) };
  const left = kit?.find(piece => piece.id === 'pedalHat'), right = kit?.find(piece => piece.id === 'kick');
  if (!left || !right || body.bodyGeometry?.source !== 'mesh-estimate') return result;
  const rise = Math.min(.010, 1.2 - seat.seatHeight, .05 * (shoulder(source, 1) - shoulder(body, 1)));
  const retreat = Math.min(.022, result.seatForward - seat.seatForward, .125 * shortfall);
  if (rise <= 0 || retreat <= 0) return result;
  const room = Math.min(pedalReserve(result, source, body, 2, left, soleDepths?.[0]),
    pedalReserve(result, source, body, 3, right, soleDepths?.[1]));
  const weight = MathUtils.clamp(room / Math.hypot(rise, retreat), 0, 1);
  result.seatHeight += rise * weight;
  result.seatForward -= retreat * weight;
  return result;
}
