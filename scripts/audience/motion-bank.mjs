import { readFileSync, statSync } from 'node:fs';
import { ease, mix } from '../../src/band/model.ts';
import { sampleClip } from '../../src/band/crowd/reference.ts';
import { applyPose, makeRig } from './rig.mjs';
import { moves } from './floor-rig.mjs';

function fail(name) {
  throw new Error('Invalid local audience motion ' + name + '. Check the capture manifest and fit.');
}

export function parseMotion(data) {
  if (data?.version !== 1 || !Array.isArray(data.clips) || !data.clips.length || data.clips.length > 48)
    fail('bank');
  const rig = makeRig();
  const names = new Set();
  const clips = data.clips.map(raw => {
    const { name, move, beats, seconds, frames } = raw ?? {};
    if (typeof name !== 'string' || !/^[a-zA-Z][a-zA-Z0-9_]{0,30}$/.test(name) || names.has(name.toLowerCase()))
      fail('name');
    names.add(name.toLowerCase());
    if (raw.upperOnly !== undefined && typeof raw.upperOnly !== 'boolean') fail(name + ' coverage');
    if (raw.upperOnly && raw.hand !== undefined) fail(name + ' floor support');
    if (
      !Object.hasOwn(moves, move) ||
      typeof move !== 'string' ||
      ![4, 8].includes(beats) ||
      !Number.isFinite(seconds) ||
      seconds < 0.65 ||
      seconds > 12
    )
      fail(name);
    if (!Array.isArray(frames) || frames.length !== 1 + Math.round(seconds * 30)) fail(name);
    for (const [k, frame] of frames.entries()) {
      if (
        !Array.isArray(frame) ||
        frame.length !== 38 ||
        frame.some(x => !Number.isFinite(x) || Math.abs(x) > 3600)
      )
        fail(name);
      if (Math.abs(frame[0]) > 0.4 || Math.abs(frame[2]) > 0.4 || frame[1] < 0.4 || frame[1] > 1.45) fail(name);
      // A fixed pair of placeholder shoes keeps the v1 row shape usable
      // by the study rig. A partially observed person cannot supply steps.
      if (
        raw.upperOnly &&
        (frame.some((v, j) => j >= 24 && v !== frames[0][j]) || [25, 27, 32, 34].some(j => frame[j] !== 0))
      )
        fail(name + ' placeholder feet');
      for (const i of [24, 31]) {
        if (frame[i + 1] < 0 || frame[i + 1] > 1.95 || Math.hypot(frame[i], frame[i + 2]) > 1.35) fail(name);
        const flat = row => row[i + 1] <= 1e-8 && Math.abs(row[i + 3]) < 1e-8;
        const previous = frames[k - 1];
        if (
          previous &&
          flat(previous) &&
          flat(frame) &&
          Math.hypot(previous[i] - frame[i], previous[i + 2] - frame[i + 2]) > 0.001
        )
          fail(name + ' sliding support at frame ' + k);
      }
    }
    const clip = { name, move, beats, seconds, frames };
    if (raw.upperOnly) clip.upperOnly = true;
    if (raw.hand !== undefined) {
      if (!Array.isArray(raw.hand) || raw.hand.length !== 5 || !raw.hand.every(Number.isFinite)) fail(name);
      const [i, a, b, x, z] = raw.hand;
      if (![0, 1].includes(i) || a < 0.61 || b < a || b > seconds - 0.61 || Math.hypot(x, z) > 0.96) fail(name);
      clip.hand = raw.hand;
    }
    for (let k = 0; k <= 2 * (frames.length - 1); k++) {
      const { err } = applyPose(rig, sampleClip(clip, k / (2 * (frames.length - 1))));
      if (!(err < 1e-4)) fail(name + ' frame ' + k / 2);
    }
    return clip;
  });
  return { version: 1, clips };
}

export function readMotion(path) {
  if (path === undefined) return;
  if (!path || statSync(path).size > 12 * 1024 * 1024) fail('file');
  return parseMotion(JSON.parse(readFileSync(path, 'utf8')));
}

// A layer is a set of local joint rotations on this rig. Leave the pelvis,
// legs and translation to a second action. A neutral stance is stored on
// the nodes so that the upper-body animation can be inspected on its own.
export const layerJoints = Object.freeze([
  'Spine',
  'Chest',
  'UpperChest',
  'Neck',
  'Head',
  ...['Left', 'Right'].flatMap(s =>
    ['Shoulder', 'UpperArm', 'LowerArm', 'Hand', 'Grip', 'Tips', 'Thumb'].map(j => s + j),
  ),
]);

export function upperRoutine(clip) {
  if (!clip.upperOnly || clip.hand) fail(clip.name + ' requires an upper-body gesture');
  const start = sampleClip(clip, 0),
    last = sampleClip(clip, 1);
  // Retain the timing of the observed movement. Close it with a separate,
  // unobserved return. Both endpoints of sampleClip have zero velocity.
  const joinSeconds = 0.36;
  const seconds = clip.seconds + joinSeconds;
  function close(t) {
    const w = ease(t / joinSeconds);
    const bend = (a, b) => a.map((x, i) => mix(x, b[i], w));
    return {
      lean: mix(last.lean, start.lean, w),
      roll: mix(last.roll, start.roll, w),
      yaw: mix(last.yaw, start.yaw, w),
      head: bend(last.head, start.head),
      arms: last.arms.map((a, i) => bend(a, start.arms[i])),
    };
  }
  return {
    name: clip.name,
    upperOnly: true,
    recordedSeconds: clip.seconds,
    beats: clip.beats,
    seconds,
    sampleRate: 240,
    pose(beat) {
      const t = (beat / clip.beats) * seconds;
      const { lean, roll, yaw, head, arms } =
        t <= clip.seconds || t >= seconds
          ? sampleClip(clip, t >= seconds ? 0 : t / clip.seconds)
          : close(t - clip.seconds);
      return {
        lean,
        roll,
        yaw,
        head,
        arms,
        hip: [0, 0.86, -0.012, 0, 0, 0],
        feet: [1, -1].map(s => [s * 0.176, 0, s * 0.042, 0, s * 9, 0, 0]),
      };
    },
  };
}

// Fit both halves on the same rig. The lower body always runs at the
// recorded rate. Choose the shortest whole number of steps that lets the
// arm phrase loop at most 15% faster or slower. Rounding the phrase count
// is within that bound once the take spans 4 complete arm cycles.
export function combineMotion(step, upper) {
  if (step.upperOnly || step.hand || !upper.upperOnly)
    fail('use a step without hand support and an upper-body layer');
  if (![step, upper].every(c => c.seconds >= 0.65 && c.seconds <= 12)) fail('duration');
  const legs = loopRoutine(step),
    layer = upperRoutine(upper);
  let steps = 0,
    gestures,
    seconds;
  do {
    seconds = ++steps * legs.seconds;
    gestures = Math.max(1, Math.round(seconds / layer.seconds));
  } while (Math.abs((gestures * layer.seconds) / seconds - 1) > 0.15);
  const beats = steps * legs.beats;
  return {
    name: step.name + '-' + upper.name,
    pair: { step: step.name, upper: upper.name, steps, gestures },
    seconds,
    beats,
    sampleRate: Math.round(legs.seconds * legs.sampleRate) / legs.seconds,
    pose(beat) {
      const cycle = beat / legs.beats;
      const time = (beat / beats) * gestures;
      const base = legs.pose((cycle - Math.floor(cycle)) * legs.beats);
      const top = layer.pose((time - Math.floor(time)) * layer.beats);
      return { ...top, hip: base.hip, feet: base.feet, upperLocal: true };
    },
  };
}

// Close independent GLBs with a two-foot weight transfer at the edit.
// End headings stay on the same revolution as the last measured sample.
export function loopRoutine(clip) {
  if (clip.upperOnly) fail(clip.name + ' requires a full-body clip for a solo loop');
  const end = 360 * Math.round(clip.frames.at(-1)[3] / 360);
  return {
    name: clip.name,
    beats: clip.beats,
    seconds: clip.seconds,
    sampleRate: 240,
    pose(beat) {
      const u = beat / clip.beats;
      const p = sampleClip(clip, u);
      const dt = Math.min(u, 1 - u) * clip.seconds;
      const w = ease(dt / 0.33);
      if (w === 1) return p;
      const yaw = u > 0.5 ? end : 0;
      const blend = (a, b, t = w) => a.map((v, j) => mix(v, b[j], t));
      const hip = blend([0, 0.835, -0.014, yaw, 11, 0], p.hip);
      hip[1] -= 0.018 * Math.sin(w * Math.PI);
      return {
        hip,
        lean: mix(19, p.lean, w),
        roll: p.roll * w,
        yaw: mix(yaw, p.yaw, w),
        head: blend([11, yaw, 0], p.head),
        arms: p.arms.map(a => {
          // Open the elbow and relax upper-arm rotation while a knee rises.
          // Return to the captured arm before the next swing.
          const arm = blend([10, 26, 74, 12, -3, 0], a);
          const arc = 4 * w * (1 - w);
          arm[1] += 14 * arc;
          arm[3] -= 18 * arc;
          return arm;
        }),
        feet: p.feet.map((f, i) => {
          const s = i === 0 ? 1 : -1,
            k = ease((w - (i ? 0.15 : 0)) / 0.85);
          const step = blend([s * 0.175, 0, s * 0.043, 0, yaw + s * 10, 0, 0], f, k);
          step[1] += 0.053 * Math.sin(Math.PI * k);
          // Leave the shoes room to pass in pelvis space. Only the
          // airborne transfer widens. Both plants stay fixed.
          const arc = 0.062 * s * 4 * k * (1 - k);
          const heading = (hip[3] * Math.PI) / 180;
          step[0] += arc * Math.cos(heading);
          step[2] -= arc * Math.sin(heading);
          return step;
        }),
      };
    },
  };
}
