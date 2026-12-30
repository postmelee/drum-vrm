import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { Matrix4, Vector3 } from 'three';
import { applyPose, makeRig } from './rig.mjs';
import { choreograph } from '../../src/band/crowd/choreography.ts';
import { listeners } from '../../src/band/crowd/people.ts';
import { rounds } from '../../src/band/crowd/turns.ts';

// Read the embedded trajectories as data. Pose evaluation uses the
// current solver, so rebuild the studio when that solver changes.
const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { start: { type: 'string' }, duration: { type: 'string' }, fps: { type: 'string' } },
});
const [name = 'take'] = positionals;
if (positionals.length > 1 || !/^[-\w]{1,64}$/.test(name)) throw Error('Expected a local take name.');

function loadFloor() {
  const html = readFileSync(join('.local/band.noindex', name, 'Band Studio.html'), 'utf8');
  function data(id) {
    const start = '<script id="' + id + '" type="application/octet-stream">';
    const index = html.indexOf(start);
    const end = html.indexOf('</script>', index);
    if (index < 0 || end < 0) throw Error('Build this studio with --audience before checking its floor.');
    return Buffer.from(html.slice(index + start.length, end), 'base64');
  }
  const { duration } = JSON.parse(data('project'));
  const cues = JSON.parse(data('audience-cues'));
  const paths = new Int16Array(Uint8Array.from(data('audience-paths')).buffer);
  return { duration, cues, paths };
}
const { duration, cues, paths } = loadFloor();
const start = Number(values.start ?? 0);
const seconds = Math.min(duration - start, Number(values.duration ?? duration));
const fps = Number(values.fps ?? 60);
if (![30, 60].includes(fps) || !(seconds > 0 && start >= 0))
  throw Error('Use a range within the recording and 30 or 60 fps.');

const people = listeners(),
  acts = choreograph(people, cues, paths);
const frames = Math.ceil(seconds * fps);
const feet = ['LeftFoot', 'RightFoot'];
const parts = ['Head', 'UpperChest', 'LeftHand', 'RightHand', ...feet];
const rig = makeRig(),
  matrix = new Matrix4(),
  size = new Vector3(),
  sole = new Matrix4();
const rows = people.map(p => ({ p, bones: parts.map(() => new Vector3()), support: [false, false] }));
const measures = {};
let pairs = 0,
  poses = 0;
function sample(label, limit, value, t, a, b, upper = false) {
  const measure = (measures[label] ??= {
    limit,
    rule: upper ? 'maximum' : 'minimum',
    samples: 0,
    exceptions: 0,
    worst: upper ? -Infinity : Infinity,
  });
  if (!Number.isFinite(value)) throw Error('Invalid ' + label + ' for person ' + a + ' at ' + t);
  measure.samples++;
  if (upper ? value > limit : value < limit) measure.exceptions++;
  if (upper ? value > measure.worst : value < measure.worst) {
    measure.worst = value;
    measure.time = t;
    measure.people = b === undefined ? [a] : [a, b];
  }
}

function spacing(row, other, t) {
  const dx = other.mark.x - row.mark.x,
    dz = other.mark.z - row.mark.z;
  const d2 = dx * dx + dz * dz;
  if (d2 > 1.85 ** 2) return;
  pairs++;
  const i = row.p.id,
    j = other.p.id;
  const scale = (row.p.scale + other.p.scale) / 2;
  if (row.active || other.active) sample('soloSpacing', 1.18, Math.sqrt(d2), t, i, j);
  else sample('standingSpacing', 0.45, Math.sqrt(d2), t, i, j);
  const dist = (a, b) => row.bones[a].distanceTo(other.bones[b]) / scale;
  sample('head', 0.226, dist(0, 0), t, i, j);
  sample('chest', 0.3, dist(1, 1), t, i, j);
  sample('wristToHead', 0.17, Math.min(dist(0, 2), dist(0, 3), dist(2, 0), dist(3, 0)), t, i, j);
  sample('ankle', 0.128, Math.min(dist(4, 4), dist(4, 5), dist(5, 4), dist(5, 5)), t, i, j);
}
for (let frame = 0; frame < frames; frame++) {
  const t = start + frame / fps;
  for (const row of rows) {
    const { p, bones, support } = row;
    const { mark, pose, solo } = acts[p.id](t);
    poses++;
    row.mark = mark;
    row.active = !!solo;
    const result = applyPose(rig, pose);
    sample('ankleReach', 0.0001, result.err, t, p.id, undefined, true);
    matrix.makeRotationY(mark.yaw).scale(size.setScalar(p.scale)).setPosition(mark.x, 0, mark.z);
    for (let k = 0; k < 2; k++) {
      const shoe = pose.feet[k],
        last = bones[4 + k];
      const flat = shoe[1] <= 1e-8 && Math.abs(shoe[3]) < 1e-8;
      const m = sole.multiplyMatrices(matrix, rig.bones[feet[k]].matrixWorld).elements;
      // Local pads enclose the toe and heel of a 273 mm sole.
      const low = m[13] - 0.095 * m[5] - 0.056 * Math.abs(m[1]) + Math.min(-0.078 * m[9], 0.195 * m[9]);
      sample('soleHeight', -0.001, low, t, p.id);
      if (flat && support[k])
        sample('plantSlip', 0.001, Math.hypot(m[12] - last.x, m[14] - last.z), t, p.id, undefined, true);
      support[k] = flat;
    }
    for (const [i, key] of parts.entries())
      bones[i].setFromMatrixPosition(rig.bones[key].matrixWorld).applyMatrix4(matrix);
    for (let j = 0; j < p.id; j++) spacing(row, rows[j], t);
  }
}
const report = {
  interval: { start, seconds, fps, frames, poses, pairs, measures },
  take: {
    people: people.length,
    openings: cues.bursts,
    soloPhrases: people.reduce((n, p) => n + rounds(cues, p).length, 0),
    guardedGestures: cues.guards.flat().length,
    adjustedSteps: cues.sites.reduce((n, row) => n + Object.keys(row).length, 0),
  },
};
console.log(JSON.stringify(report, null, 2));
