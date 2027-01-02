import { Quaternion, QuaternionKeyframeTrack, VectorKeyframeTrack, Vector3 } from 'three';
import { mix } from '../../src/band/model.ts';
import { makeRig, applyPose } from './rig.mjs';

// Include a posed still for tools that open a skin with no action playing.
export function firstFrame(bones, tracks, prefix = '') {
  for (const track of tracks) {
    const [name, key] = track.name.slice(prefix.length).split('.');
    bones[name][key].fromArray(track.values);
  }
}
// Retain every change above a tolerance measured at the source samples.
// Quaternion endpoints stay on the same hemisphere. Long rotations
// keep intermediate keys so a reader cannot take the short path back.
function thin(samples, rate, tolerance, rotation, locked) {
  const width = rotation ? 4 : 3;
  const last = samples.length / width - 1;
  const keep = new Uint8Array(last + 1);
  keep[0] = keep[last] = 1;
  const pending = [0, last],
    interp = new Float64Array(width);
  while (pending.length) {
    const b = pending.pop(),
      a = pending.pop();
    if (b === a + 1) continue;
    let error = tolerance * tolerance,
      pivot = -1;
    if (rotation) {
      let dot = 0;
      for (let k = 0; k < 4; k++) dot += samples[4 * a + k] * samples[4 * b + k];
      if (dot < 0.17) pivot = (a + b) >> 1;
    }
    if (pivot < 0)
      for (let j = a + 1; j < b; j++) {
        const u = (j - a) / (b - a);
        if (rotation) Quaternion.slerpFlat(interp, 0, samples, a * 4, samples, b * 4, u);
        else for (let k = 0; k < 3; k++) interp[k] = mix(samples[a * 3 + k], samples[b * 3 + k], u);
        let diff = 0;
        for (let k = 0; k < width; k++) diff += (samples[width * j + k] - interp[k]) ** 2;
        if (diff > error) {
          error = diff;
          pivot = j;
        }
      }
    if (pivot > 0) {
      keep[pivot] = 1;
      pending.push(a, pivot, pivot, b);
    }
  }
  // Retain both sides of a loaded contact. Accepting a small loss
  // independently at each joint can separate the palms at the sleeve.
  for (const { start, end } of locked)
    keep.fill(1, Math.max(0, Math.floor(start * rate) - 1), Math.ceil(end * rate) + 2);
  const times = [],
    values = [];
  for (let i = 0; i <= last; i++)
    if (keep[i]) {
      times.push(i / rate);
      for (let k = 0; k < width; k++) values.push(samples[i * width + k]);
    }
  return [times, values];
}

const up = new Vector3(0, 1, 0);
// A 40 s loop and a short, non-repeating excerpt use the same sampler.
// Use an integral number of intervals so a sub-frame trim keeps both ends.
export function bodyTracks(p, sample, prefix, duration, precise, locked) {
  if (!(duration > 0 && Number.isFinite(duration))) throw Error('Invalid animation length');
  const rig = makeRig();
  const bones = Object.values(rig.bones).filter(b => !b.name.endsWith('Toes'));
  const frames = Math.ceil((precise || locked.length ? 240 : 120) * duration),
    rate = frames / duration;
  const place = new Quaternion(),
    home = sample(p.id, 0).mark;
  const positions = new Float32Array((frames + 1) * 3);
  const channels = bones.map(() => ({ values: new Float32Array((frames + 1) * 4), last: new Quaternion() }));
  for (let i = 0; i <= frames; i++) {
    const { mark, pose } = sample(p.id, i / rate);
    const { err } = applyPose(rig, pose);
    if (!(err < 0.0001)) throw Error(prefix + ' unreachable step at ' + i / rate);
    place.setFromAxisAngle(up, mark.yaw);
    // The unskinned parent handles scale and placement once. Only
    // the pelvis gets world travel. All other rotations are local.
    const hips = rig.bones.Hips;
    hips.position.applyQuaternion(place);
    hips.position.x += (mark.x - home.x) / p.scale;
    hips.position.z += (mark.z - home.z) / p.scale;
    hips.position.toArray(positions, i * 3);
    hips.quaternion.premultiply(place);
    for (const [j, bone] of bones.entries()) {
      const q = bone.quaternion;
      const { last, values } = channels[j];
      if (i && last.dot(q) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
      if (!(Math.abs(q.lengthSq() - 1) < 1e-6) || (i && last.angleTo(q) > 0.88))
        throw Error(prefix + bone.name + ' turn at ' + i / rate);
      q.toArray(values, i * 4);
      last.copy(q);
    }
  }
  const tracks = [
    new VectorKeyframeTrack(prefix + 'Hips.position', ...thin(positions, rate, 0.00017, false, locked)),
  ];
  for (const [j, b] of bones.entries()) {
    const lower = /Leg|Hips|Foot/.test(b.name);
    const tolerance = lower ? 0.000149 : precise ? 0.00048 : 0.0019;
    const track = thin(channels[j].values, rate, tolerance, true, locked);
    tracks.push(new QuaternionKeyframeTrack(prefix + b.name + '.quaternion', ...track));
  }
  return { tracks, home };
}
