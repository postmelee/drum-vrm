import { Quaternion, Ray, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { NativeHumanoidRigAdapter, solveBentChain } from '../src/rig-humanoid';
import { applyFlights, flightClearance, planFlights } from '../src/rig-flight';
import { turnAroundBead } from '../src/rig-flight-tip';
import { armFreedom, bellTransfer } from '../src/rig-phrase';
import { guidePassage, stickPassages } from '../src/rig-passage';
import { easeSleeves } from '../src/rig-sleeve';
import { STICK_PROFILE } from '../src/stick-geometry';
import type { Hit, Instrument, KitGeometry, PerformancePlan, RigProfile, Vec3 } from '../src/types';

function hit(time: number, limb: number, instrument: Instrument, target: Vec3): Hit {
  const tick = Math.round(480 * time);
  return { time, limb, instrument, target, id: tick + limb, tick, track: 0, channel: 9, note: 42, velocity: 92 };
}

function fixture() {
  const model = new NativeHumanoidRigAdapter(), body = model.getProfile();
  model.dispose();
  const pose = new Float32Array(77);
  body.torsoPivot = [0, .90, .20];
  body.bodyGeometry = {
    version: 1, source: 'mesh-estimate', sampleCount: 128,
    torso: { center: [0, .95, .20], halfExtents: [.135, .15, .102] },
    armRadii: [[.055, .068], [.055, .068]], handRadii: [.04, .04],
  };
  pose.set(body.pelvis, 48);
  new Quaternion().toArray(pose, 73);
  for (const limb of [0, 1]) {
    const i = limb * 12, side = limb ? 1 : -1;
    body.lengths[limb] = [.19, .20];
    body.roots[limb] = [side * .102, 1.10, .20];
    body.gripOffsets[limb] = [side * .018, -.02, .045];
    body.tipOffsets[limb] = [0, 0, .31];
    body.contactRotations[limb] = [0, 0, 0, 1];
    const root = new Vector3(...body.roots[limb]);
    const wrist = new Vector3(side * .15, .94, .345);
    const elbow = solveBentChain(root, wrist, body.lengths[limb], new Vector3(side, -.45, -.1));
    body.handFrames![limb].palmReference = 'shaftHeading';
    body.handFrames![limb].forearm = wrist.clone().sub(elbow).normalize().toArray();
    root.toArray(pose, i);
    elbow.toArray(pose, i + 3);
    wrist.toArray(pose, i + 6);
    wrist.add(new Vector3(...body.gripOffsets[limb])).add(new Vector3(...body.tipOffsets[limb])).toArray(pose, i + 9);
    new Quaternion().toArray(pose, 57 + limb * 4);
  }
  return { body, pose };
}

function checkChain(pose: Float32Array, body: RigProfile) {
  expect(pose.every(Number.isFinite)).toBe(true);
  for (const limb of [0, 1]) {
    const point = (i: number) => new Vector3().fromArray(pose, 12 * limb + i);
    const grip = new Quaternion().fromArray(pose, 57 + limb * 4);
    expect(point(0).distanceTo(point(3))).toBeCloseTo(body.lengths[limb][0], 6);
    expect(point(3).distanceTo(point(6))).toBeCloseTo(body.lengths[limb][1], 6);
    const socket = new Vector3(...body.gripOffsets[limb]).add(new Vector3(...body.tipOffsets[limb]));
    expect(grip.length()).toBeCloseTo(1, 6);
    expect(socket.applyQuaternion(grip).add(point(6)).distanceTo(point(9))).toBeLessThan(5e-7);
  }
}

const low = hit(1, 0, 'snare', [-.065, .84, .64]);
const hat = hit(1.17, 1, 'hihat', [-.40, .96, .47]);
const high = hit(1.34, 0, 'tomMid', [-.09, 1.08, .93]);
const next = hit(1.42, 1, 'snare', low.target);
const fill = [low, hat, high, next];
const crash = hit(.67, 0, 'crash', [-.39, 1.14, .67]);
const previous = hit(.58, 1, 'tomLow', [.42, .81, .50]);
const pair = [previous, crash, low, { ...hat, time: low.time }];

function passage(hits: Hit[]) {
  const { body, pose } = fixture();
  const arcs = stickPassages(hits);
  const at = (time: number, freedom = 1) => {
    const result = pose.slice();
    guidePassage(result, body, arcs, time, freedom);
    checkChain(result, body);
    return result;
  };
  return { pose, at };
}

it('holds the low rebound until the crossing opens, with exact endpoints on each hand', () => {
  const { pose, at } = passage(fill);
  const saved = at(1.24);
  expect(saved.slice(3, 12)).not.toEqual(pose.slice(3, 12));
  expect(saved.slice(15, 24)).not.toEqual(pose.slice(15, 24));
  for (const h of fill) {
    const i = h.limb! * 12, q = 57 + h.limb! * 4;
    expect(at(h.time).slice(i, i + 12)).toEqual(pose.slice(i, i + 12));
    expect(at(h.time).slice(q, q + 4)).toEqual(pose.slice(q, q + 4));
  }
  expect(at(.9)).toEqual(pose);
  expect(at(1.24, 0)).toEqual(pose);
  expect(at(1.24)).toEqual(saved);
});

it('waits below a measured overhang on the hat side without retiming either hit', () => {
  const { pose, body } = fixture();
  const arcs = stickPassages(fill);
  const at = (time: number, left: number, right: number) => {
    const p = pose.slice();
    guidePassage(p, body, arcs, time, 1, [left, right]);
    checkChain(p, body);
    return p;
  };
  const short = at(hat.time, 0, .02);
  expect(at(hat.time, .23, 0)).toEqual(short);
  const long = at(hat.time, 0, .23);
  expect(long[10]).toBeLessThan(short[10] - .02);
  expect(long[8]).toBeLessThan(short[8] - .004);
  expect(long[8]).toBeLessThan(at(hat.time, 0, .15)[8]);
  expect(long[10]).toBeLessThan(at(hat.time, 0, .15)[10]);
  expect(long.slice(12, 24)).toEqual(pose.slice(12, 24));
  expect(at(low.time, 0, .23)).toEqual(pose);
  expect(at(high.time, 0, .23).slice(0, 12)).toEqual(pose.slice(0, 12));
  expect(at(next.time, 0, .23)).toEqual(pose);
});

it('handles either order within a chord and releases before the paired contacts', () => {
  const { pose, at } = passage(pair);
  const reversed = passage([previous, crash, pair[3], low]).at;
  expect(at(.86)).not.toEqual(pose);
  for (const t of [.58, .68, .86, .99, 1, 1.01]) expect(reversed(t)).toEqual(at(t));
  expect(at(.58)).toEqual(pose);
  expect(at(.67).slice(0, 12)).toEqual(pose.slice(0, 12));
  expect(at(1)).toEqual(pose);
});

it('mirrors and translates a crossing with the kit and shoulders', () => {
  const { pose, body } = fixture();
  const offset = .18;
  const reflect = ([x, y, z]: Vec3): Vec3 => [offset - x, y, z];
  for (const l of [0, 1]) {
    body.roots[l][0] += offset;
    for (const j of [0, 3, 6, 9]) pose[l * 12 + j] += offset;
  }
  const hits = fill.map(h => ({ ...h, limb: 1 - h.limb!, target: reflect(h.target) }));
  guidePassage(pose, body, stickPassages(hits), 1.24, 1);
  checkChain(pose, body);
  const original = passage(fill).at(1.24);
  for (const l of [0, 1]) for (const j of [0, 3, 6, 9]) {
    const point = new Vector3().fromArray(original, l * 12 + j);
    const mirrored = new Vector3(...reflect(point.toArray()));
    expect(mirrored.distanceTo(new Vector3().fromArray(pose, (1 - l) * 12 + j))).toBeLessThan(5e-7);
  }
});

it('leaves open strokes, interrupted windows and regrips alone', () => {
  for (const hits of [
    [low, { ...hat, target: [.25, .96, .45] as Vec3 }, high, next],
    [low, hat, { ...next, time: 1.23 }, high],
    [{ ...low, articulation: 'sideStick' }, hat, high, next],
    [low, hat, { ...high, time: 1.20 }, next],
    [low, hat, { ...high, target: low.target }, next],
  ]) {
    const { at, pose } = passage(hits);
    expect(at(1.19)).toEqual(pose);
  }
});

it('turns a crowded sleeve around the tip without extending the arm or lifting either shoulder', () => {
  const { pose, body } = fixture();
  const hits = [low, { ...hat, time: 1 }, high, next];
  const at = (time: number) => {
    const p = pose.slice();
    easeSleeves(p, body, new Quaternion(), hits, [[1, 1.34], [1, 1.42]], time, 1);
    checkChain(p, body);
    for (const i of [0, 12]) {
      expect(p.slice(i, i + 3)).toEqual(pose.slice(i, i + 3));
      expect(p.slice(i + 9, i + 12)).toEqual(pose.slice(i + 9, i + 12));
    }
    expect(p.slice(24, 57)).toEqual(pose.slice(24, 57));
    expect(p.slice(65)).toEqual(pose.slice(65));
    return p;
  };
  const free = at(1.14);
  expect(free[6]).toBeLessThan(pose[6]);
  expect(free[18]).toBeGreaterThan(pose[18]);
  expect(free[3]).toBeLessThan(pose[3]);
  expect(at(1.34).slice(6, 12)).toEqual(pose.slice(6, 12));
  expect(at(1.42).slice(61, 65)).toEqual(pose.slice(61, 65));
  expect(at(1.14)).toEqual(free);
});

it('retains the separating plane when turning a wrist would swing the butt into the other shaft', () => {
  const { body, pose } = fixture();
  // The left tip can stay put while its rear end swings towards the other
  // stick. Put the shafts just outside contact with the second to its left.
  const tip = new Vector3().fromArray(pose, 9);
  tip.clone().add(new Vector3(-.0124, 0, 0)).toArray(pose, 21);
  const before = pose.slice();
  easeSleeves(pose, body, new Quaternion(), [low, high], [[1, 1.34], [Infinity, -Infinity]], 1.14, 1);
  const length = body.tipOffsets[0][2] + STICK_PROFILE.buttLength;
  const butt = tip.clone().add(new Vector3(0, 0, -length).applyQuaternion(new Quaternion().fromArray(pose, 57)));
  expect(butt.x - pose[21]).toBeGreaterThanOrEqual(.012 - 1e-7);
  expect(pose.slice(9, 12)).toEqual(before.slice(9, 12));
});

it('keeps a fast wrist turn continuous when the closest point leaves the tip', () => {
  const { body, pose } = fixture();
  const start = hit(1, 0, 'tomLow', [-.45, .8, .55]);
  const end = hit(1.1, 0, 'openHat', [.41, .95, .41]);
  const tip = new Vector3().fromArray(pose, 9);
  const spans: [number, number][] = [[1, 1.2], [Infinity, -Infinity]];
  const at = (dx: number, dz: number, arrival = end.time) => {
    const p = pose.slice();
    // Sweep the perpendicular shaft past the tip. The rear section
    // may stay clear even when the initial plane no longer proves it.
    const opposite = tip.clone().add(new Vector3(-dx, .18, dz));
    opposite.toArray(p, 21);
    new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2).toArray(p, 61);
    easeSleeves(p, body, new Quaternion(), [start, { ...end, time: arrival }], spans, 1.05, 1);
    const butt = opposite.clone().add(new Vector3(0, -body.tipOffsets[1][2] - STICK_PROFILE.buttLength, 0));
    const grip = new Quaternion().fromArray(p, 57);
    for (let i = 0; i <= 20; i++) {
      const axis = new Vector3(0, 0, -1).applyQuaternion(new Quaternion().slerp(grip, i / 20));
      const radius = STICK_PROFILE.terminal.at(-1)![1];
      if (dx >= 2 * radius) {
        const d = new Ray(tip, axis).distanceSqToSegment(opposite, butt);
        expect(Math.sqrt(d)).toBeGreaterThanOrEqual(2 * radius - 1e-7);
      } else {
        // Check the real taper against a fixed plane independent of the solver.
        // The other shaft is parallel to Y, so both ends have the same projection.
        const normal = new Vector3(Math.sqrt(3) / 2, 0, -.5);
        const gap = tip.clone().sub(opposite).dot(normal) - radius;
        for (const [back, r] of STICK_PROFILE.terminal) {
          expect(gap + back * normal.dot(axis)).toBeGreaterThan(r);
        }
        expect(gap + (body.tipOffsets[0][2] + STICK_PROFILE.buttLength) * normal.dot(axis)).toBeGreaterThan(radius);
      }
    }
    expect(p.slice(9, 12)).toEqual(pose.slice(9, 12));
    return new Vector3().fromArray(p, 6);
  };
  const neutral = new Vector3().fromArray(pose, 6);
  const before = at(.021, -.001), after = at(.021, .001);
  expect(before.distanceTo(neutral)).toBeGreaterThan(.012);
  expect(before.distanceTo(after)).toBeLessThan(1e-6);
  // A narrow gap at the tip must leave the whole safe swing available.
  for (const dx of [.0125, .0102]) {
    for (const dz of [-.001, 0, .001]) expect(at(dx, dz).distanceTo(before)).toBeLessThan(1e-6);
  }
  // A wide setup can require the same precaution over a longer interval.
  expect(at(.0125, -.001, 1.142).distanceTo(before)).toBeLessThan(1e-6);
  // A plane tangent to the taper still clears even when both full
  // capsules overlap and the projected loss passes through zero.
  expect(at(.0076, 0).distanceTo(before)).toBeLessThan(1e-6);
  expect(at(.0076, .00028).distanceTo(at(.0076, .00033))).toBeLessThan(.0005);
  // At the full-width shaft the same swing would strike the other stick.
  expect(at(.0125, -.16).distanceTo(neutral)).toBeLessThan(.002);
});

it('fades the sleeve normal through the torso centre without moving the tip', () => {
  const { body, pose } = fixture();
  const wrist = new Vector3().fromArray(pose, 6);
  let last: Vector3 | undefined;
  for (let mm = -45; mm <= 45; mm++) {
    body.bodyGeometry!.torso.center = [wrist.x + mm / 1000, .95, wrist.z];
    const p = pose.slice();
    easeSleeves(p, body, new Quaternion(), [low, high], [[1, 1.34], [Infinity, -Infinity]], 1.14, 1);
    checkChain(p, body);
    expect(p.slice(9, 12)).toEqual(pose.slice(9, 12));
    const here = new Vector3().fromArray(p, 6);
    if (last) expect(here.distanceTo(last)).toBeLessThan(.0035);
    if (!mm) expect(here.distanceTo(wrist)).toBeLessThan(1e-6);
    // On the wrist side the closest point is the end of the forearm.
    // Recover most of its pressure before the next impact fades it out.
    if (mm === 30) expect(here.distanceTo(wrist)).toBeGreaterThan(.055);
    if (mm === 45) expect(here.distanceTo(wrist)).toBeGreaterThan(.03);
    last = here;
  }
});

it('lifts the crossing stick clear of a folded sleeve, counting its entire rear section', () => {
  const { body, pose } = fixture();
  const point = (i: number) => new Vector3().fromArray(pose, i);
  const sleeve = point(3).lerp(point(6), .80);
  const stick = new Vector3(-.9, -.2, .2).normalize();
  const grip = new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), stick);
  const wrist = sleeve.sub(new Vector3(...body.gripOffsets[1]).applyQuaternion(grip)).addScaledVector(stick, -.17);
  const elbow = solveBentChain(point(12), wrist, body.lengths[1], new Vector3(1, -.45, -.1));
  elbow.toArray(pose, 15);
  wrist.toArray(pose, 18);
  const offset = new Vector3(...body.gripOffsets[1]).add(new Vector3(...body.tipOffsets[1]));
  wrist.clone().add(offset.applyQuaternion(grip)).toArray(pose, 21);
  grip.toArray(pose, 61);
  const distance = () => {
    const tip = point(21), back = new Vector3(0, 0, -1).applyQuaternion(new Quaternion().fromArray(pose, 61)).normalize();
    const axis = new Ray(tip, back), onRay = new Vector3();
    const d = Math.sqrt(axis.distanceSqToSegment(point(3), point(6), onRay));
    expect(onRay.distanceTo(tip)).toBeLessThan(body.tipOffsets[1][2] + STICK_PROFILE.buttLength);
    return d;
  };
  checkChain(pose, body);
  expect(distance()).toBeLessThan(1e-6);
  const open = { ...hat, instrument: 'openHat' as const };
  guidePassage(pose, body, stickPassages([low, open, high, next]), 1.24, 1);
  checkChain(pose, body);
  expect(distance()).toBeGreaterThan(body.bodyGeometry!.armRadii[0][1] + STICK_PROFILE.terminal.at(-1)![1]);
});

it('keeps the grip through a long rest and lets the wrist settle only after the last hit', () => {
  const { body, pose } = fixture();
  const hits = [low, { ...high, time: 4 }];
  const at = (time: number, freedom = 1) => {
    const p = pose.slice();
    easeSleeves(p, body, new Quaternion(), hits, [[1, 4], [Infinity, -Infinity]], time, freedom);
    checkChain(p, body);
    return p;
  };
  for (const t of [.50, 1, 1.009, 1.65, 2.50, 3.99, 4, 4.01]) {
    expect(at(t).slice(6, 12)).toEqual(pose.slice(6, 12));
    expect(at(t).slice(57, 65)).toEqual(pose.slice(57, 65));
  }
  expect(at(1.2, 0)).toEqual(pose);
  const after = at(6);
  expect(after[6]).toBeLessThan(pose[6]);
  expect(after.slice(9, 12)).toEqual(pose.slice(9, 12));
  expect(at(2.5)).toEqual(at(1.65));
  expect(at(60)).toEqual(after);
});

it('opens the upper sleeve around the shoulder-wrist axis at a fixed contact', () => {
  const { body, pose } = fixture();
  const g = body.bodyGeometry!;
  g.torso.halfExtents = [.23, .18, .17];
  const p = pose.slice();
  easeSleeves(p, body, new Quaternion(), [low, high], [[1, 1.34], [Infinity, -Infinity]], 1.34, 1);
  checkChain(p, body);
  const center = new Vector3(...g.torso.center);
  const station = (buf: Float32Array) => new Vector3().fromArray(buf).lerp(new Vector3().fromArray(buf, 3), .65)
    .sub(center).multiply(new Vector3(1 / (.23 + .068), .6 / (.18 + .068), 1 / (.17 + .068))).length();
  expect(station(p)).toBeGreaterThan(station(pose));
  for (const [i, value] of p.entries()) if (![3, 4, 5, 15, 16, 17].includes(i)) expect(value).toBe(pose[i]);
});

it('reserves more room near a flared cuff and caps the extra displacement', () => {
  const { body, pose } = fixture();
  const g = body.bodyGeometry!;
  const turn = (flare: number) => {
    const p = pose.slice();
    g.armRadii[0][0] = g.armRadii[0][1] - flare;
    easeSleeves(p, body, new Quaternion(), [low, high], [[1, 1.34], [Infinity, -Infinity]], 1.17, 1);
    checkChain(p, body);
    return new Vector3().fromArray(p, 6).distanceTo(new Vector3().fromArray(pose, 6));
  };
  expect(turn(.006)).toBeGreaterThan(turn(0));
  expect(turn(.012)).toBeGreaterThan(turn(.006));
  expect(turn(.035)).toBe(turn(.012));
});

it('raises a long cuff above the other hand by lowering the elbow without moving the wrist', () => {
  const { pose, body } = fixture();
  const root = new Vector3().fromArray(pose, 12);
  const wrist = new Vector3(-.03, .97, .40);
  const elbow = solveBentChain(root, wrist, body.lengths[1], new Vector3(1, -.45, -.1));
  elbow.toArray(pose, 15);
  wrist.toArray(pose, 18);
  body.handFrames![1].forearm = wrist.clone().sub(elbow).normalize().toArray();
  wrist.clone().add(new Vector3(...body.gripOffsets[1])).add(new Vector3(...body.tipOffsets[1])).toArray(pose, 21);
  const at = (extension?: number, freedom = 1) => {
    const p = pose.slice();
    easeSleeves(p, body, new Quaternion(), fill, [[1, 1.34], [1.17, 1.42]], 1.17, freedom,
      extension === undefined ? undefined : [0, extension]);
    checkChain(p, body);
    expect(p.slice(18, 24)).toEqual(pose.slice(18, 24));
    expect(p.slice(61, 65)).toEqual(pose.slice(61, 65));
    return p;
  };
  const short = at(.03), long = at(.22);
  expect(short).toEqual(at());
  expect(long[16]).toBeLessThan(pose[16] - .01);
  expect(long[16]).toBeLessThan(at(.15)[16]);
  expect(long).toEqual(at(.40));
  expect(at(.22, 0)).toEqual(pose);
});

it('protects the catch, regrip, bell, unsupported hand and skeleton fallback', () => {
  const { body } = fixture();
  const levers: Vec3[] = [[-.06, 0, 0], [.06, 0, 0]];
  const makePlan = (hits: Hit[]): PerformancePlan => ({
    schemaVersion: 2, duration: 3, tempoCount: 1, diagnostics: [], kit: [], hits,
  });
  const freedom = (plan: PerformancePlan, t: number) => armFreedom(body, levers, plan, plan.hits, t);
  const plan = makePlan(fill);
  expect(freedom(plan, 1.2)).toBe(1);
  for (const articulation of ['sideStick', 'bell']) {
    const protectedPlan = makePlan([{ ...low, articulation }, hat, high, next]);
    expect(freedom(protectedPlan, 1.2)).toBe(0);
    expect(freedom(protectedPlan, 1.35)).toBeCloseTo(.5);
  }
  const transfer = (p: PerformancePlan, t: number) => bellTransfer(body, levers, p, p.hits, t);
  const one = makePlan([{ ...low, articulation: 'bell' }]);
  expect(transfer(one, 1.15)).toBe(false);
  expect(transfer(one, 1.21)).toBe(true);
  expect(transfer(makePlan([{ ...low, articulation: 'sideStick' }]), 1.39)).toBe(false);
  expect(transfer(makePlan([{ ...low, articulation: 'bell' }, { ...next, articulation: 'bell' }]), 1.21)).toBe(false);
  expect(bellTransfer(body, [null, levers[1]], one, one.hits, 1.31)).toBe(false);
  const pairedPlan = makePlan(fill);
  pairedPlan.contactEvents = [{ version: 1, id: 'pair', sourceEventId: 'count', hitId: null,
    time: .96, timeUs: 960000, velocity: 70, limb: 1, role: 'pairedTool', toolPart: 'stickShaft',
    pieceId: null, surfaceId: 'shaft', frame: 'world', localPoint: [0, .9, .5], localNormal: null,
    mechanismOffset: [0, 0, 0], status: 'planned' }];
  expect(transfer(pairedPlan, 1.28)).toBe(false);
  expect(freedom(pairedPlan, 1.12)).toBe(0);
  expect(freedom(pairedPlan, .61)).toBeCloseTo(.5);
  const catchPlan = makePlan(fill);
  catchPlan.chokeGrabs = [{ hitId: 42, limb: 1, time: 1.23, edge: [0, 1, .6], normal: [0, 1, 0] }];
  expect(transfer(catchPlan, 1.6)).toBe(false);
  expect(freedom(catchPlan, 1.34)).toBe(0);
  expect(armFreedom(body, [null, levers[1]], plan, fill, 1.2)).toBe(0);
  body.bodyGeometry!.source = 'skeleton-fallback';
  expect(freedom(plan, 1.2)).toBe(0);
  body.bodyGeometry!.source = 'mesh-estimate';
  delete body.handFrames![0].palmReference;
  expect(freedom(plan, 1.2)).toBe(0);
});

function freeCrossing() {
  const { body, pose } = fixture();
  const kit: KitGeometry = { version: 1, bodies: [], pedals: [], supports: [], unresolvedPieceIds: [] };
  const plan: PerformancePlan = {
    schemaVersion: 2, duration: 1, tempoCount: 1, diagnostics: [], kit: [],
    hits: [.25, .75].flatMap(time => [{ ...hat, time }, { ...low, time }]),
  };
  // Two converging rebounds. The crossing occurs between two fixed pairs.
  const at = (t: number) => {
    const p = pose.slice();
    const angle = .66 * Math.exp(-(((t - .5) / .079) ** 2));
    for (const i of [0, 1]) {
      const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), i ? -angle : angle);
      const offset = new Vector3(...body.gripOffsets[i]).add(new Vector3(...body.tipOffsets[i]));
      offset.applyQuaternion(q).add(new Vector3().fromArray(p, i * 12 + 6)).toArray(p, i * 12 + 9);
      q.toArray(p, 57 + 4 * i);
    }
    return p;
  };
  return { body, kit, plan, at };
}

it('plans an absolute-time turn between rebounds without changing either pair of contacts', () => {
  const { body, plan, kit, at } = freeCrossing();
  expect(flightClearance(body, at(.5))).toBeLessThan(0);
  const { flights, unresolved } = planFlights(body, plan, kit, at, () => true);
  expect(flights).toHaveLength(1);
  expect(unresolved).toBe(0);
  const { start, end, enter, exit, angle } = flights[0];
  expect(1.5 * angle / Math.min(enter - start, end - exit)).toBeLessThanOrEqual(8);
  const sample = (t: number) => {
    const p = at(t);
    applyFlights(p, flights, t, body);
    return p;
  };
  const peak = sample(.5);
  for (let i = 0; i <= 960; i++) {
    const t = i / 960;
    expect(flightClearance(body, sample(t))).toBeGreaterThan(0);
  }
  for (const t of [.75, .735, start, .25, end, .265]) expect(sample(t)).toEqual(at(t));
  for (const t of [.53, .56, .44, .49, .5]) checkChain(sample(t), body);
  expect(sample(.5)).toEqual(peak);
});


it('clears the side of a jacket during a strike by swivelling around a moving tip', () => {
  const { body, pose } = fixture();
  const { plan, kit } = freeCrossing();
  pose.set(body.chest, 51);
  pose.set(body.head, 54);
  const at = (t: number) => {
    const p = pose.slice();
    const root = new Vector3(...body.roots[1]);
    const width = .05 * (1 - Math.exp(-(((t - .5) / .042) ** 2)));
    const wrist = new Vector3(.102 + width, .89, .318);
    const elbow = solveBentChain(root, wrist, body.lengths[1], new Vector3(1, -.45, -.1));
    elbow.toArray(p, 15);
    wrist.toArray(p, 18);
    wrist.add(new Vector3(...body.gripOffsets[1])).add(new Vector3(...body.tipOffsets[1])).toArray(p, 21);
    return p;
  };
  plan.hits = [hit(.5, 1, 'snare', new Vector3().fromArray(at(.5), 21).toArray())];
  expect(flightClearance(body, at(.5))).toBeLessThan(0);
  expect(planFlights(body, plan, kit, at, () => false).unresolved).toBe(1);
  const { flights, unresolved } = planFlights(body, plan, kit, at, () => true);
  expect(unresolved).toBe(0);
  expect(flights).toHaveLength(1);
  expect(flights[0].pinTip).toBe(true);
  for (const t of [.5, .476, .523, .51, .4, .5]) {
    const source = at(t), result = source.slice();
    applyFlights(result, flights, t, body);
    expect(result.slice(0, 15)).toEqual(source.slice(0, 15));
    expect(result.slice(21, 24)).toEqual(source.slice(21, 24));
    expect(flightClearance(body, result)).toBeGreaterThan(0);
    checkChain(result, body);
  }
});

it('measures hand-mounted sticks when the requested point is out of reach', () => {
  const { body, at, plan, kit } = freeCrossing();
  const pastReach = (t: number) => {
    const pose = at(t);
    // The two unattainable markers are far apart. The held shafts still cross.
    pose[10] += .04;
    pose[22] -= .04;
    return pose;
  };
  expect(flightClearance(body, pastReach(.5))).toBeCloseTo(flightClearance(body, at(.5)), 7);
  const { flights, unresolved } = planFlights(body, plan, kit, pastReach, () => true);
  expect(unresolved).toBe(0);
  expect(flights).toHaveLength(1);
  const middle = pastReach(.5);
  applyFlights(middle, flights, .5, body);
  expect(flightClearance(body, middle)).toBeGreaterThan(0);
});

it('keeps a torso recovery centred on the crossing while the tips stay on their paths', () => {
  const { body, pose } = fixture();
  const { plan, kit } = freeCrossing();
  pose.set(body.chest, 51);
  pose.set(body.head, 54);
  const root = new Vector3(...body.roots[1]);
  const at = (t: number) => {
    const p = pose.slice();
    const width = .105 * (1 - Math.exp(-(((t - .5) / .046) ** 2)));
    const wrist = new Vector3(.034 + width, .95, .33);
    const elbow = solveBentChain(root, wrist, body.lengths[1], new Vector3(1, -.45, -.1));
    elbow.toArray(p, 15);
    wrist.toArray(p, 18);
    wrist.add(new Vector3(...body.gripOffsets[1])).add(new Vector3(...body.tipOffsets[1])).toArray(p, 21);
    return p;
  };
  plan.hits = [hit(.5, 1, 'hihat', new Vector3().fromArray(at(.5), 21).toArray())];
  expect(flightClearance(body, at(.5))).toBeLessThan(-.01);
  const { flights, unresolved } = planFlights(body, plan, kit, at, () => true);
  expect(unresolved).toBe(0);
  expect(flights).toHaveLength(1);
  const turn = flights[0];
  expect(turn.pinTip).toBe(true);
  expect(1.5 * Math.abs(turn.angle) / (turn.enter - turn.start)).toBeLessThanOrEqual(8);
  let least = Infinity;
  for (let i = 0; i <= 960; i++) {
    const original = at(i / 960), p = original.slice();
    applyFlights(p, flights, i / 960, body);
    if (i % 12 === 0) {
      expect(p.slice(9, 12)).toEqual(original.slice(9, 12));
      expect(p.slice(21, 24)).toEqual(original.slice(21, 24));
      checkChain(p, body);
    }
    least = Math.min(least, flightClearance(body, p));
  }
  expect(least).toBeGreaterThan(.005);
});

it('reserves only a two-degree margin turn in the permitted part of a phrase transition', () => {
  const { body, plan, kit, at } = freeCrossing();
  const near = (time: number) => {
    const pose = at(time);
    for (let i = 13; i < 24; i += 3) pose[i] += .0127;
    return pose;
  };
  const permitted = (t: number) => t > .3 && t < .7;
  expect(flightClearance(body, near(.5))).toBeGreaterThan(0);
  expect(flightClearance(body, near(.5))).toBeLessThan(.001);
  expect(planFlights(body, plan, kit, near, () => false).unresolved).toBe(1);
  expect(planFlights(body, plan, kit, at, () => false, permitted).unresolved).toBe(1);
  const { flights, unresolved } = planFlights(body, plan, kit, near, () => false, permitted);
  expect(unresolved).toBe(0);
  expect(flights).toHaveLength(1);
  expect(flights[0].angle).toBeCloseTo(Math.PI / 90);
  for (const t of [.7, .75, .25, .3, .5, .7]) {
    const original = near(t), p = original.slice();
    applyFlights(p, flights, t, body);
    if (!permitted(t)) expect(p).toEqual(original);
    else expect(flightClearance(body, p)).toBeGreaterThan(.005);
  }
});

it('leaves protected, blocked and pinned crossings unresolved instead of shifting an attack', () => {
  const { body, plan, kit, at } = freeCrossing();
  const blocked = { flights: [], unresolved: 1 };
  expect(planFlights(body, plan, kit, at, () => false)).toEqual(blocked);
  kit.bodies.push({ pieceId: 'test', center: [0, 1, .4], halfExtents: [.6, .6, .6], rotation: [0, .6, 0, .8] });
  expect(planFlights(body, plan, kit, at, () => true)).toEqual(blocked);
  kit.bodies = [];
  kit.supports.push({ pieceId: 'test', start: [0, .7, .4], end: [0, 1.3, .4], radius: .52 });
  expect(planFlights(body, plan, kit, at, () => true)).toEqual(blocked);
  kit.supports = [];
  plan.hits = plan.hits.map(h => ({ ...h, time: .5 }));
  expect(planFlights(body, plan, kit, at, () => true)).toEqual(blocked);
  body.bodyGeometry = undefined;
  expect(planFlights(body, plan, kit, at, () => true)).toEqual({ flights: [], unresolved: 0 });
});

it('preserves the actual bead when the shaft is too deep for a shoulder swivel', () => {
  const { body, pose } = fixture();
  const { plan, kit } = freeCrossing();
  pose.set(body.chest, 51);
  pose.set(body.head, 54);
  const root = new Vector3(...body.roots[1]);
  const at = (t: number) => {
    const p = pose.slice();
    const width = .15 * (1 - Math.exp(-(((t - .5) / .046) ** 2)));
    const wrist = new Vector3(-.004 + width, .95, .317);
    const elbow = solveBentChain(root, wrist, body.lengths[1], new Vector3(1, -.45, -.1));
    elbow.toArray(p, 15);
    wrist.toArray(p, 18);
    wrist.add(new Vector3(...body.gripOffsets[1])).add(new Vector3(...body.tipOffsets[1])).toArray(p, 21);
    return p;
  };
  plan.hits = [hit(.5, 1, 'hihat', new Vector3().fromArray(at(.5), 21).toArray())];
  expect(flightClearance(body, at(.5))).toBeLessThan(-.01);
  const { flights, unresolved } = planFlights(body, plan, kit, at, () => true);
  expect(unresolved).toBe(0);
  expect(flights).toHaveLength(1);
  const turn = flights[0];
  expect(turn.pinTip).toBe(true);
  expect(turn.pivot).toBe(3);
  expect(1.5 * Math.abs(turn.angle) / (turn.enter - turn.start)).toBeLessThanOrEqual(8);
  let least = Infinity;
  for (let i = 0; i <= 960; i++) {
    const original = at(i / 960), p = original.slice();
    applyFlights(p, flights, i / 960, body);
    if (i % 12 === 0) {
      expect(p.slice(9, 12)).toEqual(original.slice(9, 12));
      expect(p.slice(21, 24)).toEqual(original.slice(21, 24));
      checkChain(p, body);
    }
    least = Math.min(least, flightClearance(body, p));
  }
  expect(least).toBeGreaterThan(.001);
});

it('rejects an unreachable bead pivot without partially writing the arm', () => {
  const { pose, body } = fixture();
  const before = pose.slice();
  expect(turnAroundBead(pose, body, 0, new Vector3(0, 0, 4),
    new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI))).toBe(false);
  expect(pose).toEqual(before);
});
