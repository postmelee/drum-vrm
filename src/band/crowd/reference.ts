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
  upperOnly?: boolean;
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
  const clips = set.clips.filter(c => !c.upperOnly && c.move === solo.move && c.beats === solo.beats);
  if (!clips.length) return;
  // An identical timeline yields identical choices after a seek. An
  // unmatched 4-beat cue never truncates the middle of an 8-beat turn.
  const pick = Math.abs(Math.round(solo.start * 1000) + solo.section * 17);
  return clips[pick % clips.length];
}

// Different people load a turn early or late. Remap all channels with
// one monotone clock, pinning both blends and the entire hand plant.
// At most 165 ms and a slope change bounded by 0.072 * pi.
export function phrasePhase(clip: ReferenceClip, solo: Solo, phase: number, p: Listener) {
  const span = solo.end - solo.start;
  if (span <= 0.69) return phase;
  let low = 0.34 / span,
    high = 1 - 0.35 / span;
  if (clip.hand) {
    const on = (clip.hand[1] - 0.231) / clip.seconds,
      off = (clip.hand[2] + 0.249) / clip.seconds;
    if (phase < on) high = Math.min(high, on);
    else if (phase > off) low = Math.max(low, off);
    else return phase;
  }
  if (phase <= low || phase >= high) return phase;
  const weight = Math.sin((Math.PI * (phase - low)) / (high - low)) ** 2;
  const effort = 0.71 * Math.cos(p.phase) + 0.21 * p.handed + 0.08 * Math.sin(solo.section + p.roll);
  return phase + effort * weight * Math.min(0.165 / span, 0.072 * (high - low));
}

export function referencePose(q: Response, solo: Solo, u: number, p?: Listener): Pose | undefined {
  const clip = q.reference && selectClip(q.reference, solo);
  if (clip) return sampleClip(clip, p ? phrasePhase(clip, solo, u / solo.beats, p) : u / solo.beats);
}

export interface Accent {
  start: number;
  end: number;
  clip: ReferenceClip;
  side: number;
  power: number;
  passing: boolean;
  slice?: number;
  room?: [left: number, right: number, forward: number, step: number][];
}

// Divide each crossing at catches and planted solos. An entering
// dancer can use a pickup and leave with a different arm phrase.
// Retain the source tempo on a short pickup by using its middle.
type Interval = { start: number; end: number };
export function visits(p: Listener, q: Response, solos: Solo[], protectedTimes: Interval[] = []): Accent[] {
  const bank = q.reference?.clips.filter(c => !c.hand) ?? [];
  const row = q.visits?.[p.id];
  if (!bank.length || !row?.length) return [];
  const reserved = [...solos, ...protectedTimes].sort((a, b) => a.start - b.start);
  const marks: Accent[] = [];
  for (const v of row) {
    let cursor = v.start + 0.075;
    const finish = v.end - 0.075;
    function phrase(end: number) {
      const gap = end - cursor;
      if (gap < 0.96) return;
      const last = marks.at(-1);
      const alternatives = bank.filter(c => c.move !== last?.clip.move);
      const options = alternatives.length ? alternatives : bank;
      const seed = p.phase * 1.21 + v.section * 0.158 + p.shift * 5 + marks.length * 0.618034;
      const clip = options[Math.floor((seed - Math.floor(seed)) * options.length)];
      const full = clip.seconds * (0.86 + 0.22 * p.shift);
      const length = Math.min(gap, full * 1.073);
      const start = cursor + (gap - length) * (0.42 + p.delay * 0.56);
      marks.push({
        start,
        end: start + length,
        clip,
        slice: Math.min(1, length / full),
        side: (p.id + marks.length + v.section) % 2 ? 1 : -1,
        power: 0.65 + 0.27 * p.mood,
        passing: true,
      });
    }
    for (const h of reserved) {
      if (h.end < cursor || h.start > finish) continue;
      phrase(h.start - 0.12);
      cursor = h.end + 0.14;
    }
    phrase(finish);
  }
  return marks;
}

const { sin, tanh, abs, min, max } = Math;

// Preserve the asymmetric swing in a crowd by bending the elbow near
// the ribs, shortening the horizontal reach and keeping the wrist above
// the waist. A free side can open up without extending the other one.
function shoulder(a: number[], arm: number[], room: number, forward: number, k: number) {
  if (room < 1) {
    const [reach, out, fold, swivel, hand, sweep] = arm;
    const swing = tanh((reach - 12) / 61);
    const bent = [
      mix(7 + 27 * swing, reach, 0.58 * forward),
      6 + 5 * tanh((out - 21) / 36),
      mix(95 + 24 * tanh((fold - 49) / 61) + 10 * swing, fold, 0.48 * forward),
      33 + 12 * tanh((swivel - 20) / 49),
      hand,
      8 * tanh(sweep / 30),
    ];
    arm = arm.map((v, j) => mix(bent[j], v, room));
  }
  for (let j = 0; j < a.length; j++) a[j] = mix(a[j], arm[j], k);
  a[2] = max(a[2], 28 * k);
}

// A running visitor keeps both footfalls. For a slower listener, borrow
// the clip's vertical step and transfer weight to the opposite foot.
// The path solver keeps each ankle's XZ anchor and the timing of jumps.
function stamp(pose: Pose, ref: Pose, side: number, k: number) {
  const difference = side * (ref.feet[0][1] - ref.feet[1][1]);
  const up = difference > 0 ? 0 : 1;
  const planted = 1 - ease(pose.feet[1 - up][1] / 0.074);
  const lift = k * planted * tanh(abs(difference) / 0.22);
  pose.feet[up][1] += 0.127 * lift;
  pose.hip[0] += (up ? 1 : -1) * 0.048 * lift;
  const dip = min(0.138, max(-0.022, 0.921 - ref.hip[1]));
  pose.hip[1] -= k * (1 - ease(min(pose.feet[0][1], pose.feet[1][1]) / 0.074)) * 0.58 * dip;
  pose.hip[2] -= k * 0.042 * tanh(ref.lean / 42);
  pose.hip[3] += k * side * 16 * sin((ref.hip[3] * Math.PI) / 180);
}

// The reference goal stays in body coordinates. An unwrapped spin in a
// clip never rotates a listener through the person standing beside them.
export function passingGesture(p: Listener, q: Response, solos: Solo[], motions = visits(p, q, solos)) {
  if (!motions.length) return;
  return (pose: Pose, t: number) => {
    for (const m of motions) {
      if (t <= m.start) break;
      if (t >= m.end) continue;
      const phase = (t - m.start) / (m.end - m.start);
      const ref = sampleClip(m.clip, 0.5 + (phase - 0.5) * (m.slice ?? 1));
      const energy = m.power * ease(min(t - m.start, m.end - t) / min(0.46, (m.end - m.start) * 0.39));
      if (energy <= 0) break;
      function room(i: number) {
        if (!m.room) return 1;
        const at = phase * (m.room.length - 1);
        const j = min(m.room.length - 2, Math.floor(at));
        return mix(m.room[j][i], m.room[j + 1][i], ease(at - j));
      }
      const span = room(2);
      const twist = (ref.yaw - ref.hip[3]) * m.side;
      // A low dip can carry the face into a tucked wrist as two
      // dancers cross diagonally. Check both flanks before bowing.
      const flank = min(room(0), room(1));
      const bend = min(28 + 8 * span + 23 * flank, max(-22, ref.lean));
      const lean = mix(pose.lean, bend, energy * (0.56 + 0.15 * span));
      if (!m.clip.upperOnly) pose.hip[4] += 0.42 * (lean - pose.lean);
      pose.lean = lean;
      pose.yaw = mix(pose.yaw, twist, energy * (0.53 + 0.14 * span));
      pose.roll = mix(pose.roll, m.side * ref.roll, energy * (0.53 + 0.24 * span));
      pose.head[0] = mix(pose.head[0], ref.head[0], energy * 0.69);
      pose.head[1] = mix(pose.head[1], m.side * (ref.head[1] - ref.hip[3]), energy * 0.53);
      pose.head[2] = mix(pose.head[2], ref.head[2] * m.side, energy * 0.74);
      for (let i = 0; i < 2; i++) {
        const arm = ref.arms[m.side > 0 ? i : 1 - i];
        shoulder(pose.arms[i], arm, room(i), span, energy);
      }
      if (!m.passing && !m.clip.upperOnly) stamp(pose, ref, m.side, energy * room(3));
      break;
    }
  };
}
