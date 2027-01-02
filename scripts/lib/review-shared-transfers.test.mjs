import assert from 'node:assert/strict';
import test from 'node:test';
import { Vector3 } from 'three';
import { mappedWristMotion } from './review-shared-transfers.mjs';

const event = { source: ['left', 'right'], limb: 1, start: .01, end: .11 };
const close = (value, expected) => assert(Math.abs(value - expected) < 1e-8, value + ' vs ' + expected);

test('keeps the primary wrist measurements and report shape when sensitivity is off', () => {
  const at = t => [new Vector3(), new Vector3(3 * t, 4 * t, 0)];
  const base = mappedWristMotion(at, event);
  const { sensitivity, ...same } = mappedWristMotion(at, event, true);
  assert.deepEqual(Object.keys(base), [...Object.keys(event), 'peakMps', 'maxFrameStepMm']);
  assert.deepEqual(same, base);
  close(base.peakMps, 5);
  close(base.maxFrameStepMm, 5000 / 30);
  close(sensitivity.finePeakMps, 5);
  for (const f of sensitivity.frames) close(f.maxFrameStepMm, 5000 / f.fps);
  assert.equal(mappedWristMotion(at, { ...event, limb: 0 }, true).sensitivity.finePeakMps, 0);
});

test('measures a brief excursion between primary samples without moving either endpoint', () => {
  const e = { ...event, start: .40137, end: .49691 };
  const n = Math.ceil((e.end - e.start) * 960);
  const dt = (e.end - e.start) / n;
  const center = e.start + dt / 2;
  const times = new Set();
  const at = t => {
    assert(!times.has(t), 'the same pose was calculated twice');
    times.add(t);
    const pulse = Math.max(0, 1 - Math.abs(t - center) / (dt / 4));
    return [null, new Vector3(0, 0, pulse * .002)];
  };
  const { peakMps, sensitivity } = mappedWristMotion(at, e, true);
  assert.equal(peakMps, 0);
  assert.equal(sensitivity.intervals, n);
  assert.equal(sensitivity.fineIntervals, 4 * n);
  close(sensitivity.finePeakMps, .002 / (dt / 4));
  assert(times.has(e.start) && times.has(e.end) && times.has(center));
  assert((e.end - e.start) / sensitivity.fineIntervals <= 1 / 3840);
});

test('samples four 30 fps phases, two 60 fps phases and one 120 fps phase on the song clock', () => {
  const at = t => [null, new Vector3(t === 5 / 120 ? .1 : 0, 0, 0)];
  const { maxFrameStepMm, sensitivity } = mappedWristMotion(at, event, true);
  assert.equal(maxFrameStepMm, 0);
  const frames = sensitivity.frames.map(f => [f.fps, f.offsetSeconds * 120, f.maxFrameStepMm]);
  assert.deepEqual(frames, [
    [30, 0, 0], [30, 1, 100], [30, 2, 0], [30, 3, 0],
    [60, 0, 0], [60, 1, 100], [120, 0, 100],
  ]);
});

test('includes straddling steps and does not extend an exact hit by an extra frame', () => {
  const at = t => [null, new Vector3(t === 0 ? .25 : t === 4 / 30 ? .5 : 0, 0, 0)];
  const value = e => mappedWristMotion(at, e, true).sensitivity.frames[0].maxFrameStepMm;
  assert.equal(value(event), 500);
  assert.equal(value({ ...event, end: 3 / 30 }), 250);
  assert.equal(value({ ...event, start: 1 / 30, end: 3 / 30 }), 0);
});

test('sensitivity measures acceleration on both time grids without changing the default keys', () => {
  const at = t => [new Vector3(), new Vector3(1.5 * t * t, 0, -2 * t * t)];
  const { sensitivity } = mappedWristMotion(at, event, true);
  for (const a of [sensitivity.wristAccelerationMps2, sensitivity.fineWristAccelerationMps2]) {
    close(a.peak, 5);
    close(a.rms, 5);
  }
});
