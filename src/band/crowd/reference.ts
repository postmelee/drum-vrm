import type { Pose } from '../../../scripts/audience/floor-rig.mjs';
import { sat, ease, mix } from '../model.ts';
import type { Response } from './drive.ts';
import type { Listener } from './people.ts';
import type { Move, Solo } from './turns.ts';

// The bank contains no filename, pixels, media, face geometry or detector
// weights. Each clip is a single unwrapped performance, cut on source time.
export interface ReferenceClip {
  name: string;
  move: Move;
  beats: 4 | 8;
  seconds: number;
  frames: number[][];
  hand?: [number, number, number, number, number];
}
export interface ReferenceSet {
  version: 1;
  clips: ReferenceClip[];
}

function slope(a: number, b: number) {
  return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
}

// Monotone cubic Hermite. Adjacent identical samples have identically zero
// velocity on both sides. In particular a flat shoe stays anchored, even
// when another limb is interpolated through an extreme wind-up.
export function sampleClip(clip: ReferenceClip, phase: number): Pose {
  const frames = clip.frames,
    last = frames.length - 1;
  const position = sat(phase) * last;
  const k = Math.min(last - 1, Math.floor(position)),
    t = position - k;
  const a = frames[Math.max(0, k - 1)],
    b = frames[k],
    c = frames[k + 1],
    d = frames[Math.min(last, k + 2)];
  const smooth = t * t * (3 - 2 * t),
    m = t * (1 - t) * (1 - t),
    n = t * t * (t - 1);
  const value = (i: number) => {
    const delta = c[i] - b[i];
    if (!delta) return b[i];
    return b[i] + delta * smooth + m * slope(b[i] - a[i], delta) + n * slope(delta, d[i] - c[i]);
  };
  const row = (i: number, width: number) => Array.from({ length: width }, (_, j) => value(i + j));
  let support;
  if (clip.hand) {
    const [side, on, off, x, z] = clip.hand;
    const dt = phase * clip.seconds;
    const weight = ease(1 + Math.min((dt - on) / 0.231, (off - dt) / 0.249));
    if (weight > 0) support = { side, x, z, weight };
  }
  return {
    support,
    hip: row(0, 6),
    lean: value(6),
    roll: value(7),
    yaw: value(8),
    head: row(9, 3),
    arms: [row(12, 6), row(18, 6)],
    feet: [row(24, 7), row(31, 7)],
  };
}

export function selectClip(set: ReferenceSet, solo: Solo) {
  const clips = set.clips.filter(c => c.move === solo.move && c.beats === solo.beats);
  if (!clips.length) return;
  // An identical timeline yields identical choices after a seek. An
  // unmatched 4-beat cue never truncates the middle of an 8-beat turn.
  const pick = Math.abs(Math.round(solo.start * 1000) + solo.section * 17);
  return clips[pick % clips.length];
}

export function referencePose(q: Response, solo: Solo, u: number): Pose | undefined {
  const clip = q.reference && selectClip(q.reference, solo);
  if (clip) return sampleClip(clip, u / solo.beats);
}

// Give moving visitors the source performer's asymmetric arm sweeps and
// torso timing, while the path solver owns forward travel and foot plants.
// Use body-relative angles so a turn in the reference does not spin the
// pelvis of someone who is passing through the opening.
export function passingGesture(p: Listener, q: Response, solos: Solo[]) {
  const bank = q.reference?.clips.filter(c => !c.hand);
  const visits = q.visits?.[p.id];
  if (!bank?.length || !visits?.length) return;
  const motions = visits.flatMap((v, index) => {
    if (solos.some(s => s.start < v.end && s.end > v.start)) return [];
    const clip = bank[(p.id * 13 + v.section * 7 + index * 3) % bank.length];
    const length = Math.min(v.end - v.start - 0.21, clip.seconds * (0.84 + 0.23 * p.shift));
    if (length < 0.68) return [];
    const start = (v.start + v.end - length) * 0.5 + p.delay * 0.43;
    return [{ start, length, clip, side: (p.id + index + v.section) % 2 ? 1 : -1 }];
  });
  if (!motions.length) return;
  return (pose: Pose, t: number) => {
    for (const m of motions) {
      const dt = t - m.start;
      if (dt <= 0) break;
      if (dt >= m.length) continue;
      const ref = sampleClip(m.clip, dt / m.length);
      const energy = ease(Math.min(dt, m.length - dt) / 0.46) * (0.59 + 0.26 * p.mood);
      const twist = (ref.yaw - ref.hip[3]) * m.side;
      const lean = mix(pose.lean, Math.min(59, Math.max(-22, ref.lean)), energy * 0.71);
      pose.hip[4] += 0.42 * (lean - pose.lean);
      pose.lean = lean;
      pose.yaw = mix(pose.yaw, twist, energy * 0.67);
      pose.roll = mix(pose.roll, m.side * ref.roll, energy * 0.77);
      pose.head[0] = mix(pose.head[0], ref.head[0], energy * 0.69);
      pose.head[1] = mix(pose.head[1], m.side * (ref.head[1] - ref.hip[3]), energy * 0.53);
      pose.head[2] = mix(pose.head[2], ref.head[2] * m.side, energy * 0.74);
      for (let i = 0; i < 2; i++) {
        const arm = pose.arms[i],
          to = ref.arms[m.side > 0 ? i : 1 - i];
        for (let j = 0; j < arm.length; j++) arm[j] = mix(arm[j], to[j], energy);
        arm[2] = Math.max(arm[2], 28 * energy);
      }
      break;
    }
  };
}
