import { Quaternion, QuaternionKeyframeTrack, VectorKeyframeTrack, Vector3 } from 'three';
import { mix, ease } from '../../src/band/model.ts';
import { hz, opening } from '../../src/band/crowd/drive.ts';
import { listeners, centerZ } from '../../src/band/crowd/people.ts';
import { closeLoop, planPaths, pathReader } from '../../src/band/crowd/flow.ts';
import { choreograph } from '../../src/band/crowd/choreography.ts';
import { planPushes } from './pushes.mjs';
import { guardPlan } from './guard.mjs';
import { planSteps } from './tread.mjs';
import { makeRig, applyPose } from './rig.mjs';

// Standalone silent loop. No take, recorded sound, or avatar needed.
// The two handles let steps on either side of the edit see one another.
export const duration = 40;
const pad = 4;

export function clubPlan(reference) {
  const people = listeners();
  for (const p of people) p.period = duration / Math.round(duration / p.period);
  const beat = Array.from({ length: (duration + pad * 2) * hz }, (_, i) => (i / hz - pad) * 2);
  const drive = beat.map(b => {
    const enter = ease((b - 6) / 3),
      exit = ease((69 - b) / 3);
    return 0.109 + enter * exit * (0.694 + 0.12 * Math.cos(0.185 * b) + 0.067 * Math.sin(0.47 * b));
  });
  const impact = beat.map((b, k) => (Math.abs(Math.round(b) - b) < 0.001 ? drive[k] : 0));
  const cues = { reference, returnHome: true, beat, drive, impact, ...opening(drive) };
  if (cues.bursts.length !== 1) throw Error('Expected one complete opening');
  // Seed the next lap from a full warm-up. Each person approaches the
  // final rest position from the same side on both passes.
  const previous = pathReader(planPaths(cues, people), people.length);
  const seed = people.map(p => previous(p.id, pad + duration));
  const paths = planPaths(cues, people, seed);
  closeLoop(paths, people, duration, pad);
  // Leave the quiet handles identical for both sides of the loop.
  cues.sites = planSteps(people, cues, paths, pad + 1, duration + pad - 1);
  Object.assign(cues, guardPlan(people, cues, paths));
  cues.pushes = planPushes(people, cues, paths);
  const acts = choreograph(people, cues, paths);
  function sample(id, t) {
    const { pose, mark } = acts[id](t + pad);
    // The quiet section has no solos. Blend the residual breathing
    // and gaze into the matching stride before solving the skeleton.
    if (t > duration - 1.08) {
      const w = ease(1 + (t - duration) / 1.08);
      const alt = acts[id](t + pad - duration).pose;
      for (const key of ['lean', 'yaw', 'roll']) pose[key] = mix(pose[key], alt[key], w);
      const blend = (a, b) => a.map((v, i) => mix(v, b[i], w));
      for (const key of ['hip', 'head']) pose[key] = blend(pose[key], alt[key]);
      for (const key of ['feet', 'arms']) pose[key] = pose[key].map((v, j) => blend(v, alt[key][j]));
    }
    return { pose, mark };
  }
  const visitors = new Set(people.filter(p => cues.visits[p.id].length).map(p => p.id));
  const planted = new Set(people.filter(p => cues.solos[p.id].length).map(p => p.id));
  return { people, sample, visitors, planted, cues };
}

// Retain every change above a tolerance measured at the source samples.
// Quaternion endpoints stay on the same hemisphere. Long rotations
// keep intermediate keys so a reader cannot take the short path back.
function thin(samples, rate, tolerance, rotation) {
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
export function clubTracks(p, sample, prefix, precise = false) {
  const rig = makeRig();
  const bones = Object.values(rig.bones).filter(b => !b.name.endsWith('Toes'));
  const rate = precise ? 240 : 120,
    frames = rate * duration;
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
  const tracks = [new VectorKeyframeTrack(prefix + 'Hips.position', ...thin(positions, rate, 0.00017, false))];
  for (const [j, b] of bones.entries()) {
    const lower = /Leg|Hips|Foot/.test(b.name);
    const tolerance = lower ? 0.000149 : precise ? 0.00048 : 0.0019;
    const track = thin(channels[j].values, rate, tolerance, true);
    tracks.push(new QuaternionKeyframeTrack(prefix + b.name + '.quaternion', ...track));
  }
  return { tracks, base: new Vector3(-home.x, 0, centerZ - home.z) };
}
