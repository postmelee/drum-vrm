import { Vector3 } from 'three';
import { sampleClip } from '../../../src/band/crowd/reference.ts';
import { makeRig, applyPose } from '../rig.mjs';

const axis = new Vector3(0, 1, 0);
const names = ['UpperArm', 'LowerArm', 'Hand', 'UpperLeg', 'LowerLeg', 'Foot'].flatMap(name => [
  'Left' + name,
  'Right' + name,
]);
const segments = [
  ['upper arm', 3, 5],
  ['forearm', 5, 7],
  ['thigh', 9, 11],
  ['shin', 11, 13],
];
const spine = p => p[3].clone().add(p[4]).sub(p[9]).sub(p[10]);
const line = (p, i, j) => p[j].clone().sub(p[i]);

// Angular residuals at the source sample times, before the performance
// retimes and mirrors clips. Source and rig have different segment lengths.
// Do not interpret these values as a camera calibration or mocap accuracy.
export function measureDirections(clips) {
  const rig = makeRig();
  const rows = { trunk: [], ...Object.fromEntries(segments.map(([name]) => [name, []])) };
  const add = (name, x, y) => {
    if (x.lengthSq() > 1e-8 && y.lengthSq() > 1e-8) rows[name].push((180 / Math.PI) * x.angleTo(y));
  };
  for (const clip of clips) {
    for (const [i, frame] of clip.points.entries()) {
      const phase = i / (clip.points.length - 1);
      const t = clip.start + phase * clip.seconds;
      const seen = j =>
        (!clip.upperOnly || j <= 10) &&
        clip.confidence[i][j][0] >= 0.42 && !clip.edits.some(([k, a, b]) => k === j && a <= t && t <= b);
      const source = frame.map(v => new Vector3().fromArray(v));
      applyPose(rig, sampleClip(clip, phase));
      const posed = [
        null,
        null,
        null,
        ...names.map(name =>
          rig.bones[name].getWorldPosition(new Vector3()).applyAxisAngle(axis, (clip.direction * Math.PI) / 180),
        ),
      ];
      if ([3, 4, 9, 10].every(seen)) add('trunk', spine(source), spine(posed));
      for (const [key, from, to] of segments)
        for (const side of [0, 1]) {
          const a = from + side,
            b = to + side;
          if (seen(a) && seen(b)) add(key, line(source, a, b), line(posed, a, b));
        }
    }
  }
  return Object.entries(rows).map(([segment, values]) => {
    values.sort((a, b) => a - b);
    const deg = q => (values.length ? Number(values[Math.round(q * (values.length - 1))].toFixed(2)) : null);
    return { segment, samples: values.length, medianDeg: deg(0.5), p95Deg: deg(0.95), maxDeg: deg(1) };
  });
}
