import { Vector3 } from 'three';
import { choreograph } from '../../src/band/crowd/choreography.ts';
import { applyPose, makeRig } from './rig.mjs';

// One continuous stance per encounter. If a high shoulder would bend
// a wrist too far, first sink at the knees, then lean toward the load.
// Recheck after the independent head and foot clearance passes.
export function fitFront(people, cues, paths) {
  if (!cues.catches?.length) return;
  const frames = choreograph(people, cues, paths);
  const rig = makeRig(),
    dir = new Vector3();
  const limit = Math.cos((84.5 * Math.PI) / 180);
  function reaches(e) {
    const n = Math.ceil(120 * (e.end - e.start));
    for (let i = -1; i <= n; i++) {
      const t = i === -1 ? e.time : e.start + ((e.end - e.start) * i) / n;
      const { pose } = frames[e.guard](t);
      applyPose(rig, pose);
      for (const [side, hand] of [rig.bones.LeftHand, rig.bones.RightHand].entries()) {
        const palm = pose.palms?.[side];
        if (!palm || hand.getWorldPosition(dir).distanceToSquared(palm.target) > 1e-10) return false;
        if (dir.set(1, 0, 0).applyQuaternion(hand.quaternion).x < limit) return false;
      }
    }
    return true;
  }
  function fit(e) {
    if (reaches(e)) return true;
    for (const [sink, reach] of [
      [0.022, 0],
      [0, 0.024],
      [0.026, 0.03],
      [-0.022, 0.026],
      [0.049, 0],
      [0, 0.052],
      [0.052, 0.038],
      [0.065, 0.057],
      [-0.038, 0.052],
      [0.031, -0.025],
      [0.089, 0.065],
    ]) {
      e.stance = [sink, reach];
      if (reaches(e)) return true;
    }
    // The floor has already exchanged momentum. Retain that impulse
    // for balance and stepping without advertising a false palm lock.
    delete e.stance;
    delete e.pads;
    for (const relay of e.relays) delete relay.support;
    (cues.yields ??= []).push(e);
    return false;
  }
  cues.catches = cues.catches.filter(fit);
}
