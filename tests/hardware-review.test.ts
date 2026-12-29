import { expect, it, vi } from 'vitest';
import { compareHardware } from '../src/hardware-review';
import type { PathFailures } from '../src/engine-protocol';
import { RIG_POSE_FLOATS, type PerformancePlan, type PoseInspection } from '../src/types';
import type { ExactFrame } from '../src/worker-performance';

const pause = async () => {};
const score = (): PerformancePlan => ({
  duration: 1, schemaVersion: 2, tempoCount: 1, kit: [], diagnostics: [],
  hits: [0, 1].map(i => ({
    id: i, tick: 240 + 12*i, time: .5 + .1*i, timeUs: 500000 + 100000*i, track: 0, eventIndex: i,
    sourceEventId: '0:'+i, channel: 9, note: 38, velocity: 82, instrument: 'snare', limb: i, target: [0,.8,.6],
  })),
});
const evidence = (plan = score(), failures: PathFailures = {}, values: (time: number) => Partial<PoseInspection> = () => ({}),
  pose: (time: number) => Float32Array = () => new Float32Array(RIG_POSE_FLOATS)) => ({
  plan, failures,
  inspect: vi.fn(async (times: number[]): Promise<ExactFrame[]> => times.map(time => ({
    pose: pose(time), inspection: {
      scope: 'skeletal-proxies', poseFloats: RIG_POSE_FLOATS, boneLengthErrorMeters: 0, torsoClearanceMeters: .01, armClearanceMeters: .01,
      stickClearanceMeters: .01, crossClearanceMeters: .01, toolEquipmentClearanceMeters: .01,
      toolPairClearanceMeters: .01, upperBodyCoreClearanceMeters: .01, equipmentClearanceMeters: .01,
      ...values(time),
    },
  }))),
});

it('allows new physical targets but rejects a different score, timing, dynamics or explicit edits', async () => {
  const a = evidence(), b = evidence();
  b.plan.hits[1].target[1] += .02;
  expect(await compareHardware(a, b, pause)).toMatchObject({ decision:'apply', movedTargets:1 });
  for (const change of [{ velocity: 83 }, { tick: 279 }, { timeUs: 500001 }, { sourceEventId: '1:2' }]) {
    const edited = evidence();
    Object.assign(edited.plan.hits[0], change);
    expect(await compareHardware(a,edited,pause)).toMatchObject({ decision: 'blocked', reason: 'source' });
    expect(edited.inspect).not.toHaveBeenCalled();
  }
  b.plan.handOverrides = { '0:1': 1 };
  expect((await compareHardware(a,b,pause)).decision).toBe('blocked');
});

it('rejects a new unassigned event even when the total is unchanged and protects explicit hands', async () => {
  const a = score(), b = score();
  a.hits[0].limb = null; b.hits[1].limb = null;
  expect(await compareHardware(evidence(a),evidence(b),pause)).toMatchObject({ decision:'blocked', missing:[1,1], first:.6 });
  const c = score(), d = score();
  d.hits[0].limb = 1;
  expect(await compareHardware(evidence(c),evidence(d),pause)).toMatchObject({ decision:'review', changedHands:1, firstHandChange:.5 });
  c.handOverrides = d.handOverrides = { '0:0':0 };
  expect((await compareHardware(evidence(c),evidence(d),pause)).decision).toBe('blocked');
});

it('requires the original planned contacts and never allows unresolved pitch, count-in or support', async () => {
  const a = score();
  a.contactEvents = [{id:'cue',time:.15,status:'planned'} as NonNullable<PerformancePlan['contactEvents']>[number]];
  expect(await compareHardware(evidence(a),evidence(),pause)).toMatchObject({ decision:'blocked', first:.15 });
  for (const code of ['CONTACT_PITCH_LIMIT','COUNT_IN_GESTURE_UNAVAILABLE','HAND_OVERRIDE_INFEASIBLE','EQUIPMENT_LAYOUT_CLEARANCE']) {
    const b = score(); b.diagnostics = [{code,message:'',time:.62}];
    expect(await compareHardware(evidence(),evidence(b),pause)).toMatchObject({ decision:'blocked', first:.62, contactCode:code });
  }
});

it('keeps worst depth, count, union and planner-only obstacles independent', async () => {
  const a = evidence(score(), { equipment:[100,.01], posture:[8,0], anatomy:[7,.12], palm:[2,.09] });
  for (const extra of [{ equipment:[2,.011] }, { posture:[9,0] }, { palm:[3,.01] }, { anatomy:[2,.13] }] as PathFailures[]) {
    const b = evidence(score(), { ...a.failures, equipment:[0,0], ...extra });
    expect((await compareHardware(a,b,pause)).decision).toBe('review');
  }
  for (const key of ['TOOL_PAIR_PATH_CLEARANCE','TOOL_EQUIPMENT_PATH_CLEARANCE']) {
    const b = evidence(score(), { [key]:[1,.0008] });
    expect((await compareHardware(a,b,pause)).decision).toBe('blocked');
  }
});

it('compares matching times even when a warning moves between hits with the same count and worst depth', async () => {
  const a = evidence(score(),{},time => time === .5 ? { equipmentClearanceMeters: -.001 } : {});
  const b = evidence(score(),{},time => time === .6 ? { equipmentClearanceMeters: -.001 } : {});
  const result = await compareHardware(a,b,pause);
  expect(a.inspect.mock.calls).toEqual(b.inspect.mock.calls);
  expect(result).toMatchObject({ decision:'review', newHits:1, first:.6, paired:{equipment:{before:{count:1},after:{count:1}}} });
  const other = evidence(score(),{},time => time === .6 ? { toolPairClearanceMeters: -.001 } : {});
  expect((await compareHardware(a,other,pause)).decision).toBe('blocked');
});

it('reports the longest contiguous overlap across batches and releases cancellation to the caller', async () => {
  const plan = score(); plan.duration = 10;
  const a = evidence(plan), b = evidence(plan,{},time => time >= 3 && time <= 6 ? { upperBodyCoreClearanceMeters: -.023 } : {});
  const check = await compareHardware(a,b,pause);
  expect(check.paired.torso?.after).toMatchObject({ longest:3, worst:.023 });
  expect(check.decision).toBe('review');
  await expect(compareHardware(a,b,async()=>{throw new DOMException('canceled','AbortError');})).rejects.toMatchObject({name:'AbortError'});
});

it('finds the peak wrist change between identical hits and keeps the earliest equal peak across batches', async () => {
  const plan = score(); plan.duration = 10;
  const next = evidence(plan, {}, undefined, time => {
    const pose = new Float32Array(RIG_POSE_FLOATS);
    pose[6] = .03; // A smaller left wrist change
    pose[9] = 1; // A tip is not a wrist
    if (time === 6 || time === 7) pose.set([0, .03, -.04], 18);
    return pose;
  });
  const review = await compareHardware(evidence(plan), next, pause);
  expect(review).toMatchObject({decision:'review', movedTargets:0, changedHands:0, wrist:{limb:1, time:6}});
  expect(review.wrist?.meters).toBeCloseTo(.05, 7);
  expect(next.inspect.mock.calls.length).toBeGreaterThan(1);
});

it('keeps numerical noise distinct from a missing or broken exact pose', async () => {
  const check = (f: Float32Array) => compareHardware(evidence(), evidence(score(), {}, undefined, () => f), pause);
  const low = new Float32Array(RIG_POSE_FLOATS);
  low[8] = .0000009;
  expect((await check(low)).decision).toBe('apply');
  low[8] = NaN;
  expect((await check(low)).decision).toBe('incomplete');
  expect((await check(new Float32Array(57))).decision).toBe('incomplete');
});

it('never turns missing data or an invalid clearance into an automatic pass', async () => {
  const a = score(); a.diagnostics = [{code:'POSTURE_LIMIT',message:'opaque'}];
  for (const b of [evidence(a), evidence(score(),{palm:[1,null]}),
    evidence(score(),{},() => ({toolPairClearanceMeters:undefined})),evidence(score(),{},() => ({armClearanceMeters:NaN}))]) {
    expect((await compareHardware(evidence(),b,pause)).decision).toBe('incomplete');
  }
});
