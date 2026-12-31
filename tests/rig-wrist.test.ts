import { Quaternion, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { crossingAt, crossingSwings, crossingTurn, crossingYaw, easeWrist, freeCuff, freeTurn,
  inwardSwings, inwardTurn, lateralBand, nearestStrike, openTightFold, rapidSweep, settleFold } from '../src/rig-wrist';
import { NativeHumanoidRigAdapter } from '../src/rig-humanoid';
import { STICK_PROFILE } from '../src/stick-geometry';
import type { Hit } from '../src/types';

it.each([0, 1])('leads the elbow across a tucked return without doubling a timed swing on hand %i', limb => {
  const side = limb ? 1 : -1;
  const strike = (time: number, x: number, h = limb) => ({ time, limb: h, target: [x * side, 1, .5] } as Hit);
  const hits = [strike(1, .5), strike(1.08, -.1, 1 - limb), strike(1.13, -.41)];
  const spans = inwardSwings({ hits }, hits);
  expect(spans[1 - limb]).toEqual([]);
  const at = (t: number, lower = .24, front = .02, depth = 0, room = 1, gap = .2) => {
    const span = crossingAt(spans[limb], t);
    return span ? inwardTurn(span, t, .22, lower, front, depth, room, gap) : 0;
  };
  const t = 1.083;
  expect(at(t)).toBeCloseTo(1);
  for (const contact of [1, 1.02, 1.13]) expect(at(contact)).toBe(0);
  expect(at(t, .22)).toBe(0);
  expect(at(t, .24, 0)).toBe(0);
  expect(at(t, .24, .02, .18)).toBe(0);
  expect(at(t, .24, .02, .025, 0)).toBe(0);
  expect(at(t, .24, .02, .025, 1, .05)).toBe(0);
  const middle = .085;
  expect(at(t, .24, .02, middle)).toBeCloseTo(.5);
  // One millimetre through the steepest part must not abruptly release the elbow.
  const drop = at(t, .24, .02, middle - .0005) - at(t, .24, .02, middle + .0005);
  expect(drop).toBeGreaterThan(0);
  expect(drop).toBeLessThan(.009);
  expect(at(t)).toBeCloseTo(1);
  const tail = [hits[0], strike(1.135, -.41)];
  expect(inwardSwings({ hits: tail }, tail)[limb][0].amount).toBeCloseTo(.5);
  for (const tipSpeedFraction of [.60, .82, .91]) {
    const cue = { fromHitId: 0, toHitId: 2, tipSpeedFraction };
    expect(inwardSwings({ hits, pacedCrossings: [cue] }, hits)[limb]).toEqual([]);
  }
  for (const pair of [
    [hits[0], strike(1.09, -.41)], [hits[0], strike(1.16, -.41)],
    [hits[0], strike(1.13, -.2)], [strike(1, -.5), strike(1.13, .41)],
    [hits[0], strike(1.06, -.03), hits[2]],
  ]) expect(inwardSwings({ hits: pair }, pair)[limb]).toEqual([]);
});

it('uses only the surrounding strikes of the sweeping hand', () => {
  const strike = (time: number, x: number, limb = 1) => ({ time, target: [x, 1, .5], limb } as Hit);
  const pair = [strike(1, .42), strike(1.07, -.4, 0), strike(1.105, -.4)];
  expect(rapidSweep(pair, 1, 1.07)).toBe(true);
  expect(rapidSweep(pair, 0, 1.07)).toBe(false);
  for (const t of [.9, 1, 1.105, 1.14]) expect(rapidSweep(pair, 1, t)).toBe(false);
  expect(rapidSweep([strike(1, -.4, 0), strike(1.105, .42, 0)], 0, 1.065)).toBe(true);
  expect(rapidSweep([strike(1, .4), strike(1.08, .3)], 1, 1.065)).toBe(false);
  expect(rapidSweep([strike(1, .5), strike(1.15, -.5)], 1, 1.065)).toBe(false);
  expect(rapidSweep([strike(1, .5), strike(1.15, -.5)], 1, 1.065, .20)).toBe(true);
  expect(rapidSweep([strike(1, .7), strike(1.21, -.7)], 1, 1.065, .20)).toBe(false);
  expect(rapidSweep([strike(1, .5), strike(1.04, -.5)], 1, 1.02)).toBe(false);
  expect(rapidSweep([strike(1, .44), strike(1.05, -.3), strike(1.12, -.45)], 1, 1.06)).toBe(false);
});

it.each([0, 1])('opens an unreachable fold around the moving tip on hand %i', limb => {
  const side = limb ? 1 : -1;
  const strike = (time: number, x: number) => ({ time, limb, target: [x, 1, .5] } as Hit);
  const original = new Vector3(side * -.33, -.08, .19);
  const near = original.clone().add(new Vector3(0, .007, -.005));
  const lengths = [.185, .148];
  const at = (time: number, target = near, room = .15, arrival = 1.123, arm = lengths) => {
    const hits = [strike(1, side * .5), strike(arrival, side * -.5)];
    const offset = original.clone(), tool = new Quaternion();
    openTightFold(target, offset, tool, arm, hits, limb, time, room);
    expect(original.clone().applyQuaternion(tool).distanceTo(offset)).toBeLessThan(1e-12);
    expect(Math.abs(offset.length() - original.length())).toBeLessThan(1e-12);
    expect(tool.angleTo(new Quaternion())).toBeLessThanOrEqual(.35 + 1e-12);
    return offset;
  };
  const open = at(1.06);
  expect(near.distanceTo(original)).toBeLessThan(.037);
  expect(near.distanceTo(open)).toBeGreaterThan(.037);
  expect(near.distanceTo(open)).toBeLessThan(.333);
  for (const t of [1.123, 1.003, 1.119, 1]) expect(at(t)).toEqual(original);
  expect(at(1.06, near, .055)).toEqual(original);
  expect(at(1.06, near, .15, 1.15)).toEqual(original);
  expect(at(1.06, near.clone().add(new Vector3(.14, 0, 0)))).toEqual(original);
  // A hand near the shoulder may still have ample room when the
  // segments are nearly equal. Only steer forward inside the fold.
  expect(at(1.06, near, .15, 1.123, [.17, .167])).toEqual(original);
  const edge = original.clone().add(new Vector3(side * .050, 0, 0));
  const down = at(1.06, edge);
  expect(down.y).toBeGreaterThan(original.y);
  expect(edge.distanceTo(down)).toBeGreaterThan(.050);
  // Move out of the fold in 0.1 mm steps, then seek straight back in.
  const peakStep = (count: number) => {
    let previous = open, peak = 0;
    for (let i = 1; i <= count; ++i) {
      const next = at(1.06, near.clone().addScaledVector(new Vector3(side, 0, 0), .08 * i / count));
      peak = Math.max(peak, next.distanceTo(previous));
      previous = next;
    }
    expect(previous).toEqual(original);
    return peak;
  };
  const peak = peakStep(800);
  expect(peak).toBeLessThan(.00025);
  expect(peakStep(1600)).toBeLessThan(.51 * peak);
  expect(at(1.06)).toEqual(open);
});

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

it.each([0, 1])('keeps a raised lateral wrist turning during an airborne pass on side %i', limb => {
  const side = limb ? 1 : -1;
  const sample = (height = .09, gap = .18, shaftGap = .12, own = .12, other = .12) => {
    const offset = new Vector3(-side * .18, .015, .30);
    const target = offset.clone().add(new Vector3(side * .26, height, .06));
    const heading = offset.clone().normalize();
    const hits = [{ limb: 1 - limb, time: -other }, { limb, time: own }] as Hit[];
    const tool = new Quaternion(), link = offset.clone();
    const minimum = (axis: Vector3, q: Quaternion) =>
      axis.angleTo(heading.clone().applyQuaternion(q)) - Math.acos(axis.length() / .36);
    const before = minimum(target.clone().sub(offset), tool);
    const fold = easeWrist(target, link, tool, heading, [.18, .18], hits, limb, 0, gap, shaftGap);
    const wrist = target.clone().sub(link);
    expect(wrist.clone().add(offset.applyQuaternion(tool)).distanceTo(target)).toBeLessThan(1e-10);
    expect(fold).toBe(0);
    return { turn: tool.angleTo(new Quaternion()), improvement: before - minimum(wrist, tool) };
  };
  const mid = sample();
  expect(mid.improvement).toBeGreaterThan(.05);
  expect(mid.turn).toBeLessThanOrEqual(.20);
  expect(sample(.09, .18, .09).turn).toBeCloseTo(mid.turn / 2);
  expect(sample(0).turn).toBe(0);
  expect(sample(.09, .04).turn).toBe(0);
  expect(sample(.09, .18, .065).turn).toBe(0);
  expect(sample(.09, .18, .12, .015).turn).toBe(0);
  expect(sample(.09, .18, .12, .1, .025).turn).toBe(0);
  expect(sample()).toEqual(mid);
});

it.each([0, 1])('shares a nearly extended reach with the wrist without moving the strike on side %i', limb => {
  const side = limb ? 1 : -1;
  const sample = (low: boolean, other: number, own = .10, shaft = .10, gap = .36) => {
    const wrist = (low ? new Vector3(side * .55, -.74, .32) : new Vector3(side * .825, .075, .47))
      .multiplyScalar(.36);
    const lever = new Vector3(-side * .20, .13, .25);
    const target = wrist.clone().add(lever);
    const hits = [{ limb: 1 - limb, time: -other }, { limb, time: own }] as Hit[];
    const tool = new Quaternion(), link = lever.clone();
    const fold = easeWrist(target, link, tool, lever.clone().normalize(), [.18, .18], hits, limb, 0, gap, shaft);
    const arm = target.clone().sub(link);
    expect(fold).toBe(0);
    expect(arm.length()).toBeLessThanOrEqual(wrist.length() + 1e-10);
    expect(arm.add(lever.applyQuaternion(tool)).distanceTo(target)).toBeLessThan(1e-10);
    return tool.angleTo(new Quaternion());
  };
  expect(sample(true, 0)).toBeCloseTo(.06, 7);
  expect(sample(true, 0, .10, .08)).toBeCloseTo(.03, 7);
  expect(sample(true, 0, .10, .065)).toBe(0);
  expect(sample(true, 0, .10, .10, .24)).toBe(0);
  expect(sample(false, .10)).toBeCloseTo(.05, 7);
  expect(sample(false, .025)).toBe(0);
  for (const low of [true, false]) {
    expect(sample(low, .10, 0)).toBe(0);
    expect(sample(low, .10, .015)).toBe(0);
  }
});

it('reserves more turn for a low extended wrist trailing the shoulder', () => {
  const turn = (depth: number, extension: number) => {
    const y = -.33, x = Math.sqrt(extension ** 2 - depth ** 2 - y ** 2);
    const wrist = new Vector3(x, y, depth).multiplyScalar(.36);
    // Equal lengths give the same minimum wrist bend in each case.
    const axis = new Vector3(0, 1, 0).cross(wrist).normalize();
    const heading = wrist.clone().normalize().applyAxisAngle(axis, -1.10 - Math.acos(extension));
    const offset = heading.clone().multiplyScalar(.22);
    const tip = wrist.clone().add(offset);
    return easeWrist(tip, offset, new Quaternion(), heading, [.18, .18], [], 1, 0, .15, .30);
  };
  expect(turn(-.33, .98)).toBeGreaterThan(turn(-.14, .98));
  expect(turn(-.33, .84)).toBeCloseTo(turn(-.14, .84), 8);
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

it.each([0, 1])('carries a folded wrist through the forward return only with room on side %i', limb => {
  const side = limb ? 1 : -1;
  const amount = (depth: number, shaftGap = .46) => {
    const offset = new Vector3(-side * .25, -.03, .24);
    const target = offset.clone().add(new Vector3(side * .21, -.16, depth * .36));
    const heading = new Vector3(-side * .85, -.10, .52).normalize();
    return easeWrist(target, offset, new Quaternion(), heading, [.18, .18], [], limb, 0, .29, shaftGap);
  };
  expect(amount(.42)).toBeGreaterThan(amount(.52));
  expect(amount(.52)).toBeGreaterThan(0);
  expect(amount(.60)).toBe(0);
  expect(amount(.42, .34)).toBe(0);
  expect(amount(.42, .39)).toBeLessThan(amount(.42));
});

it.each([0, 1])('opens a hanging cuff between hits with elbow, stick tip and wrist bend fixed on side %i', limb => {
  const body = new NativeHumanoidRigAdapter().getProfile();
  body.torsoPivot = [0, .75, 0];
  body.lengths[limb] = [.19, .20];
  body.handFrames![limb].palmReference = 'shaftHeading';
  body.bodyGeometry = {
    version: 1, source: 'mesh-estimate', sampleCount: 100,
    torso: { center: [0, .98, 0], halfExtents: [.14, .15, .12] },
    armRadii: [[.05, .066], [.05, .066]], handRadii: [.03, .03],
  };
  const i = limb * 12, q = 57 + limb * 4, side = limb ? 1 : -1;
  const pose = new Float32Array(77);
  pose.set(body.pelvis, 48);
  const elbow = new Vector3(side * .23, 1.04, .035);
  const wrist = new Vector3(side * .20, .85, .09);
  const tip = new Vector3(side * .04, .82, .37);
  elbow.toArray(pose, i + 3);
  wrist.toArray(pose, i + 6);
  tip.toArray(pose, i + 9);
  new Quaternion().toArray(pose, q);
  const hits = [{ time: 1, limb }, { time: 1.1, limb: 1 - limb }] as Hit[];
  const sample = (time: number, gap = .15, shafts = .2) => {
    const p = pose.slice();
    freeCuff(p, body, limb, new Quaternion(), hits, time, gap, shafts);
    return p;
  };
  const open = sample(1.1);
  const rotation = new Quaternion().fromArray(open, q);
  const hand = new Vector3().fromArray(open, i + 6);
  expect(side * (hand.x - wrist.x)).toBeGreaterThan(.005);
  expect(rotation.angleTo(new Quaternion())).toBeLessThanOrEqual(.09001);
  expect(open.slice(i, i + 6)).toEqual(pose.slice(i, i + 6));
  expect(open.slice(i + 9, i + 12)).toEqual(pose.slice(i + 9, i + 12));
  expect(wrist.clone().sub(elbow).applyQuaternion(rotation).add(elbow).distanceTo(hand)).toBeLessThan(1e-6);
  expect(tip.clone().sub(wrist).applyQuaternion(rotation).add(hand).distanceTo(tip)).toBeLessThan(1e-6);
  expect(sample(1.01)).toEqual(pose);
  expect(sample(1.1, .01)).toEqual(pose);
  expect(sample(1.1, .15, .08)).toEqual(pose);
  expect(sample(1.1)).toEqual(open);
  body.bodyGeometry.armRadii[limb] = [.05, .05];
  expect(sample(1.1)).toEqual(pose);
});

it('holds the timed turn as two separated tips pass each other', () => {
  const span = { start: 1, end: 1.1, amount: .8 };
  const diameter = 2 * STICK_PROFILE.terminal.at(-1)![1];
  const turn = (time: number, gap: number, shaft = 1) => crossingTurn(span, time, 0, 1, shaft, gap);
  // A moving tip can pass the other by over three shaft widths.
  // Releasing and restoring the yaw here creates a second speed peak.
  for (let i = -24; i <= 24; ++i) {
    const dt = i / 3840, t = 1.06 + dt;
    const gap = Math.hypot(3.1 * diameter, 12 * dt);
    expect(turn(t, gap)).toBe(turn(t, .2));
  }
  const open = turn(1.06, .2);
  expect(open).toBeGreaterThan(0);
  expect(turn(1.06, diameter)).toBe(0);
  expect(turn(1.06, 2 * diameter)).toBeCloseTo(.5 * open, 12);
  expect(turn(1.06, 3 * diameter)).toBe(open);
  expect(turn(1.06, .2, 0)).toBe(0);
});

it.each([0, 1])('spreads a fast outside crossing for hand %i without changing either strike', limb => {
  const sign = limb ? 1 : -1;
  const hits = [
    { time: 1, limb, pieceId: 'tomLow', target: [.48 * sign, .8, .52] },
    { time: 1.04, limb: 1 - limb, pieceId: 'snare', target: [0, .85, .63] },
    { time: 1.1, limb, pieceId: 'openHat', target: [-.4 * sign, .95, .51] },
  ] as Hit[];
  const cue = { fromHitId: 0, toHitId: 2, tipSpeedFraction: .82 };
  const plan = { hits, pacedCrossings: [cue] };
  const lanes = crossingSwings(plan);
  const turn = (time: number, shaft = 1, gap = .20) => {
    const span = crossingAt(lanes[limb], time);
    return span ? crossingTurn(span, time, 0, 1, shaft, gap) : 0;
  };
  expect(lanes[1 - limb]).toEqual([]);
  const moving = turn(1.07);
  expect(moving).toBeGreaterThan(0);
  expect(moving).toBeLessThan(.5);
  expect(turn(1.06)).toBeLessThan(turn(1.08));
  expect(turn(1.08, 0)).toBe(0);
  expect(turn(1.08, 1, .01)).toBe(0);
  for (const t of [1.1, 1.4, 1, .97]) {
    expect(crossingAt(lanes[limb], t)).toBeUndefined();
  }
  expect(turn(1.07)).toBe(moving);
  const inactive = (tipSpeedFraction: number) =>
    crossingSwings({ hits, pacedCrossings: [{ ...cue, tipSpeedFraction }] })[limb];
  expect(inactive(.90)).toEqual([]); // no spare speed
  expect(inactive(.65)).toEqual([]); // already has time
  // Identical geometry can be refused by the planner. Keep the
  // ordinary grip when a turn is missing or references a different hand.
  expect(crossingSwings({ hits })[limb]).toEqual([]);
  for (const toHitId of [0, 1, 3]) {
    expect(crossingSwings({ hits, pacedCrossings: [{ ...cue, toHitId }] })[limb]).toEqual([]);
  }
  const span = lanes[limb][0];
  const yaw = (request: number) => crossingYaw(request, .4, span, 1.05);
  expect(yaw(-.1)).toBe(0);
  expect(yaw(.36)).toBe(.36);
  expect(yaw(.4)).toBeLessThan(.4);
  expect(yaw(.44)).toBe(.4);
  expect(crossingYaw(.4, .4, undefined, 1.05)).toBe(.4);
  for (const t of [1, 1.1]) expect(crossingYaw(.4, .4, span, t)).toBe(.4);
  // Either tangent at the former hard stop gives the same speed.
  const h = 1e-6;
  for (const x of [.38, .4, .42]) {
    expect((yaw(x + h) - yaw(x)) / h).toBeCloseTo((yaw(x) - yaw(x - h)) / h, 4);
  }
  const release = (t: number, round: boolean) =>
    freeTurn(hits, limb, t, .02, .11, round ? crossingAt(lanes[limb], t) : undefined);
  expect(release(1.05, true)).toBeLessThan(release(1.05, false));
  expect(release(1.046, true)).toBeCloseTo(release(1.054, true), 10);
  for (const t of [1, 1.019, 1.036, 1.067, 1.089, 1.1]) expect(release(t, true)).toBe(release(t, false));
});

it('rounds the reach switch on a lateral return only near the moving hand’s strike', () => {
  const hits = [{ limb: 1, time: 1 }, { limb: 0, time: 1.016 }] as Hit[];
  const band = (t: number, a = .06, b = .06) => lateralBand(a, b, nearestStrike(hits, 1, t, .08));
  for (const t of [.94, .996, 1, 1.004, 1.041]) expect(band(t)).toBe(.06);
  expect(band(1.016)).toBeCloseTo(.063, 12);
  expect(band(.984)).toBe(band(1.016));
  expect(band(1.016, .08)).toBe(.08);
  expect(band(1.016, .06, 0)).toBe(.06);
  const h = 1e-7, at = (x: number) => band(1.016, .06 + x);
  expect((at(h) - at(0)) / h).toBeCloseTo((at(0) - at(-h)) / h, 4);
});
