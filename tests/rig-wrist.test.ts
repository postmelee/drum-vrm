import { Quaternion, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { easeWrist, freeTurn } from '../src/rig-wrist';
import type { Hit } from '../src/types';

it('keeps the sleeve pivot out of the attack and rebound for the active hand', () => {
  const hits = [{ time: 0, limb: 0 }, { time: .4, limb: 1 }, { time: .8, limb: 0 }] as Hit[];
  const free = (t: number) => freeTurn(hits, 0, t, .10, .32);
  expect(free(.4)).toBe(1);
  expect(free(.21)).toBeCloseTo(.5);
  expect(free(.59)).toBeCloseTo(.5);
  expect(free(.09)).toBe(0);
  expect(free(.71)).toBe(0);
  expect(free(.8)).toBe(0);
});

it.each([0, 1])('reserves elbow bend only between strokes of hand %i', limb => {
  const side = limb ? 1 : -1;
  const hits = [{ limb, time: .85 }, { limb: 1 - limb, time: 1 }, { limb, time: 1.15 }] as Hit[];
  const target = new Vector3(.10 * side, -.13, .28);
  const offset = new Vector3(-.20 * side, -.10, .25);
  const sample = (time: number, gap = .4, shaftGap = .30, heading = offset.clone().normalize()) => {
    const tool = new Quaternion(), link = offset.clone();
    easeWrist(target, link, tool, heading, [.18, .18], hits, limb, time, gap, shaftGap);
    expect(offset.clone().applyQuaternion(tool).distanceTo(link)).toBeLessThan(1e-10);
    return link;
  };
  const middle = sample(1);
  expect(middle.distanceTo(target)).toBeLessThan(offset.distanceTo(target));
  expect(sample(1.15)).toEqual(offset);
  expect(sample(.85)).toEqual(offset);
  expect(sample(.89).distanceTo(offset)).toBeLessThan(middle.distanceTo(offset));
  expect(sample(1, .10)).toEqual(offset);
  expect(sample(1, .4, .08)).toEqual(offset);
  expect(sample(1, .4, .3, target.clone().sub(offset))).toEqual(offset);
  expect(sample(1)).toEqual(middle);
});

it('keeps the grip turning through full extension while backing off as shafts approach', () => {
  const offset = new Vector3(-.22, 0, .24);
  const turn = (extension: number, shaftGap = .30) => {
    const target = offset.clone().add(new Vector3(.36 * extension, 0, 0));
    const link = offset.clone(), tool = new Quaternion();
    easeWrist(target, link, tool, offset.clone().normalize(), [.18, .18], [], 1, 0, .4, shaftGap);
    expect(link.distanceTo(target)).toBeLessThanOrEqual(offset.distanceTo(target));
    return link.angleTo(offset);
  };
  expect(turn(1)).toBeCloseTo(.115 / 2);
  expect(turn(.99)).toBeGreaterThan(turn(1));
  expect(turn(1.01)).toBeLessThan(turn(1));
  expect(turn(1.06)).toBeCloseTo(0);
  expect(turn(1, .225)).toBeCloseTo(turn(1) / 2);
  expect(turn(1, .15)).toBeCloseTo(0);
});

it.each([0, 1])('uses space between diverging shafts for an extended wrist on hand %i', limb => {
  const side = limb ? 1 : -1;
  const sample = ({ gap = .1125, shaft = .30, extension = .90, minimum = 1.13, other = .085, own = .12 } = {}) => {
    // With equal links the forearm cone half-angle is acos(extension).
    const angle = Math.acos(extension) + minimum;
    const heading = new Vector3(side * Math.cos(angle), 0, Math.sin(angle));
    const offset = heading.clone().multiplyScalar(.30);
    const target = offset.clone().add(new Vector3(side * .36 * extension, 0, 0));
    const hits = [{ time: -other, limb: 1 - limb }, { time: own, limb }] as Hit[];
    const link = offset.clone(), tool = new Quaternion();
    easeWrist(target, link, tool, heading, [.18, .18], hits, limb, 0, gap, shaft);
    const arm = target.clone().sub(link);
    expect(arm.clone().add(offset.applyQuaternion(tool)).distanceTo(target)).toBeLessThan(1e-10);
    return { turn: tool.angleTo(new Quaternion()), bend: heading.applyQuaternion(tool).angleTo(arm) - Math.acos(arm.length() / .36) };
  };
  const mid = sample().turn;
  expect(mid).toBeGreaterThan(0);
  expect(sample({ gap: .145 }).turn).toBeCloseTo(2 * mid, 8);
  expect(sample({ gap: .14, shaft: .27 }).bend).toBeLessThan(Math.PI / 3);
  expect(sample({ extension: .85 }).turn).toBeCloseTo(mid / 2, 8);
  expect(sample({ other: .0575 }).turn).toBeCloseTo(mid / 2, 8);
  expect(sample({ minimum: .98 }).turn).toBeGreaterThan(0);
  expect(sample({ minimum: .98 }).turn).toBeLessThan(mid);
  for (const edge of [{ gap: .08 }, { shaft: .225 }, { extension: .80 }, { minimum: .90 }, { other: .03 }, { own: .01 }]) {
    expect(sample(edge).turn).toBe(0);
  }
});
