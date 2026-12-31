// Bind-space metres from the audience centreline. The complete short
// sleeve hem runs from 356 to 378 mm. Include the inner ring too, even
// after positions are rounded to Float32 and crossings are interpolated.
// A one-micrometre guard expands the tested strip towards the shoulder.
export const sleeveEdge = 0.356 - 1e-6;

// A non-integral frame count or Float32 key time can move playback
// off the input grid. Keep the actual keys, their midpoints and the
// independent playback clock. LoopOnce also evaluates the final pose.
export function soloProbeTimes(clip) {
  const samples = new Set([0, clip.duration]);
  for (const { times } of clip.tracks) {
    for (let i = 0; i < times.length; i++) {
      samples.add(times[i]);
      if (i) samples.add((times[i - 1] + times[i]) / 2);
    }
  }
  for (let i = 1; i < 480 * clip.duration; i++) samples.add(i / 480);
  return [...samples].sort((a, b) => a - b);
}
