import { Quaternion, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { createRestRigPose, NativeHumanoidRigAdapter } from '../src/rig-humanoid';
import { handBreaks, restMotion } from '../src/rig-rest';
import { SharedHumanoidRigAdapter } from '../src/rig-shared';
import type { ContactEvent, Hit, PerformancePlan } from '../src/types';

function passage() {
  const model = new NativeHumanoidRigAdapter(), body = model.getProfile();
  body.bodyGeometry = {
    version: 1, source: 'mesh-estimate', sampleCount: 100,
    torso: { center: [0, .96, .2], halfExtents: [.13, .12, .10] },
    armRadii: [[.05, .045], [.05, .045]], handRadii: [.04, .04],
  };
  for (const limb of [0, 1]) {
    body.roots[limb] = [limb ? .105 : -.105, 1.12, .20];
    body.lengths[limb] = [.20, .20];
    body.handFrames![limb].palmReference = 'shaftHeading';
  }
  model.getProfile = model.setCalibration = () => structuredClone(body);
  Object.defineProperty(model, 'sharedClavicles', { value: [[-.08, 0, 0], [.08, 0, 0]] });
  const shared = new SharedHumanoidRigAdapter(model);
  const reference = shared.setCalibration(shared.getCalibration());
  const pose = createRestRigPose(reference);
  const hits: Hit[] = [];
  for (const limb of [0, 1]) {
    const side = limb ? 1 : -1, i = limb * 12, y = pose[i + 1];
    pose.set([side * .32, y - .24, .04, side * .28, y - .36, .26, side * .19, y - .27, .60], i + 3);
    new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1),
      new Vector3(-side * .09, .09, .34).normalize()).toArray(pose, 57 + limb * 4);
    hits.push({ id: limb, time: 1 + 8 * limb, tick: limb * 3840, track: 1, channel: 9, note: 49,
      velocity: 90, instrument: 'crash', limb, target: [side * .45, 1.2, .7] });
  }
  const plan: PerformancePlan = { schemaVersion: 2, duration: 10, tempoCount: 1, diagnostics: [], kit: [], hits };
  let result!: Float32Array;
  const at = (time: number) => {
    shared.applyAt(pose, plan, time, attached => result = attached);
    return result;
  };
  return { shared, pose, body, plan, hits, at };
}

it('settles both elbows and rocks the chest back without shifting tips or stretching arms', () => {
  const { shared, body, pose, at } = passage();
  try {
    const source = pose.slice(), ready = at(1.64), quiet = at(4);
    expect(at(8.36)).toEqual(ready);
    expect(quiet[73]).toBeLessThan(ready[73]);
    expect(at(7.7)[73]).toBeGreaterThan(quiet[73]);
    for (const limb of [0, 1]) {
      const i = limb * 12;
      const point = (j: number) => new Vector3().fromArray(quiet, i + j);
      expect(quiet[i + 4]).toBeLessThan(ready[i + 4]);
      expect(point(0).distanceTo(point(3))).toBeCloseTo(body.lengths[limb][0], 6);
      expect(point(3).distanceTo(point(6))).toBeCloseTo(body.lengths[limb][1], 6);
      expect(quiet.slice(i + 9, i + 12)).toEqual(source.slice(i + 9, i + 12));
      const reach = new Vector3(...body.gripOffsets[limb]).add(new Vector3(...body.tipOffsets[limb]));
      const tool = new Quaternion().fromArray(quiet, 57 + 4 * limb);
      expect(point(6).add(reach.applyQuaternion(tool)).distanceTo(point(9))).toBeLessThan(1e-6);
    }
    expect(quiet.slice(24, 48)).toEqual(ready.slice(24, 48));
    expect(at(4)).toEqual(quiet);
    expect(pose).toEqual(source);
  } finally { shared.dispose(); }
});

it('reserves the full preparation, recovery and paired click windows and skips crossed waits', () => {
  const { shared, body, pose, plan, hits } = passage();
  try {
    plan.contactEvents = [{ role: 'pairedTool', time: 4 } as ContactEvent];
    const gaps = handBreaks(plan, hits);
    expect(gaps).toEqual([[1, 4], [4, 9]]);
    expect(handBreaks({ ...plan, contactEvents: [] }, [hits[0], { ...hits[1], time: 2.8 }])).toEqual([]);
    for (const t of [0, 1, 1.64, 3.36, 4, 4.64, 8.36, 9, 10]) {
      expect(restMotion(gaps, t, pose, body)).toBeUndefined();
    }
    expect(restMotion(gaps, 6, pose, body)?.weight).toBe(1);
    expect(restMotion(gaps, 4.651, pose, body)?.weight).toBeLessThan(.00001);
    expect(restMotion(gaps, 8.349, pose, body)?.weight).toBeLessThan(.00001);
    pose[21] *= -1;
    expect(restMotion(gaps, 6, pose, body)).toBeUndefined();
    pose[21] *= -1;
    const high = pose[10];
    pose[10] = pose[1] - .45;
    expect(restMotion(gaps, 6, pose, body)).toBeUndefined();
    pose[10] = high;
    body.bodyGeometry!.source = 'skeleton-fallback';
    expect(restMotion(gaps, 6, pose, body)).toBeUndefined();
  } finally { shared.dispose(); }
});

it('opens wide cuffs around the waiting tips before the torso settles and after it returns', () => {
  const { body, pose, shared } = passage();
  try {
    body.bodyGeometry!.torso.halfExtents[0] = .18;
    body.bodyGeometry!.armRadii[1][1] = .08;
    const evaluate = (t: number) => restMotion([[1, 9]], t, pose, body);
    for (const t of [1.19, 8.81]) expect(evaluate(t)).toBeUndefined();
    for (const t of [1.50, 8.50]) {
      expect(evaluate(t)?.grip).toBe(1);
      expect(evaluate(t)?.weight).toBe(0);
      expect(Math.abs(evaluate(t)!.tilt)).toBe(0);
    }
  } finally { shared.dispose(); }
});
