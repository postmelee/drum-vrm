import { readFileSync, statSync } from 'node:fs';
import { ease, mix } from '../../src/band/model.ts';
import { sampleClip } from '../../src/band/crowd/reference.ts';
import { applyPose, makeRig } from './rig.mjs';
import { moves } from './floor-rig.mjs';

function fail(name) {
  throw new Error('Invalid local audience motion ' + name + '. Check the capture manifest and fit.');
}

export function parseMotion(data) {
  if (data?.version !== 1 || !Array.isArray(data.clips) || !data.clips.length || data.clips.length > 48) fail('bank');
  const rig = makeRig();
  const names = new Set();
  const clips = data.clips.map(raw => {
    const { name, move, beats, seconds, frames } = raw ?? {};
    if (typeof name !== 'string' || !/^[a-zA-Z][a-zA-Z0-9_]{0,30}$/.test(name) || names.has(name.toLowerCase()))
      fail('name');
    names.add(name.toLowerCase());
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
      if (!Array.isArray(frame) || frame.length !== 38 || frame.some(x => !Number.isFinite(x) || Math.abs(x) > 3600))
        fail(name);
      if (Math.abs(frame[0]) > 0.4 || Math.abs(frame[2]) > 0.4 || frame[1] < 0.4 || frame[1] > 1.45) fail(name);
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

// Close independent GLBs with a two-foot weight transfer at the edit.
// End headings stay on the same revolution as the last measured sample.
export function loopRoutine(clip) {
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
        arms: p.arms.map(a => blend([9, 13, 58, 23, 0, 0], a)),
        feet: p.feet.map((f, i) => {
          const s = i === 0 ? 1 : -1,
            k = ease((w - (i ? 0.15 : 0)) / 0.85);
          const step = blend([s * 0.175, 0, s * 0.043, 0, yaw + s * 10, 0, 0], f, k);
          step[1] += 0.053 * Math.sin(Math.PI * k);
          return step;
        }),
      };
    },
  };
}
