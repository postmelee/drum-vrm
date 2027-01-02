import { steps, crowdPulse } from './steps.mjs';
import { mosh } from './mosh.mjs';
import { wrap, sine } from './curves.mjs';

// Reference cut windows are estimates on a moving single-camera view.
// A relayed phrase keeps the other person present during the solos.
// Each cue gives its in/out, source loop and a local beat map.
const cues = [
  [
    [3.47, 9.02, steps[0], s => 1.81 + (s - 4.13) / 0.602],
    [14.44, 19.76, steps[2], s => 3.51 + (s - 16.58) / 0.608],
    [
      25.66,
      33.61,
      mosh[0],
      s => {
        const dt = s - 30.66;
        // The last sweep hangs longer than the approach to the spin.
        const u = Math.max(0, Math.min(1, (dt + 0.54) / 1.08));
        return 8.89 + dt * (1.944 - 0.462 * u * u * (3 - 2 * u));
      },
    ],
  ],
  [
    [9.02, 14.44, steps[1], s => 1.426 + (s - 9.52) / 0.543],
    [19.76, 25.66, steps[3], s => 1.414 + (s - 20.016) / 0.708],
    [33.61, 43.52, mosh[1], s => 0.63 + (s - 33.86) / 0.746],
  ],
];
function fade(t) {
  const v = Math.max(0, Math.min(1, t));
  return v * v * v * (10 - 15 * v + 6 * v * v);
}
const blend = (a, b, f) => a + (b - a) * f;
const mix = (a, b, f) => a.map((v, i) => blend(v, b[i], f));

function relay(i, second) {
  const t = wrap(second, 44);
  const p = crowdPulse.pose((t * 72) / 44 + i * 0.23);
  const watching = fade((t - 2.89) / 0.55) * fade((43.99 - t) / 0.48);
  p.head[1] += (i ? -29 : 37) * watching;
  p.head[0] += 8 * watching;
  p.arms[1][0] += 18 * (1 - watching);
  p.arms[1][1] += 6 * sine((t * 5) / 44);
  const span = 0.455;
  for (const [start, end, routine, map] of cues[i]) {
    if (t <= start - span || t >= end + span) continue;
    const entering = t < start;
    const active = t >= start && t <= end;
    const edge = entering ? start : end;
    const distance = Math.abs(t - edge);
    // Brief anticipation/release at the edit. Ease the source phase
    // outside its visible range so the motion keeps its incoming tangent.
    const at = active ? t : edge + (entering ? -1 : 1) * 0.096 * (1 - Math.exp(-distance / 0.096));
    const d = routine.pose(map(at));
    if (active) return d;
    const turn = Math.round(d.hip[3] / 360) * 360;
    p.hip[3] += turn;
    p.yaw += turn;
    p.head[1] += turn;
    const f = 1 - distance / span,
      w = fade(f);
    const hip = mix(p.hip, d.hip, w);
    hip[1] -= 0.035 * Math.sin(w * Math.PI);
    const feet = d.feet.map((foot, j) => {
      const still = p.feet[j].slice();
      still[4] += Math.round(foot[4] / 360) * 360;
      const step = fade((f - (j === 0 ? 0.02 : 0.445)) / 0.53);
      const pos = mix(still, foot, step);
      pos[1] += 0.071 * Math.sin(step * Math.PI);
      return pos;
    });
    return {
      hip,
      feet,
      head: mix(p.head, d.head, w),
      yaw: blend(p.yaw, d.yaw, w),
      lean: blend(p.lean, d.lean, w),
      roll: blend(p.roll, d.roll, w),
      arms: p.arms.map((a, j) => {
        const out = mix(a, d.arms[j], w);
        out[1] += 18 * Math.sin(w * Math.PI);
        return out;
      }),
    };
  }
  return p;
}
// The time remap through the spinning kick needs denser sub-frame samples
// than the constant-rate loops to preserve foot contact during playback.
export const solos = [0, 1].map(i => ({
  name: 'Duel',
  beats: 44,
  seconds: 44,
  sampleRate: 240,
  pose: t => relay(i, t),
}));
