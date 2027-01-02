import type { stringPlayer } from './players';
import { v } from './space';

// Look back along the string bed, slightly below the blade, so that both
// bearing fingers and the pick edge remain visible. Track the playing
// area, leaving enough room for the return across the outer courses.
export function gripView(
  player: Pick<ReturnType<typeof stringPlayer>, 'part' | 'pickCentre'>,
  time: number, drift = 0,
) {
  // The bass bridge cover projects in front of the string bed. Move
  // further around the treble edge to see the tip clear the last course.
  const bass = player.part.kind === 'bass';
  const direction = v(0.92 + drift * 0.14, (bass ? -0.63 : -0.44) + drift * 0.2, 0.46 - drift * 0.09);
  return {
    aim: player.pickCentre(time),
    height: (bass ? 0.19 : 0.18) + drift * 0.012,
    direction: direction.normalize(),
  };
}
