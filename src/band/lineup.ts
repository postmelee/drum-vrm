import type { Placement } from './human';
import { selectStageOrder, stageOrderCode, type StageCast } from './stage-order';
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
export function lineup(count: number, voice: boolean, player?: number): Layout {
  if (!Number.isInteger(count) || count < 1 || count > 3) throw Error('Expected one to three string parts.');
  const flank = drumPlatform.halfWidth + 0.42;
  if (player !== undefined) {
    if (!voice || !Number.isInteger(player) || player < 0 || player >= count)
      throw Error('Expected a singing string player.');
    const front = { x: -0.48, z: 2.45, yaw: 0.045 };
    // Keep track indices stable. Route the lead's cable to the inner
    // cabinet, leaving the far player a direct run down the left wing.
    const wings = [
      { x: -2.18, z: 1.82, yaw: 0.16, amp: -flank - 1.08 },
      { x: 1.64, z: 2.015, yaw: -0.16, amp: flank + 0.68 },
    ];
    const others = wings.slice(3 - count);
    const positions = Array.from({ length: count }, (_, i) =>
      i === player ? { ...front, amp: -flank - 0.08 } : others.shift()!,
    );
    return {
      front,
      placements: positions.map(({ x, z, yaw }) => ({ x, z, yaw })),
      amps: positions.map(p => p.amp),
    };
  }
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

// The slot carries both the player's stance and the matching amplifier.
// Return arrays in TAB order so no model, fingering or camera index changes.
export function stageLineup(
  show: StageCast & { voice: readonly unknown[] },
  requested?: string | null,
) {
  const order = selectStageOrder(show, requested);
  const layout = lineup(order.length, show.voice.length > 0, show.vocalPlayer);
  const slots = layout.placements
    .map((placement, i) => ({ placement, amp: layout.amps[i] }))
    .sort((a, b) => a.placement.x - b.placement.x);
  const assigned = show.parts.map((_, i) => slots[order.indexOf(i)]);
  return {
    front: layout.front,
    placements: assigned.map(s => s.placement),
    amps: assigned.map(s => s.amp),
    order: stageOrderCode(order),
  };
}
