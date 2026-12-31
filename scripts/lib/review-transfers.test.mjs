import assert from 'node:assert/strict';
import test from 'node:test';
import { comparePlans, screenTransfers, impactClearance, maxFrameStepMm, transferMotion, impactSteps, wristAcceleration, screenChanges, wristDifference, wristTrack } from './review-transfers.mjs';

const fastTransfers = hits => screenTransfers(hits).transfers;

function hit(id, time, limb, pieceId, x) {
  return { sourceEventId: id, time, timeUs: Math.round(time * 1e6), limb, target: [x, 1, 0], pieceId, velocity: 90 };
}

test('fast transfers follow consecutive assigned hits on the same hand', () => {
  const a = hit('a', 0, 1, 'tomLow', 0);
  const b = hit('b', .1, 1, 'crashRight', .62);
  const hits = [a, hit('k', .01, 3, 'kick', .2), hit('u', .04, null, 'snare', -.4),
    hit('l', .06, 0, 'snare', -.4), b];
  assert.deepEqual(fastTransfers(hits), [
    { limb: 1, start: 0, end: .1, from: 'tomLow', to: 'crashRight', source: ['a', 'b'], targetMps: .62 / .1 },
  ]);
  assert.deepEqual(fastTransfers([a, hit('x', .05, 1, 'tomLow', .5), b]), []);
  assert.deepEqual(fastTransfers([a, { ...b, limb: 0 }]), []);
  assert.deepEqual(fastTransfers([a, { ...b, target: [.59, 1, 0] }]), []);
  for (const time of [.045, .14]) {
    assert.equal(fastTransfers([a, { ...b, time, target: [6 * time, 1, 0] }]).length, 1);
  }
  for (const time of [.0449, .1401]) {
    assert.equal(fastTransfers([a, { ...b, time, target: [1, 1, 0] }]).length, 0);
  }
});

test('a small layout change can remove a transfer from the screen without reassigning a hit', () => {
  const tom = hit('a', 0, 1, 'tomLow', 0);
  const crash = hit('b', .1, 1, 'crashRight', .48);
  crash.target[1] = 1.37;
  const a = fastTransfers([tom, crash]);
  tom.target[1] += .02;
  const b = fastTransfers([tom, crash]);
  assert.deepEqual(screenChanges(a, b), { entered: [], exited: [['a', 'b']] });
  assert.deepEqual(screenChanges(b, a), { entered: [['a', 'b']], exited: [] });
  assert.deepEqual(screenChanges(a, a), { entered: [], exited: [] });
  const { transfers, belowThreshold } = screenTransfers([tom, crash], a);
  assert.deepEqual(transfers, []);
  assert.deepEqual(belowThreshold.map(e => e.source), [['a', 'b']]);
  assert(belowThreshold[0].targetMps < 6);
  assert.deepEqual(screenTransfers([tom, crash]).belowThreshold, []);
});

test('changes to the hand or its intervening stroke break the matched pair', () => {
  const tom = hit('a', 0, 1, 'tomLow', 0), crash = hit('b', .1, 1, 'crashRight', .62);
  const baseline = fastTransfers([tom, crash]);
  const close = hit('b', .1, 1, 'crashRight', .55);
  for (const hits of [
    [tom, hit('c', .04, 1, 'tomLow', 0), close],
    [{ ...tom, limb: 0 }, { ...close, limb: 0 }],
    [tom, { ...close, sourceEventId: 'different' }],
  ]) assert.deepEqual(screenTransfers(hits, baseline).belowThreshold, []);
  assert.throws(() => screenTransfers([tom, { ...close, target: [NaN, 0, 1] }]), /Invalid transfer/);
});

test('peak speeds use the named hand and include both subframe endpoints', () => {
  const event = { start: .213457, end: .294538, limb: 1 }, times = [];
  const { peakMps: speeds, wristAccelerationMps2 } = transferMotion({ evaluate_rig_at(t) {
    times.push(t);
    const pose = new Float64Array(77);
    pose[6] = t * 70;
    pose[15] = t * 2;
    pose[19] = t * 3;
    pose[20] = t * 4;
    pose[23] = t * 8;
    return pose;
  } }, event);
  assert.equal(times[0], event.start);
  assert.equal(times.at(-1), event.end);
  assert(times.length - 1 >= (event.end - event.start) * 3840);
  for (const [joint, speed] of Object.entries({ elbow: 2, wrist: 5, tip: 8 })) {
    assert(Math.abs(speeds[joint] - speed) < 1e-9);
  }
  assert(wristAccelerationMps2.peak < 1e-7);
  assert.throws(() => transferMotion({ evaluate_rig_at: () => new Float32Array(76) }, event));
});

test('visible steps include the frames on either side of a non-aligned hit', () => {
  const times = [];
  const player = { evaluate_rig_at(t) {
    times.push(t);
    const pose = new Float64Array(77);
    pose[6] = t * 100;
    pose[18] = t <= 3 / 30 ? 0 : .125;
    return pose;
  } };
  const event = { start: .048, end: .101, limb: 1 };
  assert.equal(maxFrameStepMm(player, event), 125);
  assert.deepEqual(times, [1 / 30, 2 / 30, 3 / 30, 4 / 30]);
});

test('two hands at once share one impact check and feet alone add none', () => {
  const hits = [hit('a', 0, 0, 'snare', 0), hit('b', 0, 1, 'tomLow', .4),
    hit('c', .1, 3, 'kick', .4), hit('d', .3, 1, 'tomLow', .4)];
  const player = { inspect_pose_at: t => JSON.stringify({
    armClearanceMeters: 0, stickClearanceMeters: -1e-6,
    torsoClearanceMeters: t === 0 ? -.002 : .002, crossClearanceMeters: .01,
  }) };
  assert.deepEqual(impactClearance(player, hits), {
    instants: 2, warnings: 1, worst: { field: 'torso', time: 0, meters: -.002 },
  });
  assert.deepEqual(impactClearance(player, [hits[2]]), { instants: 0, warnings: 0, worst: null });
  assert.throws(() => impactClearance({ inspect_pose_at: () => '{}' }, hits));
});

test('layout sensitivity compares simultaneous wrist positions, including pre-roll', () => {
  const plan = { preRoll: .5, duration: 1, tail: .25 };
  const track = offset => wristTrack({ evaluate_rig_at(t) {
    const pose = new Float32Array(77);
    pose[6] = t * 10;
    pose[20] = t === .5 ? offset : 0;
    return pose;
  } }, plan);
  const a = track(0), b = track(.125);
  const [left, right] = wristDifference(a, b);
  assert.equal(left.peakMm, 0);
  assert.deepEqual(right, { limb: 1, samples: 211, peakMm: 125, time: .5, p95Mm: 0 });
  assert.throws(() => wristDifference(a, { ...b, first: 0 }), /Different song clocks/);
});

test('a surface slide, limb change and contact loss remain separate from source drift', () => {
  const plan = {
    midiHash: 'fixture', hits: [hit('a', .125, 0, 'tomLow', 0)],
    contactEvents: [{ id: 'a', localPoint: [0, 0, 0] }, { id: 'b', localPoint: [0, 1, 0] }],
  };
  const modified = structuredClone(plan);
  modified.hits[0].target[1] += .02;
  modified.contactEvents[0].localPoint[1] += .003;
  modified.contactEvents.reverse();
  assert.deepEqual(comparePlans(plan, modified), {
    changedLimbs: 0, movedTargets: 1, movedPoints: 1, changedContacts: 0, changedTools: [],
  });
  modified.hits[0].limb = 1;
  modified.contactEvents.shift();
  assert.equal(comparePlans(plan, modified).changedLimbs, 1);
  assert.equal(comparePlans(plan, modified).changedContacts, 1);
  assert.throws(() => comparePlans(plan, { ...modified, tail: .3 }), /tail changed/);
  assert.throws(() => comparePlans(plan, { ...modified, timeSignatures: [] }), /timeSignatures changed/);
  modified.hits[0].timeUs++;
  assert.throws(() => comparePlans(plan, modified), /Source hit drift/);
});

test('a tool change can move the contact on the same cymbal edge', () => {
  const contact = { id: 'edge', pieceId: 'crash', surfaceId: 'edge', frame: 'local',
    toolPart: 'stickTip', time: .25, localPoint: [0, 0, 0] };
  const a = { hits: [], contactEvents: [contact] };
  const b = { hits: [], contactEvents: [{ ...contact, toolPart: 'stickShoulder', localPoint: [.03, .04, 0] }] };
  assert.deepEqual(comparePlans(a, b).changedTools, [
    { id: 'edge', time: .25, from: 'stickTip', to: 'stickShoulder', shiftMm: 50 },
  ]);
  b.contactEvents[0].frame = 'world';
  assert.equal(comparePlans(a, b).changedTools[0].shiftMm, null);
  assert.throws(() => comparePlans(a, { ...a, contactEvents: [contact, contact] }), /Duplicate contact/);
});

test('wrist acceleration includes reversals and normalizes by the interior sample count', () => {
  const samples = [[0, 0, 0], [3, 4, 0], [6, 8, 0], [3, 4, 0]];
  const result = wristAcceleration(samples, .5);
  assert.equal(result.peak, 40);
  assert.equal(result.rms, Math.sqrt(800));
  assert.throws(() => wristAcceleration(samples, 0));
  assert.throws(() => wristAcceleration([...samples, [NaN, 0, 0]], .5));
});

test('impact steps follow each assigned hand before and after an off-grid unison', () => {
  const t = .213457;
  const hits = [hit('sn', t, 0, 'snare', 0), hit('ft', t, 1, 'tomLow', .6),
    hit('k', t, 3, 'kick', .1), hit('u', t, null, 'openHat', .2)];
  const at = time => {
    const p = new Float64Array(77);
    if (time < t) p[7] = .012;
    if (time > t) { p[18] = .021; p[22] = .002; p[6] = .013; p[10] = .009; }
    return p;
  };
  const steps = impactSteps(hits, at);
  assert.equal(steps.seconds, 1 / 960);
  assert.equal(steps.hands, 2);
  assert.deepEqual(steps.before.flagged.map(s => s.sourceEventId), ['sn']);
  assert.deepEqual(steps.after.flagged.map(s => s.sourceEventId), ['ft']);
  assert.equal(steps.after.largest.wristMm, 21);
  assert.equal(steps.after.largest.tipMm, 2);
  assert.deepEqual(impactSteps(hits.slice(2), at).after, { largest: null, flagged: [] });
  assert.throws(() => impactSteps(hits, () => []));
});
