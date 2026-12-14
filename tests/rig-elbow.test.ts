import { Quaternion, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { lowerElbows } from '../src/rig-elbow';
import { NativeHumanoidRigAdapter } from '../src/rig-humanoid';

function loweredArmFixture() {
  const body = new NativeHumanoidRigAdapter().getProfile();
  body.bodyGeometry = {
    version: 1, source: 'mesh-estimate', sampleCount: 120,
    torso: { center: [0, .9, 0], halfExtents: [.10, .25, .10] },
    armRadii: [[.03, .03], [.03, .03]], handRadii: [.04, .04],
  };
  body.roots[0] = [-.2, 1, 0];
  body.lengths[0] = [.25, .25];
  body.contactRotations[0] = [0, 0, 0, 1];
  const frame = body.handFrames![0];
  frame.palmReference = 'shaftHeading';
  frame.forearm = [.8, 0, .6];
  delete body.handFrames![1].palmReference;
  const pose = new Float32Array(77);
  pose.set([...body.roots[0], -.4, 1, .15, -.2, 1, .30, -.2, .86, .62]);
  pose.set([.6, 1, .30], 18);
  new Quaternion().toArray(pose, 57);
  new Quaternion().toArray(pose, 61);
  return { body, pose, frame };
}

it('settles the free elbow at constant reach without steering either hand or stick', () => {
  const { body, pose } = loweredArmFixture();
  const original = pose.slice(), replay = pose.slice();
  lowerElbows(pose, body, new Quaternion());
  expect(pose[4]).toBeLessThan(.97);
  expect(pose.slice(0, 3)).toEqual(original.slice(0, 3));
  expect(pose.slice(6)).toEqual(original.slice(6));
  const elbow = new Vector3().fromArray(pose, 3);
  for (const i of [0, 6]) expect(elbow.distanceTo(new Vector3().fromArray(pose, i))).toBeCloseTo(.25, 6);
  lowerElbows(replay, body, new Quaternion());
  expect(replay).toEqual(pose);
});

it('respects a crossing hand, torso, flexed wrist, legacy palm and skeleton-only fit', () => {
  for (const mode of ['crossing', 'torso', 'wrist', 'fixed', 'fallback']) {
    const { body, pose, frame } = loweredArmFixture();
    if (mode === 'crossing') pose.set([-.3, 1, .225], 18);
    if (mode === 'torso') body.bodyGeometry!.torso.halfExtents = [.45, .25, .45];
    if (mode === 'wrist') frame.forearm = [0, -1, 0];
    if (mode === 'fixed') delete frame.palmReference;
    if (mode === 'fallback') body.bodyGeometry!.source = 'skeleton-fallback';
    const before = pose.slice();
    lowerElbows(pose, body, new Quaternion());
    expect(pose, mode).toEqual(before);
  }
});
