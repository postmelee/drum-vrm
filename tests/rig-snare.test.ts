import { Quaternion, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { carryBeadPitch, carryRimPitch, snareRollAt, snareRolls } from '../src/rig-snare';
import type { Hit, KitPiece } from '../src/types';

const radius = .1778, tube = .007, reach = .86 * (radius - tube);
const kit: KitPiece[] = [{
  id: 'snare', position: [0, 0, 0], radius, label: 'Snare',
  geometry: {
    version: 1, referenceRadius: radius, source: 'procedural',
    body: { center: [0, -.065, 0], halfExtents: [.19, .07, .19] },
    surface: { center: [0, 0, 0], radius: radius - tube, normal: [0, 1, 0] },
    hoop: { center: [0, -.003, 0], radius, tubeRadius: tube },
  },
}];
const hit: Hit = {
  id: 0, time: 1, tick: 480, track: 1, channel: 9, note: 32, velocity: 110,
  instrument: 'snare', limb: 1, target: [0, 0, -reach], articulation: 'rimshotEdge',
};
// For a radial approach the closest point on the hoop is directly in front
// of the stick. Solve the 2D line/tube tangency independently of the adapter.
const m = .002 / .045, intercept = .004 - m * .025;
const pitch = Math.atan(m) - Math.atan2(.003, radius - reach)
  + Math.asin((tube + intercept / Math.hypot(1, m)) / Math.hypot(radius - reach, .003));

function fixture(error = 0) {
  const pose = new Float32Array(77);
  const source = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), pitch + error);
  source.toArray(pose, 61);
  pose.set(hit.target, 21);
  const tool = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), .34).multiply(source);
  const grip = new Vector3(.03, -.025, .36);
  return { pose, tool, grip, offset: grip.clone().applyQuaternion(tool) };
}

function gap(tool: Quaternion) {
  const axis = new Vector3(0, 0, -1).applyQuaternion(tool);
  let best = Infinity;
  // Directly sample the near hoop arc at about 18 µm spacing.
  for (let i = -1800; i <= 1800; i++) {
    const angle = i * .0001;
    const v = new Vector3(radius * Math.sin(angle), -.003, reach - radius * Math.cos(angle));
    const axial = v.dot(axis), radial = v.addScaledVector(axis, -axial).length();
    best = Math.min(best, (radial - m * axial - intercept) / Math.hypot(1, m) - tube);
  }
  return best;
}

it('carries the bead pitch residual to the opposite side of an off-centre hoop', () => {
  // Radial approaches have a closed-form tangent to the circular rim tube.
  const tangent = (distance: number) =>
    Math.asin((tube + .006 - .00465) / Math.hypot(distance, .003)) - Math.atan2(.003, distance);
  const forward = new Vector3(0, 0, -1);
  const orientation = (angle: number, sign: number) => new Quaternion().setFromUnitVectors(
    forward, new Vector3(sign * Math.cos(angle), Math.sin(angle), 0));
  const x = .00028, residual = .000002;
  const source = orientation(tangent(radius - x) + residual, 1);
  const tool = orientation(tangent(radius - x) + .025, -1);
  const initial = tool.clone();
  carryBeadPitch(kit[0], [x, 0, 0], source, tool, 0);
  expect(tool.equals(initial)).toBe(true);
  carryBeadPitch(kit[0], [x, 0, 0], source, tool, 1);
  expect(Math.asin(forward.applyQuaternion(tool).y)).toBeCloseTo(tangent(radius + x) + residual, 8);
});

it('retains measured taper contact through a yawed shared grip without changing stick length', () => {
  const { pose, tool, grip, offset } = fixture(.00001);
  const source = pose.slice();
  expect(gap(tool)).toBeGreaterThan(.0001);
  carryRimPitch([hit], kit, 1, 1, pose, tool, offset);
  expect(gap(tool)).toBeGreaterThan(0);
  expect(gap(tool)).toBeLessThan(1e-6);
  expect(offset.distanceTo(grip.applyQuaternion(tool))).toBeLessThan(1e-10);
  expect(pose).toEqual(source);
});

it('eases a fast yawed approach and rebound through the head clearance limit', () => {
  // The measured shaft moves down through the support range on both
  // sides of the strike. Inspect only the added pitch, independent of tip motion.
  const correction = (dt: number) => {
    const { pose, tool, offset } = fixture(-Math.abs(dt) * (dt < 0 ? 10 : 4));
    const before = tool.clone();
    carryRimPitch([hit], kit, 1, hit.time + dt, pose, tool, offset);
    return before.angleTo(tool);
  };
  const impact = correction(0);
  expect(impact).toBeGreaterThan(.001);
  for (const side of [-1, 1]) {
    let last = impact, peakStep = 0;
    for (let i = 1; i <= 400; i++) {
      const next = correction(side * i / 20000);
      peakStep = Math.max(peakStep, Math.abs(next - last));
      last = next;
    }
    expect(peakStep).toBeLessThan(impact * .08);
    expect(last).toBeLessThan(1e-6);
  }
});

it('keeps rejected strokes, unrelated hits, missing hoops and inactive windows unchanged', () => {
  for (const mode of ['rejected', 'other', 'missing', 'expired', 'opposite']) {
    const { pose, tool, offset } = fixture(mode === 'rejected' ? .02 : 0);
    const before = tool.clone(), vector = offset.clone();
    const pieces = structuredClone(kit);
    if (mode === 'missing') delete pieces[0].geometry!.hoop;
    const event = mode === 'other' ? { ...hit, articulation: 'rimshot' } : hit;
    carryRimPitch([event], pieces, mode === 'opposite' ? 0 : 1, mode === 'expired' ? 1.08 : 1, pose, tool, offset);
    expect(tool.equals(before)).toBe(true);
    expect(offset.equals(vector)).toBe(true);
  }
});

it('carries a single elbow preference between alternating centers with quiet entry and exit', () => {
  const hits = Array.from({ length: 8 }, (_, i) => ({
    ...hit, articulation: 'center', limb: i % 2, time: 1 + .08 * i, velocity: 100,
  }));
  const rolls = snareRolls(hits);
  const at = (t: number) => snareRollAt(rolls, t);
  expect(at(1.30)?.weight).toBe(1);
  expect(at(hits.at(-1)!.time)?.weight).toBe(0);
  expect(at(1.65)?.hold).toBe(1);
  expect(at(1.90)).toBeUndefined();
  expect(at(1.06)?.weight).toBeCloseTo(.5);
  expect(at(1.50)?.weight).toBeCloseTo(.5);
  expect(at(1)?.weight).toBe(0);
  expect(at(1.30)?.weight).toBe(1);
  expect(snareRolls(hits.map(h => ({ ...h, velocity: 48 })))).toEqual([]);
  expect(snareRolls(hits.slice(0, 3))).toEqual([]);
  for (const change of [{ limb: 0 }, { time: 1.01 }, { time: 1.14 }, { pieceId: 'tomHigh' as const },
    { articulation: 'sideStick' }, { instrument: 'tomHigh' as const }]) {
    expect(snareRolls([hits[0], { ...hits[1], ...change }, hits[2], hits[3]])).toEqual([]);
  }
});
