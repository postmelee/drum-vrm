import { Quaternion, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { createRestRigPose, NativeHumanoidRigAdapter } from '../src/rig-humanoid';
import { SharedHumanoidRigAdapter } from '../src/rig-shared';
import { shoulderReach } from '../src/rig-shoulder';
import { DEFAULT_KIT } from '../src/kit-default';
import type { Hit, KitPiece, PerformancePlan, Vec3 } from '../src/types';

it.each([0, 1])('ranks uncapped reach before limiting the torso turn on side %i', limb => {
  const model = new NativeHumanoidRigAdapter();
  const body = model.getProfile(), sign = limb ? 1 : -1;
  body.torsoPivot = [0, 1, 0];
  body.roots[limb] = [sign * .2, 1.3, 0];
  model.getProfile = model.setCalibration = () => structuredClone(body);
  const shared = new SharedHumanoidRigAdapter(model);
  try {
    const seat = shared.getCalibration();
    const pedals = DEFAULT_KIT.filter(p => p.id === 'kick' || p.id === 'pedalHat');
    const forward = structuredClone(DEFAULT_KIT.find(p => p.id === 'crash')!);
    const lateral = structuredClone(DEFAULT_KIT.find(p => p.id === 'ride')!);
    forward.position = [sign * .45, 1.09, 1.44];
    lateral.position = [sign * 1.55, 1.50, .20];
    const facing = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), sign * .24);
    const turn = (...pieces: KitPiece[]) => {
      const pose = createRestRigPose(shared.setCalibration(seat, [...pedals, ...pieces]));
      facing.toArray(pose, 73);
      const result = new Quaternion();
      shared.applyAt(pose, null, 0, attached => {
        result.fromArray(attached, 73).normalize();
        return attached;
      });
      return result.multiply(facing.clone().invert());
    };
    const strong = turn(forward), weak = turn(lateral);
    expect(strong.angleTo(new Quaternion())).toBeCloseTo(.32, 5);
    expect(weak.angleTo(new Quaternion())).toBeCloseTo(.32, 5);
    expect(strong.angleTo(weak)).toBeGreaterThan(.1);
    for (const z of [.195, .200, .205]) {
      lateral.position[2] = z;
      expect(turn(lateral, forward).angleTo(strong)).toBeLessThan(1e-6);
      expect(turn(forward, lateral).angleTo(strong)).toBeLessThan(1e-6);
    }
  } finally { shared.dispose(); }
});

function passage(limb: number) {
  const native = new NativeHumanoidRigAdapter(), body = native.getProfile();
  native.dispose();
  body.bodyGeometry = {
    version: 1, source: 'mesh-estimate', sampleCount: 120,
    torso: { center: [0, .92, .2], halfExtents: [.14, .17, .10] },
    armRadii: [[.04, .03], [.04, .03]], handRadii: [.04, .04],
  };
  for (const frame of body.handFrames!) frame.palmReference = 'shaftHeading';
  const levers: (Vec3 | null)[] = [[-.09, 0, 0], [.09, 0, 0]];
  const side = limb ? 1 : -1;
  const hit: Hit = {
    id: 1, time: 1, tick: 480, track: 1, channel: 9, note: 42, velocity: 90,
    instrument: 'hihat', limb, target: [-side * .42, .98, .47],
  };
  const hits: Hit[] = [
    { ...hit, id: 0, time: .84, tick: 403 },
    hit,
    { ...hit, id: 2, time: 1.18, tick: 566, limb: 1 - limb, instrument: 'tomHigh', note: 50,
      target: [-side * .12, 1.1, .9] },
  ];
  return { body, hits, levers, at: (time: number) => shoulderReach(body, levers, hits, time) };
}

it.each([0, 1])('leads a crossing from hand %i with the opposite shoulder, independent of seek order', limb => {
  const { at, levers } = passage(limb), other = 1 - limb;
  const peak = at(1), sign = limb ? 1 : -1;
  expect(peak.pass).toBeCloseTo(sign);
  expect(at(.84).pass).toBe(0);
  expect(at(.89).pass).toBeCloseTo(.5 * sign);
  expect(at(1.05).pass).toBeCloseTo(.5 * sign);
  expect(at(1.18).pass).toBe(0);
  expect(at(1)).toEqual(peak);
  const lever = new Vector3(...levers[other]!);
  expect(lever.clone().add(peak.offsets[other]).length()).toBeCloseTo(lever.length(), 8);
  expect(peak.offsets[other].z).toBeGreaterThan(0);
});

it.each([0, 1])('passes under hand %i without moving either tip or changing the source pose', limb => {
  const { body, hits } = passage(limb), other = 1 - limb;
  const model = new NativeHumanoidRigAdapter();
  model.getProfile = model.setCalibration = () => structuredClone(body);
  const shared = new SharedHumanoidRigAdapter(model);
  try {
    const plan: PerformancePlan = { schemaVersion: 2, duration: 2, tempoCount: 1, diagnostics: [], kit: [], hits };
    const pose = createRestRigPose(shared.setCalibration(shared.getCalibration()));
    pose.set(hits[1].target, limb * 12 + 9);
    pose.set([(limb ? -1 : 1) * .1, 1.09, .72], other * 12 + 9);
    new Quaternion().toArray(pose, 57 + 4 * other);
    const original = pose.slice();
    let result!: Float32Array;
    const sample = (t: number) => {
      shared.applyAt(pose, plan, t, attached => result = attached);
      return result;
    };
    const at = sample(1);
    for (const i of [9, 21]) expect(at.slice(i, i + 3)).toEqual(original.slice(i, i + 3));
    const heading = new Vector3(0, 0, 1).applyQuaternion(new Quaternion().fromArray(at, 57 + 4 * other));
    expect(heading.y).toBeGreaterThan(.10);
    sample(1.4);
    expect(sample(1)).toEqual(at);
    expect(pose).toEqual(original);
  } finally { shared.dispose(); }
});

it.each([0, 1])('follows the high hand into a wide crossing by hand %i between attacks', limb => {
  const { body, hits } = passage(limb), side = limb ? 1 : -1;
  body.lengths[limb] = [.17, .18];
  hits[0] = { ...hits[0], limb: 1 - limb, time: .7, target: [-side * .38, 1.2, .65] };
  hits.pop();
  const model = new NativeHumanoidRigAdapter();
  model.getProfile = model.setCalibration = () => structuredClone(body);
  const shared = new SharedHumanoidRigAdapter(model);
  try {
    const plan: PerformancePlan = { schemaVersion: 2, duration: 2, tempoCount: 1, diagnostics: [], kit: [], hits };
    const pose = createRestRigPose(shared.setCalibration(shared.getCalibration()));
    const single = { ...plan, hits: [hits[1]] };
    const at = (time: number, score = plan) => {
      let attached!: Float32Array;
      shared.applyAt(pose, score, time, p => attached = p);
      return new Quaternion().fromArray(attached, 73);
    };
    const peak = at(.89);
    expect((peak.z - at(.89, single).z) * side).toBeGreaterThan(.05);
    expect(at(.7)).toEqual(at(.7, single));
    expect(at(1)).toEqual(at(1, single));
    expect(at(.89)).toEqual(peak);
  } finally { shared.dispose(); }
});

function pairedPass(limb: number) {
  const { body, hits, levers } = passage(limb), side = limb ? 1 : -1, other = 1 - limb;
  body.lengths[limb] = [.20, .20];
  const high: Hit = { ...hits[0], limb: other, time: .65, target: [-side * .38, 1.2, .65] };
  const low: Hit = { ...hits[2], time: 1, target: [-side * .07, .82, .63] };
  return { body, hits, levers, side, other, high, low };
}

function pairedRig(limb: number) {
  const pass = pairedPass(limb), { body, levers } = pass;
  const model = new NativeHumanoidRigAdapter();
  model.getProfile = model.setCalibration = () => structuredClone(body);
  Object.defineProperty(model, 'sharedClavicles', { value: levers });
  const shared = new SharedHumanoidRigAdapter(model);
  return { ...pass, shared };
}

it.each([0, 1])('opens hand %i under a descending stroke before a paired crossing', limb => {
  const { body, hits, levers, high, low, side } = pairedPass(limb);
  const chord = [high, hits[1], low];
  const at = (time: number, notes = chord) => shoulderReach(body, levers, notes, time);
  expect(at(.70).under[limb]).toBe(0);
  expect(at(.90).under[limb]).toBe(1);
  expect(at(.90).under[1 - limb]).toBe(0);
  expect(at(1).under[limb]).toBe(0);
  expect(at(1).arrival[limb]).toBe(1);
  expect(at(1.08).arrival[limb]).toBe(0);
  // The returning hand gets an extra tilt only when the lower hand
  // has had time to settle. Intervening opposite-hand hits do not count.
  const from = (gap: number) => [{ ...hits[0], id: 3, time: 1 - gap }, ...chord];
  expect(at(.90, from(.40)).waiting[limb]).toBe(0);
  expect(at(.90, from(.52)).waiting[limb]).toBeCloseTo(.5);
  expect(at(.90, from(.65)).waiting[limb]).toBe(1);
  expect(at(1, from(.65)).waiting[limb]).toBe(0);
  expect(at(.90, [high, low, hits[1]]).waiting).toEqual(at(.90).waiting);
  expect(at(.90, [high, low, hits[1]]).under).toEqual(at(.90).under);
  expect(at(.90, [high, hits[1]]).under[limb]).toBe(0);
  expect(at(.90, [{ ...high, time: .78 }, hits[1], low]).under[limb]).toBe(0);
  expect(at(.90, [{ ...high, time: .25 }, hits[1], low]).under[limb]).toBe(0);
  expect(at(.90, [{ ...high, target: [-side * .38, .98, .65] }, hits[1], low]).under[limb]).toBe(0);
});

it.each([0, 1])('leads the lower arm through a paired return and releases the grip before impact on side %i', limb => {
  const { body, hits, levers, high, low } = pairedPass(limb);
  const lever = new Vector3(...levers[limb]!);
  const at = (time: number, gap = .65, pair = [hits[1], low]) =>
    shoulderReach(body, levers, [{ ...hits[0], id: 3, time: 1 - gap }, high, ...pair], time);
  // With time to wait, the shoulder can advance during the opposite
  // hand's stroke. A recently played arm keeps its shorter preparation.
  expect(at(.48).open[limb]).toBe(0);
  expect(at(.60, .40).open[limb]).toBe(0);
  const early = at(.60);
  expect(early.open[limb]).toBeGreaterThan(0);
  expect(early.offsets[limb].z).toBeGreaterThan(at(.60, .40).offsets[limb].z);
  expect(early.liftOver).toEqual([0, 0]);
  expect(at(.85).liftOver[limb]).toBeGreaterThan(.95);
  expect(at(.85, .40).liftOver[limb]).toBe(0);
  expect(at(.96).liftOver[limb]).toBe(0);
  expect(at(1).open).toEqual([0, 0]);
  expect(at(1).offsets[limb].z).toBeGreaterThan(at(1, .65, [hits[1]]).offsets[limb].z);
  expect(at(1.19).offsets[limb]).toEqual(at(1.19, .65, [hits[1]]).offsets[limb]);
  for (const t of [.61, .76, .92, 1, 1.09]) {
    const pose = at(t);
    expect(lever.clone().add(pose.offsets[limb]).length()).toBeCloseTo(lever.length(), 9);
    expect(at(t, .65, [low, hits[1]])).toEqual(pose);
  }
  levers[1 - limb] = null;
  expect(at(.85).open).toEqual([0, 0]);
});

it.each([0, 1])('shares a vertical reversal with the stick during the paired pass on side %i', limb => {
  const { body, hits, side, high, low, shared } = pairedRig(limb);
  try {
    const pose = createRestRigPose(shared.setCalibration(shared.getCalibration()));
    const plan: PerformancePlan = { schemaVersion: 2, duration: 2, tempoCount: 1, diagnostics: [], kit: [],
      hits: [high, hits[1], low] };
    const i = 12 * limb, root = new Vector3(...body.roots[limb]);
    new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -side * 1.12).toArray(pose, 57 + limb * 4);
    pose.set(low.target, (1 - limb) * 12 + 9);
    const wrist = (height: number, time: number) => {
      root.clone().add(new Vector3(-side * .32, height, .44)).toArray(pose, i + 9);
      let attached!: Float32Array;
      shared.applyAt(pose, plan, time, p => attached = p);
      expect(attached.slice(i + 9, i + 12)).toEqual(pose.slice(i + 9, i + 12));
      return attached[i + 7];
    };
    const pass = wrist(.03, .90) - wrist(-.03, .90);
    const after = wrist(.03, 1.30) - wrist(-.03, 1.30);
    expect(pass).toBeGreaterThan(0);
    expect(pass).toBeLessThan(.8 * after);
    expect(wrist(.03, .90) - wrist(-.03, .90)).toBe(pass);
  } finally { shared.dispose(); }
});

it.each([0, 1])('lifts the descending shaft over a waiting hand %i without shifting either target', limb => {
  const { hits, other, high, low, shared } = pairedRig(limb);
  try {
    const pose = createRestRigPose(shared.setCalibration(shared.getCalibration()));
    pose.set(low.target, other * 12 + 9);
    new Quaternion().toArray(pose, 57 + 4 * other);
    const sample = (pause: number, t: number, pair = [hits[1], low]) => {
      const prior = { ...hits[0], id: 3, time: 1 - pause };
      const plan: PerformancePlan = { schemaVersion: 2, duration: 2, tempoCount: 1, diagnostics: [],
        kit: [], hits: [prior, high, ...pair] };
      let attached!: Float32Array;
      shared.applyAt(pose, plan, t, p => attached = p);
      for (const i of [9, 21]) expect(attached.slice(i, i + 3)).toEqual(pose.slice(i, i + 3));
      return new Vector3(0, 0, 1).applyQuaternion(new Quaternion().fromArray(attached, 57 + 4 * other));
    };
    const lifted = sample(.65, .90);
    const short = sample(.40, .90);
    expect(lifted.y - short.y).toBeGreaterThan(.12);
    expect((lifted.x - short.x) * (other ? -1 : 1)).toBeGreaterThan(.04);
    expect(sample(.65, 1)).toEqual(sample(.40, 1));
    expect(sample(.65, .90, [low, hits[1]])).toEqual(lifted);
  } finally { shared.dispose(); }
});

it.each([0, 1])('carries hand %i across the chest after an alternating edge hit and clears the cuff on arrival', limb => {
  const { body } = passage(limb), side = limb ? 1 : -1;
  const edge: Hit = {
    id: 1, limb, time: 1, tick: 480, track: 1, channel: 9, note: 38, velocity: 90,
    instrument: 'snare', articulation: 'rimshotEdge', target: [-side * .05, .82, .49],
  };
  const grace: Hit = { ...edge, id: 0, time: .98, limb: 1 - limb, articulation: 'center' };
  const hat: Hit = { ...edge, id: 2, time: 1.16, instrument: 'openHat', articulation: 'open', target: [-side * .47, .98, .45] };
  const plan: PerformancePlan = {
    schemaVersion: 2, duration: 2, tempoCount: 1, diagnostics: [], kit: [], hits: [grace, edge, hat],
  };
  const model = new NativeHumanoidRigAdapter();
  model.getProfile = model.setCalibration = () => structuredClone(body);
  const shared = new SharedHumanoidRigAdapter(model);
  try {
    const pose = createRestRigPose(shared.setCalibration(shared.getCalibration()));
    pose.set([-side * .21, .95, .46], limb * 12 + 9);
    pose.set([-side * .08, .82, .61], (1 - limb) * 12 + 9);
    new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -side * .9).toArray(pose, 57 + 4 * limb);
    const sample = (time: number, score = plan) => {
      let attached!: Float32Array;
      shared.applyAt(pose, score, time, p => attached = p);
      for (const i of [9, 21]) expect(attached.slice(i, i + 3)).toEqual(pose.slice(i, i + 3));
      return new Vector3().fromArray(attached, limb * 12 + 6);
    };
    const plain = { ...plan, hits: [grace, { ...edge, articulation: undefined }, hat] };
    const middle = sample(1.10);
    expect(middle.z).toBeGreaterThan(sample(1.10, plain).z + .01);
    expect(sample(1)).toEqual(sample(1, plain));
    expect(sample(1.16)).toEqual(sample(1.16, plain));
    expect(sample(1.10)).toEqual(middle);
    const blocked = { ...plan, hits: [grace, edge, { ...hat, id: 3, time: 1.06 }, hat] };
    expect(sample(1.10, blocked)).toEqual(sample(1.10, { ...blocked, hits: blocked.hits.map(h =>
      h === edge ? { ...h, articulation: undefined } : h) }));

    // The same crossing ends close to a deep chest. Only the flared
    // sleeve needs the extra opening during the first rebound.
    const geo = body.bodyGeometry!;
    geo.torso.halfExtents[2] = .15;
    geo.torso.center[2] = body.roots[limb][2] + .03;
    geo.armRadii[limb] = [.07, .07];
    shared.setCalibration(shared.getCalibration());
    pose.set(hat.target, limb * 12 + 9);
    pose.set([side * .05, .82, .45], (1 - limb) * 12 + 9);
    pose[limb * 12 + 7] = pose[(1 - limb) * 12 + 7] + .05;
    expect(sample(1.16)).toEqual(sample(1.16, plain));
    geo.armRadii[limb][0] = .04;
    shared.setCalibration(shared.getCalibration());
    const rebound = sample(1.18);
    expect(rebound.z).toBeGreaterThan(sample(1.18, plain).z + .01);
    expect(sample(1.26)).toEqual(sample(1.26, plain));
    expect(sample(1.18)).toEqual(rebound);
  } finally { shared.dispose(); }
});

it.each([0, 1])('opens a flared cuff earlier on a low snare approach on side %i', limb => {
  const { body, hits } = passage(limb), side = limb ? 1 : -1;
  body.roots[limb] = [side * .16, 1, .20];
  body.lengths[limb] = [.30, .30];
  body.bodyGeometry!.torso.halfExtents = [.17, .17, .12];
  body.gripOffsets[limb] = [0, 0, 0];
  body.tipOffsets[limb] = [0, 0, .30];
  delete body.handFrames![limb].palmRollRange;
  const target: Vec3 = [side * .16, .70, .739];
  const plan: PerformancePlan = {
    schemaVersion: 2, duration: 2, tempoCount: 1, diagnostics: [], kit: [],
    hits: [{ ...hits[1], instrument: 'snare', articulation: 'rimshot', target }],
  };
  const model = new NativeHumanoidRigAdapter();
  model.getProfile = model.setCalibration = () => structuredClone(body);
  const shared = new SharedHumanoidRigAdapter(model);
  try {
    const pose = createRestRigPose(shared.getProfile()), i = 12 * limb;
    pose.set(target, i + 9);
    pose.set([-side * .28, .90, .75], (1 - limb) * 12 + 9);
    new Quaternion().toArray(pose, 57 + 4 * limb);
    const sample = (upper: number, time: number) => {
      body.bodyGeometry!.armRadii[limb] = [upper, .07];
      shared.setCalibration(shared.getCalibration());
      let attached!: Float32Array;
      shared.applyAt(pose, plan, time, p => attached = p);
      expect(attached.slice(i + 9, i + 12)).toEqual(pose.slice(i + 9, i + 12));
      return side * attached[i + 6];
    };
    // At ~80 mm beyond the expanded torso only a flared sleeve needs room.
    const open = sample(.05, .96);
    expect(open).toBeGreaterThan(sample(.07, .96) + .005);
    expect(sample(.05, .80)).toBe(sample(.07, .80));
    expect(sample(.05, .96)).toBe(open);
  } finally { shared.dispose(); }
});

it('rounds the onset of the elbow reserve on a lateral return without moving the tip', () => {
  const { body } = passage(1);
  delete body.bodyGeometry;
  delete body.handFrames![1].palmRollRange;
  body.gripOffsets[1] = [0, 0, 0];
  body.tipOffsets[1] = [0, 0, .32];
  const model = new NativeHumanoidRigAdapter();
  model.getProfile = model.setCalibration = () => structuredClone(body);
  const shared = new SharedHumanoidRigAdapter(model);
  try {
    const pose = createRestRigPose(shared.setCalibration(shared.getCalibration()));
    const root = new Vector3(...body.roots[1]), reach = body.lengths[1][0] + body.lengths[1][1];
    new Quaternion().toArray(pose, 61);
    new Quaternion().toArray(pose, 73);
    const wrist = (fraction: number) => {
      pose.set(root.clone().add(new Vector3(fraction * reach, 0, .32)).toArray(), 21);
      let result!: Float32Array;
      shared.applyAt(pose, null, 0, p => result = p);
      expect(result.slice(21, 24)).toEqual(pose.slice(21, 24));
      return new Vector3().fromArray(result, 18);
    };
    const a = wrist(.785), b = wrist(.805), c = wrist(.825);
    // A level return starts rounding before the last 8% of reach.
    const early = wrist(.745);
    expect(early.x).toBeLessThan(root.x + .745 * reach - .002);
    expect(a.x).toBeLessThan(b.x);
    expect(c.x).toBeGreaterThan(b.x);
    expect(a.add(c).addScaledVector(b, -2).length()).toBeLessThan(.005 * reach);
  } finally { shared.dispose(); }
});

it('preserves adjacent contacts, simultaneous strokes, long waits and unsupported pairs', () => {
  for (const mode of ['near', 'same', 'paired', 'pairedEnd', 'busy', 'rest', 'fallback', 'unmapped', 'fixed']) {
    const { at, hits, levers, body } = passage(1);
    if (mode === 'near') hits[2].target[2] = .64;
    if (mode === 'same') hits[2].limb = 1;
    if (mode === 'paired') hits[2].time = 1;
    if (mode === 'pairedEnd') hits.push({ ...hits[1], id: 3, time: hits[2].time });
    if (mode === 'busy') hits[0].time = .85;
    if (mode === 'rest') hits[2].time = 1.60;
    if (mode === 'fallback') body.bodyGeometry!.source = 'skeleton-fallback';
    if (mode === 'unmapped') levers[0] = null;
    if (mode === 'fixed') delete body.handFrames![0].palmReference;
    expect(at(.98).pass, mode).toBe(0);
  }
});

it.each([0, 1])('leads a low crossing with the cuff-side clavicle on side %i', limb => {
  const { at, body, hits, levers } = passage(limb);
  // Keep the side overhang above its transition while varying depth.
  body.bodyGeometry!.torso.halfExtents[0] = .24;
  const ordinary = at(1);
  body.bodyGeometry!.torso.halfExtents[2] = .20;
  body.bodyGeometry!.armRadii[limb][1] = .07;
  const wide = at(1);
  expect(wide.offsets[limb].z).toBeGreaterThan(ordinary.offsets[limb].z);
  const lever = new Vector3(...levers[limb]!);
  expect(lever.clone().add(wide.offsets[limb]).length()).toBeCloseTo(lever.length(), 8);
  expect(wide.offsets[1 - limb]).toEqual(ordinary.offsets[1 - limb]);
  expect(wide.pass).toBe(ordinary.pass);
  expect(at(hits.at(-1)!.time + .5).offsets[limb].length()).toBe(0);
});

it.each([0, 1])('finishes a low crossing over a projecting chest for a flared cuff on side %i', limb => {
  const { at, body, hits } = passage(limb);
  const geo = body.bodyGeometry!;
  const root = body.roots[limb], side = limb ? 1 : -1;
  hits.splice(0, 1);
  hits.pop();
  hits[0].target = [-side * .65, root[1] - .30, .45];
  geo.torso.halfExtents = [.25, .17, .14];
  geo.torso.center[2] = root[2] + .025;
  geo.armRadii[limb] = [.045, .065];
  const before = at(.90), approach = at(.92), impact = at(1);
  // Hold total chest depth constant while removing the forward offset.
  geo.torso.center[2] = root[2];
  geo.torso.halfExtents[2] += .025;
  const ordinary = at(1);
  expect(before.offsets[limb].z).toBeCloseTo(at(.90).offsets[limb].z, 8);
  expect(approach.offsets[limb].z).toBeGreaterThan(at(.92).offsets[limb].z);
  expect(impact.offsets[limb].z).toBeGreaterThan(ordinary.offsets[limb].z);
  expect(impact.lean).toBeGreaterThan(ordinary.lean);
  expect(impact.lean).toBeLessThan(.24);
});

it.each([0, 1])('shares a deep and wide low crossing on side %i with the torso', limb => {
  const { at, body, hits, levers } = passage(limb);
  const geo = body.bodyGeometry!;
  geo.torso.halfExtents = [.24, .17, .20];
  geo.armRadii[limb][1] = .08;
  const crossing = at(1);
  expect(crossing.lean).toBeGreaterThan(.01);
  expect(crossing.lean).toBeLessThan(.24);
  geo.torso.halfExtents[2] = .12;
  expect(at(1).lean).toBeLessThan(.16);
  geo.torso.halfExtents[2] = .20;
  expect(at(2).lean).toBe(0);
  expect(at(1)).toEqual(crossing);
  const side = limb ? 1 : -1;
  geo.torso.halfExtents[0] = .05;
  expect(at(1).lean).toBe(0);
  geo.torso.halfExtents[0] = .24;
  for (const hit of hits) if (hit.limb === limb) hit.target[0] = side * .42;
  expect(at(1).lean).toBe(0);
  for (const hit of hits) if (hit.limb === limb) hit.target[0] = -side * .42;
  levers[1 - limb] = null;
  expect(at(1).lean).toBe(0);
});

it.each([0, 1])('carries a wide sleeve between head strokes on side %i', limb => {
  const { at, body, hits } = passage(limb);
  body.bodyGeometry!.torso.halfExtents = [.28, .17, .15];
  body.bodyGeometry!.armRadii[limb][1] = .08;
  hits.pop();
  for (const hit of hits) {
    hit.target = [body.roots[limb][0], .84, .60];
    hit.instrument = 'snare';
    hit.articulation = 'rimshot';
  }
  const between = at(.92);
  expect(at(.68).lean).toBeGreaterThan(0);
  expect(between.lean).toBeGreaterThan(.15);
  expect(between.lean).toBeLessThan(.24);
  expect(at(1.30).lean).toBe(0);
  expect(at(.92)).toEqual(between);
  for (const hit of hits) hit.articulation = 'rimshotEdge';
  expect(at(.92).lean).toBe(0);
});
