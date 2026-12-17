// Compare a prepared performance with its matching WASM. Output contains
// per-hit timing and should stay with the private verification material.
import { readFileSync } from 'node:fs';
import { Quaternion, Vector3 } from 'three';
import { initSync, Performance } from '../src/wasm/drum_engine.js';

const [file, start, end] = process.argv.slice(2);
if (!file || !Number.isFinite(+start) || !Number.isFinite(+end) || +end <= +start) {
  throw Error('Usage: node scripts/stroke-review.mjs PREPARED_JSON START_SECONDS END_SECONDS');
}
initSync({ module: readFileSync(new URL('../src/wasm/drum_engine_bg.wasm', import.meta.url)) });
const raw = readFileSync(file, 'utf8');
const { plan, profile } = JSON.parse(raw);
const engine = Performance.from_prepared_json(raw, plan.midiHash, JSON.stringify(profile));

function sample(time, limb) {
  const pose = engine.evaluate_rig_at(time);
  const point = k => new Vector3().fromArray(pose, limb * 12 + k);
  const rotation = new Quaternion().fromArray(pose, 57 + 4 * limb).normalize();
  const wrist = point(6), elbow = point(3);
  const shaft = new Vector3(0, 0, 1).applyQuaternion(rotation);
  const grip = new Vector3(...profile.gripOffsets[limb]).applyQuaternion(rotation).add(wrist);
  return { wrist, elbow, shaft, grip, tip: point(9), bend: wrist.clone().sub(elbow).angleTo(shaft) };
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
      if (hit.time >= +start && hit.time < +end && hit.pieceId === lane[i - 1]?.pieceId) {
        rows.push(measure(hit, lane[i + 1]));
      }
    }
  }
  console.log(JSON.stringify({ planner: plan.plannerVersion, rows }, null, 2));
} finally {
  engine.free();
}
