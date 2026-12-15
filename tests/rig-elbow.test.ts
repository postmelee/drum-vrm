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

it.each([0, 1])('clears a crossing sleeve at both heights without moving the stick on side %i', limb => {
  const side = limb ? 1 : -1, i = limb * 12;
  for (const high of [true, false]) {
    const { body, pose } = loweredArmFixture();
    const geometry = body.bodyGeometry!;
    geometry.torso = { center: [.03 * side, .84, .03], halfExtents: [.15, .16, .14] };
    geometry.armRadii[limb] = [.06, .07];
    const root = new Vector3(.1 * side, 1, 0);
    const elbow = high ? new Vector3(.087 * side, 1, .19) : new Vector3(.16 * side, .84, .12);
    const wrist = high ? new Vector3(-.04 * side, 1.12, .3) : new Vector3(-.05 * side, .85, .18);
    body.roots[limb] = root.toArray();
    body.lengths[limb] = [root.distanceTo(elbow), elbow.distanceTo(wrist)];
    body.contactRotations[limb] = [0, 0, 0, 1];
    const frame = body.handFrames![limb];
    frame.palmReference = 'shaftHeading';
    delete body.handFrames![1 - limb].palmReference;
    frame.forearm = high ? [-.8 * side, 0, .6] : wrist.clone().sub(elbow).normalize().toArray();
    pose.set([...root.toArray(), ...elbow.toArray(), ...wrist.toArray()], i);
    pose.set([-.5 * side, 1, .3], (1 - limb) * 12 + 6);
    const before = pose.slice();
    lowerElbows(pose, body, new Quaternion());
    const after = new Vector3().fromArray(pose, i + 3);
    if (high) expect(side * (after.x - root.x)).toBeGreaterThan(0);
    else expect(after.z).toBeGreaterThan(elbow.z + .01);
    expect(after.distanceTo(root)).toBeCloseTo(body.lengths[limb][0], 6);
    expect(after.distanceTo(wrist)).toBeCloseTo(body.lengths[limb][1], 6);
    expect(pose.slice(0, i + 3)).toEqual(before.slice(0, i + 3));
    expect(pose.slice(i + 6)).toEqual(before.slice(i + 6));
    if (high) continue;

    // Same small hand-to-arm gap, but only the point beyond the wrist
    // lets the elbow swivel without sweeping through the other hand.
    const other = 12 * (1 - limb) + 6;
    const blocked = before.slice(), distal = before.slice();
    const direction = wrist.clone().sub(elbow).normalize();
    const hand = wrist.clone().addScaledVector(direction, .09);
    hand.toArray(distal, other);
    elbow.clone().lerp(wrist, .5).addScaledVector(new Vector3(1, 0, 0).cross(direction).normalize(), .09)
      .toArray(blocked, other);
    lowerElbows(blocked, body, new Quaternion());
    lowerElbows(distal, body, new Quaternion());
    expect(new Vector3().fromArray(blocked, i + 3).distanceTo(elbow)).toBeLessThan(1e-6);
    const cleared = new Vector3().fromArray(distal, i + 3);
    expect(cleared.z).toBeGreaterThan(elbow.z + .01);
    expect(wrist.clone().sub(cleared).dot(hand.sub(wrist))).toBeGreaterThan(0);
    expect(distal.slice(i + 6, i + 12)).toEqual(before.slice(i + 6, i + 12));
  }
});
