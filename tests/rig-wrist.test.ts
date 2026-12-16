import { Quaternion, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { easeWrist } from '../src/rig-wrist';
import type { Hit } from '../src/types';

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
