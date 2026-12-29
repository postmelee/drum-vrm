import type { Placement } from './human';
import { drumPlatform } from './venue/shapes';

interface Layout {
  placements: Placement[];
  amps: number[];
  front: Placement;
}

/**
 * Stage space, metres. Leave the centre line clear enough to see the kit.
 * Cabinets stand beside the riser. Cable endpoints and pools of light
 * inherit these placements from the players, including in small ensembles.
 */
export function lineup(count: number, voice: boolean): Layout {
  if (!Number.isInteger(count) || count < 1 || count > 3) throw Error('Expected one to three string parts.');
  const flank = drumPlatform.halfWidth + 0.42;
  const front = {
    x: count === 3 ? -0.7 : count === 2 ? -0.37 : 0.82,
    z: 2.6,
    yaw: count === 3 ? 0.087 : count === 2 ? 0.06 : -0.087,
  };
  if (count === 1) {
    const x = voice ? -1.18 : -0.96;
    return { front, placements: [{ x, z: 2.02, yaw: 0.115 }], amps: [-flank - 0.27] };
  }
  if (count === 2) {
    const spread = voice ? 1.7 : 1.37;
    const shift = voice ? -0.18 : 0;
    return {
      front,
      placements: [
        { x: shift - spread, z: 1.98, yaw: 0.145 },
        { x: shift + spread, z: 1.87, yaw: -0.155 },
      ],
      amps: [-flank - 0.5, flank + 0.5],
    };
  }
  return {
    front,
    placements: [
      { x: -2.2, z: 1.8, yaw: 0.16 },
      { x: voice ? 1 : 0.55, z: 2.05, yaw: -0.09 },
      { x: 2.5, z: 1.55, yaw: -0.23 },
    ],
    amps: [-2.65, flank, 3.15],
  };
}
