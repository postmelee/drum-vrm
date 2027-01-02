import { Quaternion, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { guideSideStroke, lowerElbows } from '../src/rig-elbow';
import { NativeHumanoidRigAdapter, solveBentChain } from '../src/rig-humanoid';
import type { Hit } from '../src/types';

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

it('eases a bent wrist on the elbow circle only with the opposite hand clear', () => {
  const { body, pose, frame } = loweredArmFixture();
  const forward = new Vector3(.8, 0, .6).applyAxisAngle(new Vector3(0, 0, 1), 1.40);
  frame.forearm = forward.toArray();
  const before = pose.slice(), blocked = pose.slice();
  const elbow = (p: Float32Array) => new Vector3().fromArray(p, 3);
  const wrist = new Vector3().fromArray(pose, 6);
  const bend = (p: Float32Array) => wrist.clone().sub(elbow(p)).angleTo(forward);
  lowerElbows(pose, body, new Quaternion());
  expect(bend(before)).toBeGreaterThan(Math.PI / 3);
  expect(bend(pose)).toBeLessThan(bend(before));
  expect(pose.slice(0, 3)).toEqual(before.slice(0, 3));
  expect(pose.slice(6)).toEqual(before.slice(6));
  for (const i of [0, 6]) expect(elbow(pose).distanceTo(new Vector3().fromArray(pose, i))).toBeCloseTo(.25, 6);
  blocked.set([-.3, 1, .225], 18);
  lowerElbows(blocked, body, new Quaternion());
  expect(elbow(blocked)).toEqual(elbow(before));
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

it.each([0, 1])('opens a thick sleeve on a low same-side reach without moving the grip on side %i', limb => {
  const { body, pose } = loweredArmFixture();
  const i = limb * 12, side = limb ? 1 : -1;
  const root = new Vector3(.10 * side, 1, 0);
  const elbow = new Vector3(.19 * side, .85, .06);
  const wrist = new Vector3(.33 * side, .81, .19);
  const frame = body.handFrames![limb];
  body.torsoPivot = [0, .8, 0];
  pose.set(body.pelvis, 48);
  body.bodyGeometry!.torso = { center: [0, .85, 0], halfExtents: [.15, .18, .15] };
  body.bodyGeometry!.armRadii[limb] = [.06, .05];
  body.roots[limb] = root.toArray();
  body.lengths[limb] = [root.distanceTo(elbow), elbow.distanceTo(wrist)];
  body.contactRotations[limb] = [0, 0, 0, 1];
  frame.palmReference = 'shaftHeading';
  frame.forearm = wrist.clone().sub(elbow).normalize().toArray();
  delete body.handFrames![1 - limb].palmReference;
  pose.set([...root.toArray(), ...elbow.toArray(), ...wrist.toArray()], i);
  pose.set([.24 * side, .65, .42], i + 9);
  pose.set([-.45 * side, 1, .4], (1 - limb) * 12 + 6);
  const before = pose.slice();
  lowerElbows(pose, body, new Quaternion());
  const after = new Vector3().fromArray(pose, i + 3);
  // A single damped step need not fully clear a thick cuff. On this
  // fixture it removes at least 9 mm and leaves less than 1 mm.
  const radius = body.bodyGeometry!.torso.halfExtents[0] + body.bodyGeometry!.armRadii[limb][0];
  const gap = Math.hypot(after.x, after.z) - radius;
  const raised = before.slice();
  raised[i + 10] = 1;
  lowerElbows(raised, body, new Quaternion());
  expect(Math.hypot(raised[i + 3], raised[i + 5])).toBeLessThan(gap + radius - .009);
  expect(gap).toBeGreaterThan(Math.hypot(elbow.x, elbow.z) - radius + .009);
  expect(gap).toBeGreaterThan(-.001);
  expect(after.distanceTo(root)).toBeCloseTo(root.distanceTo(elbow), 6);
  expect(after.distanceTo(wrist)).toBeCloseTo(wrist.distanceTo(elbow), 6);
  expect(pose.slice(0, i + 3)).toEqual(before.slice(0, i + 3));
  expect(pose.slice(i + 6)).toEqual(before.slice(i + 6));
});

it('dampens the swivel when the nearest sleeve section is next to the pinned wrist', () => {
  const { body, pose, frame } = loweredArmFixture();
  const root = new Vector3(-.065, 1, 0);
  const elbow = new Vector3(-.24, .84, -.10);
  const wrist = new Vector3(-.19, .74, .085);
  body.torsoPivot = [0, .8, 0];
  body.bodyGeometry!.torso = { center: [0, .85, 0], halfExtents: [.16, .18, .16] };
  body.bodyGeometry!.armRadii[0] = [.06, .06];
  body.roots[0] = root.toArray();
  body.lengths[0] = [root.distanceTo(elbow), wrist.distanceTo(elbow)];
  frame.forearm = wrist.clone().sub(elbow).normalize().toArray();
  pose.set(body.pelvis, 48);
  pose.set([...root.toArray(), ...elbow.toArray(), ...wrist.toArray(), -.24, .60, .38]);
  const before = pose.slice();
  // Raising only the tip suppresses side clearance, leaving the gravity
  // and wrist passes identical. Measure the extra swivel separately.
  const high = pose.slice();
  high[10] = 1;
  lowerElbows(high, body, new Quaternion());
  lowerElbows(pose, body, new Quaternion());
  const after = new Vector3().fromArray(pose, 3);
  const swivel = after.distanceTo(new Vector3().fromArray(high, 3));
  // The nearest section is 83% of the way to the wrist. The old
  // undifferentiated correction pulled the elbow outward by 53 mm.
  expect(swivel).toBeGreaterThan(.020);
  expect(swivel).toBeLessThan(.030);
  expect(after.distanceTo(root)).toBeCloseTo(body.lengths[0][0], 6);
  expect(after.distanceTo(wrist)).toBeCloseTo(body.lengths[0][1], 6);
  expect(pose.slice(6)).toEqual(before.slice(6));
});

it('steadies the elbow through a roll while preserving the moving grip and fixed bone lengths', () => {
  const { body, pose, frame } = loweredArmFixture();
  const root = new Vector3().fromArray(pose);
  const axis = new Vector3(-.6, 0, .8);
  const wrist = root.clone().addScaledVector(axis, .30);
  wrist.toArray(pose, 6);
  const reference = new Vector3(-.8, 0, -.6).applyAxisAngle(axis, .85).multiplyScalar(.20);
  const center = root.clone().addScaledVector(axis, .15);
  frame.forearm = wrist.clone().sub(center).sub(reference).normalize().toArray();
  const elbow = (angle: number, weight: number) => {
    const input = pose.slice();
    reference.clone().applyAxisAngle(axis, angle).add(center).toArray(input, 3);
    const output = input.slice();
    lowerElbows(output, body, new Quaternion(), undefined, 0, { x: -.16, weight });
    expect(output.slice(0, 3)).toEqual(input.slice(0, 3));
    expect(output.slice(6)).toEqual(input.slice(6));
    const e = new Vector3().fromArray(output, 3);
    expect(e.distanceTo(root)).toBeCloseTo(.25, 6);
    expect(e.distanceTo(wrist)).toBeCloseTo(.25, 6);
    return e;
  };
  const travel = (weight: number) => elbow(-.1, weight).distanceTo(elbow(.1, weight));
  expect(travel(1)).toBeLessThan(.9 * travel(0));
  frame.forearm = [0, -1, 0];
  expect(elbow(0, 1)).toEqual(elbow(0, 0));
});

it('steadies both lateral elbows while the shaft pitches and preserves the solved lengths', () => {
  const torso = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), .23);
  for (const limb of [0, 1]) {
    const side = limb ? 1 : -1;
    const root = new Vector3(.18 * side, 1.1, .1);
    const wrist = new Vector3(.24 * side, -.24, .17).applyQuaternion(torso).add(root);
    const solve = (height: number, weight: number) => {
      const pole = new Vector3(.7 * side, height, -.5).normalize().applyQuaternion(torso);
      const pinned = wrist.clone();
      guideSideStroke(pole, root, pinned, torso, limb, weight);
      const elbow = solveBentChain(root, pinned, [.25, .22], pole);
      expect(pinned.distanceTo(wrist)).toBeLessThan(1e-8);
      expect(elbow.distanceTo(root)).toBeCloseTo(.25, 8);
      expect(elbow.distanceTo(wrist)).toBeCloseTo(.22, 8);
      return elbow;
    };
    const high = solve(.1, 1);
    expect(high.distanceTo(solve(-.4, 1))).toBeLessThan(solve(.1, 0).distanceTo(solve(-.4, 0)));
    expect(solve(.1, 1)).toEqual(high);
  }
});

it('keeps the bend plane when clearance vanishes or the elbow points the other way', () => {
  for (const [weight, side] of [[0, 1], [1, -1]]) {
    const pole = new Vector3(1.2, -1, -.65).multiplyScalar(side).normalize();
    const original = pole.clone();
    guideSideStroke(pole, new Vector3(), new Vector3(0, -.3, .2), new Quaternion(), 1, weight);
    expect(pole).toEqual(original);
  }
});

it.each([0, 1])('eases the sleeve normal across a diameter, protecting the strikes on hand %i', limb => {
  const side = limb ? 1 : -1, i = limb * 12;
  const hit = (time: number, x: number, hand = limb) =>
    ({ time, limb: hand, target: [side * x, 1, .5] } as Hit);
  const hits = [hit(1, .44), hit(1.06, .1, 1 - limb), hit(1.12, -.4)];
  const measure = (depth: number, time: number, events = hits) => {
    const { body, pose } = loweredArmFixture();
    const root = new Vector3(side * .18, 1, 0);
    const elbow = new Vector3(side * .12, .79, depth);
    const wrist = new Vector3(-side * .08, .74, depth);
    body.roots[limb] = root.toArray();
    body.lengths[limb] = [root.distanceTo(elbow), elbow.distanceTo(wrist)];
    const frame = body.handFrames![limb];
    frame.palmReference = 'shaftHeading';
    frame.forearm = wrist.clone().sub(elbow).normalize().toArray();
    delete body.handFrames![1 - limb].palmReference;
    body.contactRotations[limb] = [0, 0, 0, 1];
    pose.set([...root.toArray(), ...elbow.toArray(), ...wrist.toArray()], i);
    pose.set([-.55 * side, 1, .3], (1 - limb) * 12 + 6);
    const before = pose.slice();
    lowerElbows(pose, body, new Quaternion(), undefined, 0, undefined, events, time);
    const moved = new Vector3().fromArray(pose, i + 3);
    expect(moved.distanceTo(root)).toBeCloseTo(body.lengths[limb][0], 6);
    expect(moved.distanceTo(wrist)).toBeCloseTo(body.lengths[limb][1], 6);
    expect(pose.slice(0, i + 3)).toEqual(before.slice(0, i + 3));
    expect(pose.slice(i + 6)).toEqual(before.slice(i + 6));
    return moved;
  };
  const gap = (t: number) => measure(1e-5, t).distanceTo(measure(-1e-5, t));
  expect(gap(1.06)).toBeLessThan(.0001);
  expect(gap(1.06)).toBeLessThan(gap(1));
  for (const t of [1, 1.001, 1.119, 1.12]) expect(measure(.001, t)).toEqual(measure(.001, t, []));
  expect(measure(.03, 1.06)).toEqual(measure(.03, 1.06, []));
  expect(measure(.001, 1.06, [hit(1, .44), hit(1.12, .1)])).toEqual(measure(.001, 1.06, []));
});
