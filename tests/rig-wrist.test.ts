import { Quaternion, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { easeWrist, freeTurn, settleFold } from '../src/rig-wrist';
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

it.each([0, 1])('unfolds a low return through the other hand’s stroke on side %i', limb => {
  const side = limb ? 1 : -1;
  const offset = new Vector3(-side * .25, -.03, .24);
  const heading = new Vector3(-side * .41, -.30, .86).normalize();
  const target = offset.clone().add(new Vector3(side * .25, -.21, .012));
  const hits = [{ limb: 1 - limb, time: 0 }, { limb, time: .1 }] as Hit[];
  const sample = (time: number, gap = .035, shaftGap = .29) => {
    const link = offset.clone(), tool = new Quaternion();
    const fold = easeWrist(target, link, tool, heading, [.18, .18], hits, limb, time, gap, shaftGap);
    const arm = target.clone().sub(link);
    const bend = heading.clone().applyQuaternion(tool).angleTo(arm) - Math.acos(arm.length() / .36);
    expect(arm.add(offset.clone().applyQuaternion(tool)).distanceTo(target)).toBeLessThan(1e-10);
    return { fold, bend };
  };
  const free = sample(0), strike = sample(.1);
  expect(strike.fold).toBe(0);
  expect(strike.bend).toBeGreaterThan(Math.PI / 3);
  expect(free.bend).toBeLessThan(Math.PI / 3);
  expect(sample(.06).fold).toBeLessThan(free.fold);
  expect(sample(0, .014).fold).toBe(0);
  expect(sample(0, .035, .15).fold).toBe(0);
  expect(sample(0)).toEqual(free);
});

it.each([0, 1])('releases a deeply folded return gradually through the grip radius on side %i', limb => {
  const side = limb ? 1 : -1;
  const offset = new Vector3(-side * .25, -.03, .24);
  const heading = new Vector3(-side * .69, -.10, .76).normalize();
  const sample = (depth: number) => {
    const tip = offset.clone().add(new Vector3(side * .25, -.21, depth));
    const link = offset.clone(), tool = new Quaternion();
    const fold = easeWrist(tip, link, tool, heading, [.18, .18], [], limb, 0, .29, .44);
    expect(link.distanceTo(offset.clone().applyQuaternion(tool))).toBeLessThan(1e-10);
    return fold;
  };
  let previous = sample(-.055);
  for (let i = 1; i <= 10; i++) {
    const current = sample(-.055 + .01 * i);
    expect(previous - current).toBeGreaterThanOrEqual(0);
    expect(previous - current).toBeLessThan(.04);
    previous = current;
  }
  expect(previous).toBeLessThan(.25);
  expect(sample(-.055)).toBeCloseTo(.42, 8);
});

it.each([-1, 1])('settles the folded arm about the tip with wrist bend intact on side %i', side => {
  const root = new Vector3(side * .1, 1.14, .2);
  const arm = new Vector3(side * .12, .08, -.09);
  const elbow = root.clone().add(arm), wrist = root.clone().add(new Vector3(side * .20, -.13, -.04));
  const tip = root.clone().add(new Vector3(0, -.17, .25)), tool = new Quaternion();
  const forearm = wrist.clone().sub(elbow), offset = tip.clone().sub(wrist);
  const y = elbow.y;
  settleFold(root, elbow, wrist, tip, tool, arm.length(), .24);
  expect(elbow.y).toBeLessThan(y);
  expect(elbow.distanceTo(root)).toBeCloseTo(arm.length(), 10);
  expect(wrist.clone().sub(elbow).distanceTo(forearm.applyQuaternion(tool))).toBeLessThan(1e-10);
  expect(wrist.add(offset.applyQuaternion(tool)).distanceTo(tip)).toBeLessThan(1e-10);
});
