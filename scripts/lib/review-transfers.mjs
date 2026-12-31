import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { inspectedClearancePassed } from '../../src/review-clearance.ts';

const distance = (a, b, offset = 0) => Math.hypot(
  a[offset] - b[offset], a[offset + 1] - b[offset + 1], a[offset + 2] - b[offset + 2],
);
const hand = hit => hit.limb === 0 || hit.limb === 1;

// Use the assigned hand, including the immediately preceding hit even if
// the arm has played the same piece several times. The planner also checks
// feasibility, gestures and its search budget before it selects a path.
const transferKey = event => JSON.stringify([event.limb, ...event.source]);

export function screenTransfers(hits, baseline = []) {
  const reference = new Set(baseline.map(transferKey));
  const previous = [], transfers = [], belowThreshold = [];
  for (const hit of hits) {
    if (!hand(hit)) continue;
    const a = previous[hit.limb];
    previous[hit.limb] = hit;
    if (!a || a.pieceId === hit.pieceId) continue;
    const dt = hit.time - a.time;
    if (dt < .045 || dt > .14) continue;
    const meters = distance(a.target, hit.target);
    const event = {
      limb: hit.limb, start: a.time, end: hit.time, from: a.pieceId, to: hit.pieceId,
      source: [a.sourceEventId, hit.sourceEventId], targetMps: meters / dt,
    };
    assert(Number.isFinite(event.targetMps), 'Invalid transfer geometry');
    // Only the original pair qualifies as a control below the screen.
    // An inserted stroke or a different hand breaks that match.
    if (meters >= 6 * dt) transfers.push(event);
    else if (reference.has(transferKey(event))) belowThreshold.push(event);
  }
  return { transfers, belowThreshold };
}

function poseAt(player, time) {
  const pose = player.evaluate_rig_at(time);
  assert(pose.length === 77 && pose.every(Number.isFinite), 'Invalid rig pose at ' + time);
  return pose;
}

// A reassigned stroke can also enter or leave the set without a height edit.
export function screenChanges(first, second) {
  const a = new Set(first.map(transferKey)), b = new Set(second.map(transferKey));
  return {
    entered: second.filter(event => !a.has(transferKey(event))).map(event => event.source),
    exited: first.filter(event => !b.has(transferKey(event))).map(event => event.source),
  };
}

// The two ends have one-sided velocities. Measure acceleration at the
// interior samples, including changes of direction at constant speed.
export function wristAcceleration(positions, dt) {
  assert(positions.length >= 3 && dt > 0 && Number.isFinite(dt), 'Invalid acceleration grid');
  let peak = 0, sum = 0;
  for (let i = 1; i < positions.length - 1; i++) {
    const value = Math.hypot(...[0, 1, 2].map(k =>
      positions[i + 1][k] - 2 * positions[i][k] + positions[i - 1][k])) / (dt * dt);
    assert(Number.isFinite(value), 'Invalid wrist acceleration');
    sum += value * value;
    peak = Math.max(peak, value);
  }
  return { peak, rms: Math.sqrt(sum / (positions.length - 2)) };
}

// This screen covers same-piece strikes and isolated hits too. Keep
// before/after separate and count both hands at a simultaneous impact.
export function impactSteps(hits, at) {
  const seconds = 1 / 960;
  const assigned = hits.filter(hand);
  const side = sign => {
    let largest = null;
    const flagged = [];
    for (const { time, limb, sourceEventId, pieceId } of assigned) {
      const contact = at(time), next = at(time + sign * seconds);
      const wristMm = 1000 * distance(contact, next, limb * 12 + 6);
      const tipMm = 1000 * distance(contact, next, limb * 12 + 9);
      assert(Number.isFinite(wristMm + tipMm), 'Invalid impact at ' + time);
      const sample = { time, limb, sourceEventId, pieceId, wristMm, tipMm };
      if (!largest || wristMm > largest.wristMm) largest = sample;
      if (wristMm > 8000 * seconds && wristMm > 2 * tipMm) flagged.push(sample);
    }
    return { largest, flagged };
  };
  return { seconds, hands: assigned.length, before: side(-1), after: side(1) };
}

// Sample the exact two endpoints even when neither lies on a video frame.
export function transferMotion(player, event) {
  const { start, end, limb } = event;
  const n = Math.ceil((end - start) * 3840), dt = (end - start) / n;
  let previous = poseAt(player, start);
  const offset = limb * 12 + 6;
  const wrist = [previous.slice(offset, offset + 3)];
  const peaks = { wrist: 0, elbow: 0, tip: 0 };
  for (let i = 1; i <= n; i++) {
    const pose = poseAt(player, i === n ? end : start + dt * i);
    wrist.push(pose.slice(offset, offset + 3));
    peaks.wrist = Math.max(peaks.wrist, distance(previous, pose, limb * 12 + 6) / dt);
    peaks.elbow = Math.max(peaks.elbow, distance(previous, pose, limb * 12 + 3) / dt);
    peaks.tip = Math.max(peaks.tip, distance(previous, pose, limb * 12 + 9) / dt);
    previous = pose;
  }
  return { peakMps: peaks, wristAccelerationMps2: wristAcceleration(wrist, dt) };
}

// A smaller subframe peak can still produce a larger visible step. Match
// the original 30 fps clock, including each step that straddles a hit.
export function maxFrameStepMm(player, { start, end, limb }) {
  const first = Math.floor(start * 30), last = Math.ceil(end * 30);
  let previous = poseAt(player, first / 30), peak = 0;
  for (let i = first + 1; i <= last; i++) {
    const pose = poseAt(player, i / 30);
    peak = Math.max(peak, distance(previous, pose, limb * 12 + 6) * 1000);
    previous = pose;
  }
  return peak;
}

export function impactClearance(player, hits) {
  const times = new Set(hits.filter(hand).map(hit => hit.time));
  const fields = ['stick', 'arm', 'torso', 'cross'];
  let warnings = 0, worst = null;
  for (const time of times) {
    const inspection = JSON.parse(player.inspect_pose_at(time));
    const gaps = fields.map(key => inspection[key + 'ClearanceMeters']);
    assert(gaps.every(Number.isFinite), 'Missing impact clearance at ' + time);
    const gap = Math.min(...gaps);
    if (!inspectedClearancePassed(gap)) warnings++;
    if (!worst || gap < worst.meters) worst = { time, meters: gap, field: fields[gaps.indexOf(gap)] };
  }
  return { instants: times.size, warnings, worst };
}

export function wristTrack(player, plan) {
  const first = Math.ceil(-plan.preRoll * 120), last = Math.ceil((plan.duration + plan.tail) * 120);
  const xyz = new Float32Array((last - first + 1) * 6);
  for (let i = first; i <= last; ++i) {
    const pose = poseAt(player, i / 120);
    xyz.set(pose.subarray(6, 9), (i - first) * 6);
    xyz.set(pose.subarray(18, 21), (i - first) * 6 + 3);
  }
  return { first, last, xyz };
}

// Compare a wrist at the same song time across layouts. Never interpret
// this displacement as a velocity or as a collision with the player.
export function wristDifference(a, b) {
  assert(a.first === b.first && a.last === b.last, 'Different song clocks');
  return [0, 1].map(limb => {
    const values = [];
    let peakMm = -1, time;
    for (let tick = a.first; tick <= a.last; ++tick) {
      const delta = distance(a.xyz, b.xyz, (tick - a.first) * 6 + limb * 3) * 1000;
      if (delta > peakMm) { peakMm = delta; time = tick / 120; }
      values.push(delta);
    }
    values.sort((x, y) => x - y);
    return { limb, samples: values.length, peakMm, time, p95Mm: values[Math.ceil(.95 * values.length) - 1] };
  });
}

export function assertSameScore(a, b) {
  for (const key of ['midiHash', 'sourceEvents', 'omittedSourceEventIds', 'handOverrides', 'tempoMap', 'timeSignatures',
    'controls', 'preRoll', 'duration', 'tail']) {
    assert.deepEqual(a[key], b[key], key + ' changed');
  }
  const notes = p => p.hits.map(({ target, limb, ...hit }) => hit);
  assert.deepEqual(notes(a), notes(b), 'Source hit drift');
}

export function comparePlans(a, b) {
  assertSameScore(a, b);
  // Pair by ID. A surface adjustment can preserve both timing and assignment.
  const byId = p => new Map(p.contactEvents.map(e => [e.id, e]));
  const before = byId(a), after = byId(b);
  assert.equal(before.size, a.contactEvents.length, 'Duplicate contact');
  assert.equal(after.size, b.contactEvents.length, 'Duplicate contact');
  let movedPoints = 0, changedContacts = 0;
  const changedTools = [];
  for (const id of new Set([...before.keys(), ...after.keys()])) {
    const x = before.get(id), y = after.get(id);
    if (!x || !y) { changedContacts++; continue; }
    const { localPoint: u, ...first } = x, { localPoint: v, ...second } = y;
    if (!isDeepStrictEqual(u, v)) movedPoints++;
    if (!isDeepStrictEqual(first, second)) changedContacts++;
    if (x.toolPart !== y.toolPart) {
      const sameSurface = x.pieceId === y.pieceId && x.surfaceId === y.surfaceId && x.frame === y.frame;
      changedTools.push({
        id, time: x.time, from: x.toolPart, to: y.toolPart,
        shiftMm: sameSurface && u && v ? distance(u, v) * 1000 : null,
      });
    }
  }
  return {
    changedLimbs: a.hits.filter((h, i) => h.limb !== b.hits[i].limb).length,
    movedTargets: a.hits.filter((h, i) => distance(h.target, b.hits[i].target) > 1e-6).length,
    movedPoints, changedContacts, changedTools,
  };
}
