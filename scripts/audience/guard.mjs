import { Vector3, Matrix4 } from 'three';
import { applyPose, makeRig } from './rig.mjs';
import { choreograph } from '../../src/band/crowd/choreography.ts';
import { hz } from '../../src/band/crowd/drive.ts';

// Plan an anticipatory tuck when an arm crosses another face. A test
// only at draw time would snap an elbow down on the contact frame.
// Keep one sparse timeline per hand. No state survives a seek.
export function guardFaces(people, cues, paths) {
  return guardPlan(people, cues, paths).guards;
}
export function guardPlan(people, cues, paths) {
  const avoid = people.map(() => []);
  const acts = choreograph(people, cues, paths);
  const rig = makeRig();
  const times = Array.from({ length: 2 * people.length }, () => []);
  const size = new Vector3(),
    matrix = new Matrix4();
  const names = ['Head', 'LeftHand', 'RightHand', 'LeftLowerArm', 'RightLowerArm'];
  const points = people.map(() => names.map(() => new Vector3()));

  function check(i, j, t) {
    const a = points[i],
      head = points[j][0];
    const range = 0.125 * (people[i].scale + people[j].scale);
    for (let hand = 0; hand < 2; hand++) {
      const wrist = a[1 + hand],
        elbow = a[3 + hand];
      const dx = wrist.x - elbow.x,
        dy = wrist.y - elbow.y,
        dz = wrist.z - elbow.z;
      const x = head.x - elbow.x,
        y = head.y - elbow.y,
        z = head.z - elbow.z;
      // Closest point on forearm, including the extended knuckles.
      const u = Math.max(0, Math.min(1.35, (x * dx + y * dy + z * dz) / (dx * dx + dy * dy + dz * dz)));
      if ((x - u * dx) ** 2 + (y - u * dy) ** 2 + (z - u * dz) ** 2 > range * range) continue;
      const list = times[2 * i + hand],
        last = list.at(-1);
      if (last && t - last[1] < 0.69) last[1] = t;
      else list.push([t, t]);
    }
  }
  for (let frame = 0; frame < cues.beat.length; frame++) {
    const t = frame / hz;
    for (const p of people) {
      const i = p.id,
        { pose, mark } = acts[i](t);
      applyPose(rig, pose);
      matrix.makeRotationY(mark.yaw).scale(size.setScalar(p.scale)).setPosition(mark.x, 0, mark.z);
      for (const [k, key] of names.entries()) {
        points[i][k].setFromMatrixPosition(rig.bones[key].matrixWorld).applyMatrix4(matrix);
      }
      for (let j = 0; j < i; j++) {
        const a = points[i][0],
          b = points[j][0];
        if ((a.x - b.x) ** 2 + (a.z - b.z) ** 2 > 1.3 ** 2) continue;
        const gap = a.distanceTo(b) / (0.5 * (people[i].scale + people[j].scale));
        if (gap < 0.3) {
          const length = Math.max(0.001, Math.hypot(a.x - b.x, a.z - b.z));
          const x = (a.x - b.x) / length,
            z = (a.z - b.z) / length;
          const amount = Math.min(1, (0.3 - gap) / 0.115);
          avoid[i].push({ time: t, x, z, amount });
          avoid[j].push({ time: t, x: -x, z: -z, amount });
        }
        check(i, j, t);
        check(j, i, t);
      }
    }
  }
  return { avoid, guards: times };
}
