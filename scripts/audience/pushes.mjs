import { Vector3, Matrix4 } from 'three';
import { choreograph } from '../../src/band/crowd/choreography.ts';
import { makeRig, applyPose } from './rig.mjs';

// A visible, approaching body can be caught on the forearm. Blind impacts,
// overextended reaches and spins use the ordinary shoulder response. Build
// both people's poses first to avoid a cyclic dependency at playback time.
export function planPushes(people, cues, paths) {
  const out = people.map(() => []);
  if (!cues.impacts) return out;
  const acts = choreograph(people, { ...cues, pushes: undefined }, paths);
  const rig = makeRig(),
    m = new Matrix4(),
    s = new Vector3();
  function sample(id, t) {
    const { mark, pose, solo } = acts[id](t);
    const scale = people[id].scale;
    applyPose(rig, pose);
    m.makeRotationY(mark.yaw).scale(s.setScalar(scale)).setPosition(mark.x, 0, mark.z);
    const at = name => new Vector3().setFromMatrixPosition(rig.bones[name].matrixWorld).applyMatrix4(m);
    return {
      mark,
      solo,
      scale,
      head: at('Head'),
      center: at('Chest').lerp(at('UpperChest'), 0.51),
      shoulders: [at('LeftUpperArm'), at('RightUpperArm')],
      hands: [at('LeftHand'), at('RightHand')],
    };
  }
  function target(a, b, side) {
    const hit = b.center.clone();
    const across = b.shoulders[0].clone().sub(b.shoulders[1]).normalize();
    const from = a.shoulders[side].clone().sub(hit);
    const lateral = Math.max(-0.079, Math.min(0.079, from.dot(across)));
    hit.addScaledVector(across, lateral);
    const towards = a.shoulders[side].clone().sub(hit);
    towards.y *= 0.27;
    return hit.add(towards.setLength(0.143 * b.scale + 0.095 * a.scale));
  }
  const events = cues.impacts.flatMap((row, id) =>
    row.filter(h => h.other > id && h.impulse >= 35).map(h => ({ ...h, id })),
  );
  events.sort((a, b) => b.impulse - a.impulse);
  for (const h of events) {
    const { id, other, time } = h;
    if (
      cues.catches?.some(
        e =>
          time > e.start - 0.646 &&
          time < e.end + 0.66 &&
          (e.guard === id ||
            e.guard === other ||
            e.visitor === id ||
            e.visitor === other ||
            e.relays.some(r => r.support && (r.to === id || r.to === other))),
      )
    )
      continue;
    const first = sample(id, time),
      second = sample(other, time);
    if (first.solo || second.solo) continue;
    let best;
    for (const [a, b, me, them, dir] of [
      [first, second, id, other, 1],
      [second, first, other, id, -1],
    ]) {
      if (out[me].some(p => Math.abs(p.time - time) < 0.62)) continue;
      const front = -dir * (h.nx * Math.sin(a.mark.yaw) + h.nz * Math.cos(a.mark.yaw));
      if (front < 0.2) continue;
      for (let side = 0; side < 2; side++) {
        const anchor = target(a, b, side);
        const length = anchor.distanceTo(a.shoulders[side]) / a.scale;
        const delta = anchor.distanceTo(a.hands[side]) / a.scale;
        if (length < 0.177 || length > 0.518 || delta > 0.43 || anchor.distanceTo(b.head) < 0.259) continue;
        const score = 0.41 * front - delta - 0.48 * Math.abs(length - 0.305);
        if (!best || score > best.score) best = { side, score, me, them };
      }
    }
    if (!best) continue;
    const { side, me, them } = best;
    const targets = [];
    for (let k = -2; k <= 4; k++) {
      const t = time + k * 0.04;
      const a = sample(me, t),
        b = sample(them, t);
      const goal = target(a, b, side);
      const distance = goal.distanceTo(a.shoulders[side]) / a.scale;
      if (
        a.solo ||
        b.solo ||
        distance < 0.135 ||
        distance > 0.63 ||
        goal.distanceTo(b.head) < 0.239 ||
        goal.distanceTo(a.head) < 0.239
      )
        break;
      targets.push(goal.toArray());
    }
    if (targets.length === 7) out[me].push({ time, side, other: them, targets });
  }
  for (const row of out) row.sort((a, b) => a.time - b.time);
  return out;
}
