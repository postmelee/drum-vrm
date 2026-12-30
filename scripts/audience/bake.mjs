import { AnimationClip, Quaternion, QuaternionKeyframeTrack, VectorKeyframeTrack } from 'three';
import { makeRig, applyPose } from './rig.mjs';
import { steps, crowdPulse } from './steps.mjs';
import { mosh } from './mosh.mjs';
export const routines = [...steps, ...mosh, crowdPulse];

// Each row specifies X, Z, yaw (degrees), scale, phase (beats) and shirt colour.
export const places = [
  [-2.29, 1.15, 16, 0.99, 0, 0x384758],
  [0.12, 1.11, -9, 0.94, 1.12, 0x623539],
  [2.44, 1.08, -24, 1.03, 2.03, 0x3f4f48],
  [-2.44, -1.23, 21, 0.96, 1.91, 0x253548],
  [-0.225, -1.09, -15, 1.02, 3.01, 0x34313c],
  [2.14, -1.25, 7, 0.97, 2.88, 0x523141],
];

export const sampleRate = routine => routine.sampleRate ?? 120;

export function bake(routine, { phase = 0, beats = routine.beats, seconds = routine.seconds, prefix = '' } = {}) {
  const rig = makeRig();
  const joints = Object.values(rig.bones).filter(b => !b.name.endsWith('Toes'));
  const channels = joints.map(() => ({ values: [], last: new Quaternion() }));
  const times = [],
    positions = [];
  const frames = Math.round(seconds * sampleRate(routine));
  for (let i = 0; i <= frames; i++) {
    const t = phase + (beats * i) / frames;
    const { err } = applyPose(rig, routine.pose(t));
    if (!Number.isFinite(err) || err > 0.0001) throw Error(routine.name + ' ankle target at beat ' + t);
    times.push((seconds * i) / frames);
    positions.push(...rig.bones.Hips.position.toArray());
    joints.forEach((bone, j) => {
      const { values, last } = channels[j];
      const q = bone.quaternion;
      if (i && last.dot(q) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
      if (!Number.isFinite(q.lengthSq()) || (i && last.angleTo(q) > 0.34))
        throw Error(bone.name + ' discontinuity at ' + t);
      values.push(...q.toArray());
      last.copy(q);
    });
  }
  const tracks = [new VectorKeyframeTrack(prefix + 'Hips.position', times, positions)];
  joints.forEach((b, j) =>
    tracks.push(new QuaternionKeyframeTrack(prefix + b.name + '.quaternion', times, channels[j].values)),
  );
  return new AnimationClip(routine.name, seconds, tracks);
}
