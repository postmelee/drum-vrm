// Compare a prepared performance with its matching WASM. Output contains
// per-hit timing and should stay with the private verification material.
import { readFileSync } from 'node:fs';
import { Quaternion, Vector3 } from 'three';
import { initSync, Performance } from '../src/wasm/drum_engine.js';

const [file, start, end, mode] = process.argv.slice(2);
if (!file || !Number.isFinite(+start) || !Number.isFinite(+end) || +end <= +start
    || (mode && mode !== '--returns')) {
  throw Error('Usage: node scripts/stroke-review.mjs PREPARED_JSON START_SECONDS END_SECONDS [--returns]');
}
initSync({ module: readFileSync(new URL('../src/wasm/drum_engine_bg.wasm', import.meta.url)) });
const raw = readFileSync(file, 'utf8');
const { plan, profile } = JSON.parse(raw);
if (mode === '--returns' && !profile?.handFrames) {
  throw Error('Snare return measurements require a calibrated hand frame on each arm.');
}
const engine = Performance.from_prepared_json(raw, plan.midiHash, JSON.stringify(profile));

function sample(time, limb) {
  const pose = engine.evaluate_rig_at(time);
  const point = k => new Vector3().fromArray(pose, limb * 12 + k);
  const rotation = new Quaternion().fromArray(pose, 57 + 4 * limb).normalize();
  const wrist = point(6), elbow = point(3);
  const shaft = new Vector3(0, 0, 1).applyQuaternion(rotation);
  const grip = new Vector3(...profile.gripOffsets[limb]).applyQuaternion(rotation).add(wrist);
  return { wrist, elbow, shaft, grip, rotation, tip: point(9), bend: wrist.clone().sub(elbow).angleTo(shaft) };
}

// Measure the entire same-hand return, including the opposite hand's beat.
// Keep the exact endpoints and use equal intervals of at most 1 ms.
function measureReturn(hit, next) {
  const { time, limb, velocity } = hit;
  const dt = next.time - time, count = Math.ceil(dt * 1000), hz = count / dt;
  const row = { time, limb, velocity, nextVelocity: next.velocity, gapMs: dt * 1000,
    riseMm: 0, riseMs: 0, pitchRangeDeg: 0, handSwingDeg: 0, tipMm: 0, wristMm: 0,
    elbowMm: 0, shaftRadPerSec: 0, peakMps: 0, releaseMps: 0, arrivalMps: 0 };
  const impact = sample(time, limb);
  const forearm = p => p.wrist.clone().sub(p.elbow).normalize();
  const initial = forearm(impact);
  const axis = new Vector3(...profile.handFrames[limb].forearm)
    .applyQuaternion(new Quaternion(...profile.contactRotations[limb]).invert());
  const hand = axis.clone().applyQuaternion(impact.rotation);
  let last = impact, low = Math.asin(impact.shaft.y), high = low;
  for (let i = 1; i <= count; i++) {
    const p = sample(i === count ? next.time : time + i / hz, limb);
    const rise = (p.tip.y - impact.tip.y) * 1000;
    if (rise > row.riseMm) {
      row.riseMm = rise;
      row.riseMs = i * 1000 / hz;
    }
    const pitch = Math.asin(p.shaft.y);
    low = Math.min(low, pitch);
    high = Math.max(high, pitch);
    // Remove the shortest rotation of the forearm from the hand direction.
    const aligned = axis.clone().applyQuaternion(p.rotation)
      .applyQuaternion(new Quaternion().setFromUnitVectors(forearm(p), initial));
    row.handSwingDeg = Math.max(row.handSwingDeg, hand.angleTo(aligned) * 180 / Math.PI);
    const step = p.tip.distanceTo(last.tip);
    row.tipMm += step * 1000;
    row.wristMm += p.wrist.distanceTo(last.wrist) * 1000;
    row.elbowMm += p.elbow.distanceTo(last.elbow) * 1000;
    row.shaftRadPerSec = Math.max(row.shaftRadPerSec, p.shaft.angleTo(last.shaft) * hz);
    row.peakMps = Math.max(row.peakMps, step * hz);
    if (i === 1) row.releaseMps = (p.tip.y - last.tip.y) * hz;
    if (i === count) row.arrivalMps = (last.tip.y - p.tip.y) * hz;
    last = p;
  }
  row.pitchRangeDeg = (high - low) * 180 / Math.PI;
  return row;
}

function measure(hit, next) {
  const { time, limb, instrument, velocity } = hit;
  const row = { time, limb, instrument, velocity, shaftRadPerSec: 0, bendTravelRad: 0,
    gripMm: 0, wristMm: 0, elbowMm: 0, downMps: 0, releaseMps: 0, reversals: 0,
    riseMm: 0, riseMs: 0 };
  const impact = sample(time, limb);
  let previous = sample(time - 0.080, limb), sign = 0;
  // Time is anchored to this impact, independent of the video frame rate.
  // Stop the rise measurement before any subsequent same-hand strike.
  const gapMs = next ? Math.min(350, (next.time - time) * 1000) : 80;
  for (let ms = -79; ms <= Math.max(80, Math.floor(gapMs)); ms++) {
    const current = ms === 0 ? impact : sample(time + ms / 1000, limb);
    const speed = (current.tip.y - previous.tip.y) * 1000;
    if (ms > -40 && ms <= 0) {
      row.shaftRadPerSec = Math.max(row.shaftRadPerSec, current.shaft.angleTo(previous.shaft) * 1000);
      row.bendTravelRad += Math.abs(current.bend - previous.bend);
      row.gripMm += current.grip.distanceTo(previous.grip) * 1000;
      row.wristMm += current.wrist.distanceTo(previous.wrist) * 1000;
      row.elbowMm += current.elbow.distanceTo(previous.elbow) * 1000;
      row.downMps = Math.max(row.downMps, -speed);
    }
    if (ms === 1) row.releaseMps = speed;
    if (ms <= 80 && Math.abs(speed) > 0.015) {
      if (sign && sign !== Math.sign(speed)) row.reversals++;
      sign = Math.sign(speed);
    }
    const rise = (current.tip.y - impact.tip.y) * 1000;
    if (ms > 0 && ms < gapMs && rise > row.riseMm) {
      row.riseMm = rise;
      row.riseMs = ms;
    }
    previous = current;
  }
  return row;
}

try {
  const rows = [];
  for (const limb of [0, 1]) {
    const lane = plan.hits.filter(hit => hit.limb === limb);
    for (const [i, hit] of lane.entries()) {
      if (hit.time < +start || hit.time >= +end) continue;
      const next = lane[i + 1];
      if (mode === '--returns') {
        if (hit.instrument === 'snare' && hit.articulation === 'center' && next?.pieceId === hit.pieceId
            && next.articulation === 'center' && next.time <= +end
            && next.time > hit.time && next.time - hit.time <= .35) {
          rows.push(measureReturn(hit, next));
        }
      } else if (hit.pieceId === lane[i - 1]?.pieceId) {
        rows.push(measure(hit, next));
      }
    }
  }
  console.log(JSON.stringify({ planner: plan.plannerVersion, rows }, null, 2));
} finally {
  engine.free();
}
