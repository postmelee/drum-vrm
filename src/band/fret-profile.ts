import type { PlayerRig } from './human';
import type { GripShape } from './palm';
import { ease, mix } from './model';

// Ratios describe the fretting hand, independent of standing height,
// VRM version, wrist origin or whether the player has long forearms.
export function handProfile(digits: PlayerRig['fingers']['left']) {
  const length = digits.map(({ limb, tip }) => limb.lengths[0] + limb.lengths[1] + tip);
  const width = digits[1].offset.distanceTo(digits[4].offset);
  return {
    wide: ease((width - 0.042) / 0.007),
    shortThumb: ease((1.31 - length[0] / length[1]) / 0.26),
    digit: length[1],
    reach: length[2],
    span: width,
  };
}

export type HandProfile = ReturnType<typeof handProfile>;
export type Bearing = { shape: GripShape; unwind: number };

// Candidate poses are evaluated against the skin once per chord. The
// same wrist remains available on repeated notes and held open strings.
export function handBearings(hand: HandProfile, bar: boolean, hasOpen: boolean) {
  const result: Bearing[] = [];
  const reach = Math.max(-0.004, Math.min(0.006, (hand.reach - 0.07) * 0.6));
  const add = (tilt: number, drop: number, depth: number, roll: number, yaw: number,
    unwind = 0, back = -0.005, tuck = 0.008) => {
    const z = -0.025 - hand.shortThumb * 0.006;
    result.push({ shape: [tilt, drop, 0.08, depth, back, z, tuck, roll, yaw], unwind });
  };
  if (bar) {
    add(0.47, 0.046, 0.016, 0, 0.015, 0, -0.003, 0.009);
    add(0.43, 0.043, 0.014, 0.02, -0.09);
    add(0.55, 0.046, 0.018, -0.13, -0.05, 0, -0.003, 0.012);
    add(0.61, 0.044, 0.012, -0.035, 0.105, 0, 0.002, 0.009);
    add(0.39, 0.043, 0.015, 0.18, 0.16, 0, 0.002);
  } else {
    const angle = mix(0.18, 0.258, hand.wide);
    add(angle, 0.047 + reach, 0.015, -0.08, -0.03, 0.78);
    add(angle, 0.049 + reach, 0.013, -0.165, -0.04, 0.67);
    add(0.265, 0.047 + reach, 0.011, 0.02, -0.04, 0.43, -0.007);
    add(0.31, 0.051, 0.014, -0.12, 0.14, 0.81, -0.007);
    if (hasOpen) {
      add(0.34, 0.053, 0.017, -0.055, -0.025, 0.87, -0.009);
      add(0.285, 0.0435, 0.02, 0, 0.1, 0.96);
      add(0.34, 0.053, 0.017, -0.05, -0.25, 1, 0.001, 0.012);
    }
    if (hasOpen) add(0.187, 0.041, 0.0205, 0.245, 0.285, 0.61, -0.0075, 0.01);
    add(0.34, 0.0495, 0.016, -0.08, -0.01, 0.37, -0.003);
    add(0.325, 0.044, 0.018, -0.25, 0, 0.46, -0.005);
    add(0.245, 0.05, 0.019, -0.29, -0.22, 0.77, -0.008);
    // Turn the outside knuckles towards the board to let the little
    // finger work alone without folding the ring finger underneath it.
    add(0.18, 0.0455, 0.016, -0.24, -0.025, 0.6, 0.0025, 0.007);
    add(0.235, 0.054, 0.0195, -0.28, -0.265, 0.33, -0.004);
    add(0.165, 0.0425, 0.0175, -0.18, -0.045, 0.44, -0.001, 0.01);
    add(0, 0.046, 0.0175, -0.27, -0.255, 0.89, -0.004, 0.01);
    add(0.02, 0.0415, 0.013, 0.03, -0.18, 0.77, 0.002);
    // Bring a shorter palm round the underside of the board instead
    // of pushing its inside edge against the upper strings.
    if (hand.digit < 0.066) {
      add(-0.12, 0.0535, 0.0215, -0.48, -0.045, 0.2, 0.002);
      add(0.005, 0.0455, 0.0255, -0.55, -0.24, 0.02, -0.002);
      add(-0.07, 0.0505, 0.019, -0.31, -0.455, 0.68, 0.003, 0.01);
      add(0.02, 0.0515, 0.0155, -0.335, -0.395, 0.63, 0.005);
    }
    if (hand.span > 0.05) add(-0.085, 0.054, 0.0155, -0.11, -0.375, 0.59, -0.002);
  }
  return result;
}
