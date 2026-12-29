import { Vector3 } from 'three';
import { expect, it } from 'vitest';
import { NativeHumanoidRigAdapter } from '../src/rig-humanoid';
import { followPhrase } from '../src/rig-phrase';
import type { Hit, PerformancePlan, Vec3 } from '../src/types';

function strike(time: number, limb: number, target: Vec3, velocity = 110): Hit {
  const tick = Math.round(time * 960);
  return { id: tick + limb, time, tick, track: 0, channel: 9, note: 45,
    instrument: 'tomLow', limb, target, velocity };
}

function passage(hits: Hit[]) {
  const model = new NativeHumanoidRigAdapter(), body = model.getProfile();
  model.dispose();
  body.torsoPivot = [0, .95, .2];
  body.bodyGeometry = { version: 1, source: 'mesh-estimate', sampleCount: 96,
    torso: { center: [0, .95, .2], halfExtents: [.12, .16, .1] },
    armRadii: [[.04, .03], [.04, .03]], handRadii: [.04, .04] };
  const levers: (Vec3 | null)[] = [[-.07, -.02, 0], [.07, -.02, 0]];
  for (const l of [0, 1]) {
    body.handFrames![l].palmReference = 'shaftHeading';
    body.lengths[l] = [.19, .20];
    body.roots[l] = [l ? .10 : -.10, 1.11, .2];
    body.gripOffsets[l] = [0, 0, .045];
    body.tipOffsets[l] = [0, 0, .31];
  }
  const plan: PerformancePlan = { schemaVersion: 2, duration: 3, tempoCount: 1, diagnostics: [], kit: [], hits };
  function at(time: number, rest = 0) {
    const turn = new Vector3(), offsets = [new Vector3(), new Vector3()];
    const reach = followPhrase(body, levers, plan, hits, time, turn, offsets, rest);
    for (const l of [0, 1]) {
      const rest = levers[l];
      if (rest) expect(offsets[l].clone().add(new Vector3(...rest)).length()).toBeCloseTo(Math.hypot(...rest), 10);
    }
    return { turn, offsets, reach };
  }
  return { plan, body, levers, at };
}

it('opens before an accent and settles after it, with less travel for a quiet hit', () => {
  const drive = (v: number) => passage([strike(.4, 0, [0, .89, .64], 45),
    strike(1, 0, [0, .89, .64], v), strike(1.6, 0, [0, .89, .64], 45)]).at;
  const loud = drive(120), quiet = drive(40);
  expect(loud(.83).turn.x).toBeLessThan(-.025);
  expect(loud(1.065).turn.x).toBeGreaterThan(.025);
  expect(loud(1.065).turn.x).toBeGreaterThan(4 * quiet(1.065).turn.x);
  expect(loud(.9).offsets[0].y).toBeGreaterThan(loud(1.1).offsets[0].y);
  expect(loud(.9).offsets[1].length()).toBe(0);
  expect(loud(2.4)).toEqual(loud(-.4));
  expect(loud(1.065, 1)).toEqual(loud(-.4));
});

it.each([0, 1])('looks toward a cluster and keeps the outgoing elbow free in a sweep by hand %i', hand => {
  const sign = hand ? 1 : -1;
  const moving = passage([strike(.83, hand, [.56 * sign, .81, .54]),
    strike(.91, 1 - hand, [0, .89, .64]), strike(1, hand, [-.06 * sign, .86, .62]),
    strike(1.16, hand, [-.41 * sign, .98, .45]), strike(1.32, hand, [-.41 * sign, .98, .45])]);
  expect(sign * moving.at(1.08).turn.z).toBeLessThan(-.1);
  expect(sign * moving.at(1.15).turn.y).toBeLessThan(-.04);
  const a = moving.at(1.08);
  moving.at(1.88);
  expect(moving.at(1.08)).toEqual(a);
  // A single passing note has less pull than the two surrounding ones.
  const cluster = passage([strike(.84, hand, [.5 * sign, .85, .56]),
    strike(1, 1 - hand, [-.5 * sign, .85, .56]), strike(1.16, hand, [.5 * sign, .85, .56])]);
  expect(sign * cluster.at(.9).turn.y).toBeGreaterThan(0);
});

it.each([0, 1])('prepares the trunk before clavicle %i and holds it through an opposite hit', hand => {
  const sign = hand ? 1 : -1;
  const { at } = passage([strike(1, hand, [.34 * sign, 1.33, .94]),
    strike(1.42, 1 - hand, [0, .89, .64]), strike(2.1, hand, [.38 * sign, .88, .54])]);
  const early = at(.61).reach!;
  expect(early.blend).toBeGreaterThan(0);
  expect(early.carry[hand]).toBe(0);
  expect(at(.84).reach!.carry[hand]).toBeGreaterThan(0);
  for (const time of [1, 1.09, 1.42]) {
    const reach = at(time).reach!;
    expect(reach.carry[hand]).toBeCloseTo(1);
    expect(reach.carry[1 - hand]).toBe(0);
    expect(reach.goal.length()).toBeCloseTo(1);
  }
  expect(at(2.2).reach).toBeUndefined();
  expect(at(.61).reach).toEqual(early);
});

it('retains dedicated contacts, missing mappings and non-natural grip policies', () => {
  const far = strike(1, 1, [.34, 1.33, .94]);
  const idle = passage([]).at(0);
  const isolated = strike(1, 1, [.35, .86, .5]);
  expect(passage([isolated, strike(1.28, 0, [-.46, .95, .57])]).at(1)).toEqual(idle);
  const pair = passage([far]);
  pair.plan.contactEvents = [{ version: 1, id: 'cue', sourceEventId: '0:1', hitId: null,
    time: .9, timeUs: 900000, velocity: 80, limb: 1, role: 'pairedTool', toolPart: 'stickShaft',
    pieceId: null, surfaceId: 'shaft', frame: 'world', localPoint: [0, 1, .5], localNormal: null,
    mechanismOffset: [0, 0, 0], status: 'planned' }];
  expect(pair.at(.9)).toEqual(idle);
  const catchPose = passage([far]);
  catchPose.plan.chokeGrabs = [{ time: .92, limb: 0, hitId: far.id, edge: far.target, normal: [0, 1, 0] }];
  expect(catchPose.at(1.1)).toEqual(idle);
  for (const articulation of ['sideStick', 'bell']) {
    expect(passage([{ ...far, articulation }, strike(1.12, 0, [-.31, .85, .64])]).at(1)).toEqual(idle);
  }
  const unsupported = passage([far]);
  unsupported.levers[0] = null;
  expect(unsupported.at(1)).toEqual(idle);
  const fixed = passage([far]);
  delete fixed.body.handFrames![1].palmReference;
  expect(fixed.at(1)).toEqual(idle);
  const fallback = passage([far]);
  fallback.body.bodyGeometry!.source = 'skeleton-fallback';
  expect(fallback.at(1)).toEqual(idle);
});
