import { describe, expect, it } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';
import { shapesFor } from '../src/band/palm';
import { arched, blankGrip, fitPads, padGap } from '../src/band/skin-fit';
import { createInstrument, stringY } from '../src/band/gear';
import { beatAt, type HandFrame, type Show, type StringNote, type TabPart } from '../src/band/model';
import {
  behindWire,
  hammerSupport,
  travelReserve,
  dampSkipped,
  fretX,
  fretPole,
  fretting,
  pickLane,
  supportCurve,
  timeIn,
} from '../src/band/motion';
import { cutList, direct, restoreCuts, saveCuts } from '../src/band/director';

const note = (args: Partial<StringNote> = {}): StringNote => ({
  string: 2,
  fret: 7,
  finger: 2,
  dead: false,
  tie: false,
  legato: false,
  slide: 0,
  hammer: false,
  palm: false,
  bend: [],
  vibrato: false,
  into: 0,
  ...args,
});
const frame = (time: number, notes: StringNote[], pick = 1): HandFrame => ({
  position: 5,
  time,
  end: time + 0.5,
  beat: time * 2,
  notes,
  pick,
});
const part = (...frames: HandFrame[]): TabPart => ({
  name: 'test',
  track: 0,
  kind: 'guitar',
  strings: 6,
  tuning: [40, 45, 50, 55, 59, 64],
  capo: 0,
  frames,
  warnings: [],
});
const pose = (p: TabPart, t: number) => fretting(p, 0.648, t, 0.044);

describe('TAB to instrument motion', () => {
  it('curls the little finger clear of its loaded neighbour and unwinds the fan on a barre', () => {
    const pole = (load: number, ring: number, roll = 0, index = 3) => fretPole(index, { load, roll }, ring);
    expect(pole(0, 1).x).toBeLessThan(pole(0, 0).x);
    expect(pole(1, 1).x).toBeLessThan(pole(0, 1).x);
    expect(pole(0.5, 1).x).toBeCloseTo((pole(1, 1).x + pole(0, 1).x) / 2, 10);
    expect(pole(1, 0.5).x).toBeCloseTo((pole(1, 1).x + pole(1, 0).x) / 2, 10);
    for (const i of [0, 1, 2]) expect(pole(1, 1, 0, i)).toEqual(pole(1, 0, 0, i));
    expect(pole(1, 1, 1)).toEqual(pole(0, 0, 1));
  });
  it('uses a physical half scale at the octave, including capo and open strings', () => {
    expect(fretX(0.648, 12)).toBeCloseTo(0.324, 9);
    const p = part(frame(1, [note(), note({ string: 6, fret: 0, finger: -1 })]));
    p.capo = 2;
    const g = pose(p, 1);
    expect(g.contacts[0].x).toBeCloseTo(behindWire(0.648, 9), 10);
    expect(g.fingers[1].tip.x).toBe(g.contacts[0].x);
    expect(g.contacts[1].x).toBeCloseTo(fretX(0.648, 2), 10);
    expect(g.fingers.filter((f) => f.pressed)).toHaveLength(1);
    expect(pose(p, 0.1).contacts).toHaveLength(0);
    expect(pose(p, 1.5).contacts).toHaveLength(0);
  });

  it('keeps the wire attached through a bend into a repeated unbent grip', () => {
    const p = part(
      frame(0, [
        note({
          bend: [
            [0, 0],
            [1, 1],
          ],
        }),
      ]),
      frame(0.5, [note()]),
    );
    for (const time of [0.3, 0.46, 0.478, 0.49999]) {
      const { fingers, contacts } = pose(p, time);
      expect(fingers[1].pressed).toBe(true);
      expect(fingers[1].tip.y).toBeCloseTo(stringY(6, 2, contacts[0].x, 0.648) + contacts[0].bend, 8);
    }
    expect(pose(p, 0.49999).contacts[0].bend).toBeCloseTo(0, 7);
  });

  it('aligns barre pads and separates adjacent fingers without leaving their fret', () => {
    const p = part(
      frame(0, [
        note({ string: 2, finger: 1 }),
        note({ string: 3, fret: 9, finger: 3 }),
        note({ string: 4, fret: 9, finger: 4 }),
        note({ string: 6, finger: 1 }),
      ]),
    );
    const { fingers, contacts } = pose(p, 0);
    expect(fingers[0].barre).toBeGreaterThan(0.025);
    expect(contacts[0].x).toEqual(contacts[3].x);
    expect(contacts[1].x - contacts[2].x).toBeGreaterThan(0.006);
    for (const c of contacts.slice(1, 3)) {
      expect(c.x).toBeGreaterThan(fretX(0.648, 9));
      expect(c.x).toBeLessThan(fretX(0.648, 8));
    }
  });

  it('shares the width of a moving fret across separate pads without breaking a muted barre', () => {
    const stopped = (string: number, finger: number) => note({ string, finger, fret: 24, into: -1 });
    const p = part(frame(0, [stopped(1, 1), stopped(2, 2), stopped(3, 3)]));
    p.capo = 2;
    for (const [t, fret] of [
      [0, 29],
      [0.0625, 27.5],
      [0.125, 26],
    ]) {
      const [index, middle, ring] = pose(p, t).contacts;
      expect(index.x).toBeLessThan(fretX(0.648, fret - 1));
      expect(middle.x).toBeLessThan(index.x);
      expect(middle.x).toBeGreaterThan(ring.x);
      expect(ring.x).toBeGreaterThan(fretX(0.648, fret));
    }
    const mute = (string: number, finger: number) => note({ string, finger, fret: 0, dead: true });
    const muted = part(frame(0, [mute(1, 1), mute(2, 1), mute(3, 2)]));
    const [a, b, c] = pose(muted, 0).contacts;
    expect(a.x).toBe(b.x);
    expect(b.x - c.x).toBeGreaterThan(0.012);
    expect(c.x).toBeGreaterThan(fretX(0.648, 5));
    expect(a.x).toBeLessThan(fretX(0.648, 4));
  });

  it('curls free fingers around an anchor and lifts a squeezed finger above its neighbours', () => {
    const a = note({ string: 2, fret: 5, finger: 1 });
    const [index, middle, ring, pinky] = pose(part(frame(0, [a])), 0).fingers;
    expect(index.pressed).toBe(true);
    expect([middle, ring, pinky].every((f) => !f.load && f.tip.z > 0.01)).toBe(true);
    expect(pinky.tip.y).toBeLessThan(ring.tip.y);
    expect(pinky.tip.x).toBeGreaterThan(behindWire(0.648, 8) + 0.012);
    const b = note({ string: 3, fret: 5, finger: 3 });
    const [left, free, right] = pose(part(frame(0, [a, b])), 0).fingers;
    expect(free.tip.x).toBeLessThan(left.tip.x);
    expect(free.tip.x).toBeGreaterThan(right.tip.x);
    expect(free.tip.z).toBeGreaterThan(middle.tip.z + 0.005);
  });

  it('keeps a connecting slide on the string and picks neither a slur nor a tie', () => {
    const p = part(
      frame(1, [note({ slide: 2 })]),
      frame(1.5, [note({ fret: 9, legato: true })], 0),
      frame(2, [note({ fret: 9, tie: true })], 0),
    );
    const sweep = pickLane(p, 0.648);
    const start = pose(p, 1.25).contacts[0].x,
      mid = pose(p, 1.375),
      end = pose(p, 1.5).contacts[0].x;
    expect(mid.contacts[0].x).toBeCloseTo((start + end) / 2);
    expect(mid.contacts[0].x).toBe(mid.fingers[1].tip.x);
    expect(mid.fingers[1].tip.z).toBeLessThan(0.005);
    expect(sweep(1).tip.z).toBeLessThan(0);
    expect(sweep(1.5).tip.z).toBeGreaterThan(0.006);
    expect(sweep(2).tip.z).toBeGreaterThan(0.006);
  });

  it('holds a lower stop and depresses the same wire under an approaching hammer', () => {
    const first = note({ finger: 1, fret: 5, hammer: true });
    const next = note({ finger: 3, fret: 7, legato: true });
    const p = part(frame(0, [first]), frame(0.5, [next], 0));
    const approach = pose(p, 0.497),
      contact = pose(p, 0.5);
    expect(approach.fingers[0].pressed).toBe(true);
    expect(approach.heldStrings).toEqual([first.string]);
    expect(approach.contacts).toHaveLength(1);
    expect(approach.contacts[0].landingFinger).toBe(3);
    const lower = behindWire(0.648, 5),
      higher = behindWire(0.648, 7);
    expect(approach.contacts[0].x).toBeCloseTo(lower, 9);
    expect(approach.contacts[0].tap?.x).toBeCloseTo(higher, 9);
    expect(contact.fingers[0].tip.x).toBeCloseTo(lower, 9);
    expect(contact.contacts.map((c) => c.x)).toEqual([higher]);
    expect(p.frames[1].notes).toEqual([next]);
    const guitar = createInstrument('guitar', 0, 6, 22);
    guitar.update(0.497, approach.contacts);
    const wire = guitar.update.speakingSurface(2, true);
    expect(wire.at(-2)!.x).toBeCloseTo(higher, 6);
    expect(wire.at(-2)!.z).toBeLessThan(wire.at(-3)!.z);
    expect(wire.every((v, i) => !i || v.x > wire[i - 1].x)).toBe(true);
    expect(guitar.update.pads[1].x).toBeCloseTo(lower, 9);
    expect(pickLane(p, 0.648)(0.5).tip.z).toBeGreaterThan(0.005);
  });

  it('does not invent a held finger across a rest, a pull-off or a reassignment', () => {
    const first = frame(0, [note({ fret: 4, finger: 1, hammer: true })]);
    const higher = note({ fret: 6, finger: 3, legato: true });
    expect(hammerSupport(first, frame(0.6, [higher]))).toBeUndefined();
    expect(hammerSupport(first, frame(0.5, [{ ...higher, fret: 3 }]))).toBeUndefined();
    expect(hammerSupport(first, frame(0.5, [higher, note({ string: 4, finger: 1 })]))).toBeUndefined();
    expect(hammerSupport(first, frame(0.5, [{ ...higher, legato: false }]))).toBeUndefined();
  });

  it('preserves the measured endpoints of a curled finger and mirrors the return', () => {
    const reserve = (t: number) => travelReserve(0.014, 0.002, t);
    expect(reserve(0)).toBe(0);
    expect(reserve(1)).toBe(0);
    expect(reserve(0.5)).toBeGreaterThan(0.003);
    expect(reserve(0.25)).toBeCloseTo(travelReserve(0.002, 0.014, 0.75), 9);
    expect(reserve(0.25)).toBeGreaterThan(reserve(0.75));
  });

  it('seats the next stopped note without an early pick or vibration', () => {
    const p = part(frame(0, [note({ finger: -1, fret: 0 })]), frame(0.5, [note()]));
    const early = pose(p, 0.43).contacts[0],
      approach = pose(p, 0.494).contacts[0];
    expect(early.x).toBeCloseTo(0.648);
    expect(approach.load).toBeGreaterThan(0);
    expect(approach.load).toBeLessThan(1);
    expect(approach.x).toBeCloseTo(behindWire(0.648, 7));
    expect(approach.amplitude).toBe(0);
    expect(p.frames[1].time).toBe(0.5);
  });
  it('transfers pressure between a fretted note and a mute at the same position', () => {
    const p = part(frame(0, [note()]), frame(0.5, [note({ dead: true })]), frame(1, [note()]));
    const gear = createInstrument('guitar', 0, 6, 22);
    const z = (t: number) => {
      gear.update(t, pose(p, t).contacts);
      return gear.update.pads[1].z;
    };
    const stopped = z(0),
      touch = z(0.5);
    expect(touch).toBeGreaterThan(stopped + 0.001);
    expect(z(0.46)).toBeCloseTo((touch + stopped) / 2, 8);
    expect(z(0.96)).toBeCloseTo((touch + stopped) / 2, 8);
  });
  it('checks the landed palm as well as the first contact of an incoming slide', () => {
    const p = part(frame(0, [note({ into: 1 })]));
    const gear = createInstrument('guitar', 0, 6, 22);
    const fits = [blankGrip()];
    const pad = gear.update.pads[1];
    const vertex = (x: number, y: number) => new Vector3(x, y, 0).add(pad);
    const result = fitPads(
      () => [[], [[vertex(-0.004, -0.003), vertex(0.004, -0.003), vertex(0, 0.004)]], [], []],
      gear.root,
      gear.root,
      gear.update,
      p,
      fits,
      (t) => gear.update(t, pose(p, t).contacts),
      () => {
        const landed = pad.x < behindWire(0.648, 7) + 0.001;
        const blocked = landed && (fits[0].unwind > 0 || fits[0].shape === shapesFor(p.frames[0])[0]);
        return { palm: blocked ? -0.002 : 0.001, thumb: 0, angle: 40, reach: 0 };
      },
    );
    expect(result).toEqual({ shapes: 1, attempts: 4, fallback: 0 });
    expect(fits[0].unwind).toBe(0);
    expect(fits[0].shape).toBe(shapesFor(p.frames[0])[1]);
  });
  it('relaxes the wrist only as far as the measured thumb support allows', () => {
    const p = part(frame(0, [note({ fret: 0, finger: -1 })]));
    const gear = createInstrument('guitar', 0, 6, 22);
    const fits = [blankGrip()];
    const result = fitPads(
      () => [[], [], [], []],
      gear.root,
      gear.root,
      gear.update,
      p,
      fits,
      (t) => gear.update(t, pose(p, t).contacts),
      () => ({ palm: 0.001, thumb: -0.001 * fits[0].unwind, angle: 40, reach: 0 }),
    );
    expect(result).toEqual({ shapes: 1, attempts: 2, fallback: 0 });
    expect(fits[0].unwind).toBeGreaterThan(0);
    expect(fits[0].unwind).toBeLessThan(1);
  });

  it('retries a crowded grip once per shape without adding finger candidates to playback', () => {
    const p = part(frame(0, [note({ fret: 0, finger: -1 })]), frame(1, [note({ fret: 0, finger: -1 })]));
    const gear = createInstrument('guitar', 0, 6, 22);
    const fits = [blankGrip(), blankGrip()];
    const result = fitPads(
      () => [[], [], [], []],
      gear.root,
      gear.root,
      gear.update,
      p,
      fits,
      (t) => gear.update(t, pose(p, t).contacts),
      () => ({ palm: 0.001, thumb: 0, angle: 40, reach: 0 }),
      () => Number(fits[0].shape !== arched),
    );
    expect(result).toEqual({ shapes: 1, attempts: 2, fallback: 0 });
    expect(fits[0].shape).toBe(arched);
    expect(fits[0]).toBe(fits[1]);
  });

  it.each([0, 0.1])('turns the knuckles to clear a held pinky with minimum roll %s', (roll) => {
    const stops = [note({ string: 1, fret: 5, finger: 1 }), note({ string: 2, fret: 7, finger: 4 })];
    const p = part(frame(0, stops), frame(0.5, stops));
    const gear = createInstrument('guitar', 0, 6, 22);
    const pads = [blankGrip(), blankGrip()];
    const contact = (course: number): [Vector3, Vector3, Vector3] => {
      const v = (x: number, y: number) => new Vector3(x, y, 0).add(gear.update.pads[course - 1]);
      return [v(-0.004, -0.003), v(0.004, -0.003), v(0, 0.004)];
    };
    const result = fitPads(
      () => [[contact(1)], [], [], [contact(2)]],
      gear.root,
      gear.root,
      gear.update,
      p,
      pads,
      (t) => gear.update(t, pose(p, t).contacts),
      // Rotating alone clears the ring but presses the palm into the neck.
      // Lowering without a turn still leaves the two fingers crossed.
      () => ({ palm: pads[0].shape[1] - 0.047, thumb: 0, angle: 36, reach: 0 }),
      () => Number(pads[0].shape[8] >= 0 || -pads[0].shape[7] < roll),
    );
    expect(result.fallback).toBe(0);
    expect(pads[0].shape[1]).toBeGreaterThanOrEqual(0.047);
    expect(pads[0].shape[8]).toBeLessThan(0);
    expect(-pads[0].shape[7]).toBeGreaterThanOrEqual(roll);
    expect(pads[1]).toBe(pads[0]);
    expect(stops.map(n => [n.string, n.fret, n.finger])).toEqual([[1, 5, 1], [2, 7, 4]]);
  });

  it('allows the index time to roll from a partial stop into a longer barre', () => {
    const bar = [note({ string: 2, finger: 1 }), note({ string: 3, finger: 1 })];
    const first = frame(0, bar);
    const same = timeIn([first, frame(0.25, bar)], 0.1);
    const wider = frame(0.25, [...bar, note({ string: 4, finger: 1 })]);
    const roll = timeIn([first, wider], 0.1);
    expect(roll.duration).toBeGreaterThan(same.duration);
    expect(roll.move).toBeGreaterThan(same.move);
    expect(roll.ahead).toBe(same.ahead);
    expect(roll.b.time).toBe(same.b.time);
  });

  it('lifts the released end of a barre while keeping the anchor down', () => {
    const anchor = note({ finger: 1, string: 2 }),
      end = note({ finger: 1, string: 5 });
    const g = pose(part(frame(0, [anchor, end]), frame(0.5, [anchor])), 0.46);
    expect(g.heldStrings).toEqual([anchor.string]);
    expect(g.contacts[1].load).toBe(0);
    expect(g.contacts[0].load).toBeUndefined();
  });

  it('rolls a vibrato double-stop in one direction across the middle courses', () => {
    const p = part(
      frame(0, [
        note({ string: 3, vibrato: true }),
        note({ string: 4, vibrato: true, fret: 6, finger: 1 }),
        note({ string: 5, vibrato: true, fret: 0, finger: -1 }),
      ]),
    );
    const [lower, higher, open] = pose(p, 0.14).contacts;
    expect(Math.abs(lower.bend)).toBeGreaterThan(0.0005);
    expect(higher.bend).toBe(lower.bend);
    expect(pose(p, 0.14).shared).toBe(lower.bend);
    expect(open.bend).toBe(0);
  });

  it('uses the first and last quarters for simple slides, respecting neck limits', () => {
    const p = part(frame(0, [note({ into: 1, slide: 3 })]));
    const x = (t: number) => pose(p, t).contacts[0].x;
    expect(x(0)).toBeCloseTo(behindWire(0.648, 4), 9);
    expect(x(0.125)).toBeCloseTo(behindWire(0.648, 7), 9);
    expect(x(0.375)).toBe(x(0.125));
    expect(x(0.49999)).toBeCloseTo(behindWire(0.648, 10), 6);
    const approach = part(frame(0, [note({ into: 1, fret: 2 })]));
    expect(pose(approach, 0).contacts[0].x).toBeCloseTo(behindWire(0.648, 1), 9);
  });

  it('keeps an unconnected slide inside the selected neck, including a capo', () => {
    const p = part(
      frame(0, [
        note({ string: 3, finger: 1, fret: 15, into: -1, slide: 3 }),
        note({ string: 4, finger: 3, fret: 17, into: -1, slide: 3 }),
      ]),
    );
    p.capo = 3;
    for (const last of [20, 21, 22]) {
      const { posePart } = dampSkipped(p, last);
      for (const time of [0, 0.49999999]) {
        const { contacts } = fretting(posePart, 0.648, time, 0.044);
        expect(contacts[0].x).toBeCloseTo(behindWire(0.648, last - 2), 8);
        expect(contacts[1].x).toBeCloseTo(behindWire(0.648, last), 8);
      }
    }
  });

  it('limits simple chord slides by direction at both ends and keeps open strings fixed', () => {
    for (const [capo, low, high] of [
      [2, 2, 6],
      [12, 18, 23],
    ]) {
      const p = part(
        frame(0, [
          note({ string: 1, finger: 1, fret: low, into: 1, slide: 4 }),
          note({ string: 2, finger: 2, fret: low + 1, into: 1, slide: 4 }),
          note({ string: 3, finger: 3, fret: high - 1, into: -1, slide: 3 }),
          note({ string: 4, finger: 4, fret: high, into: -1, slide: 3 }),
          note({ string: 5, fret: 0, finger: -1 }),
        ]),
      );
      p.capo = capo;
      const down = Math.min(3, low - 1);
      const up = Math.min(3, 36 - capo - high);
      for (const [t, weight] of [
        [0, 1],
        [0.0625, 0.5],
        [0.125, 0],
        [0.375, 0],
        [0.4375, 0.5],
        [0.49999999, 1],
      ]) {
        const { contacts, fingers } = pose(p, t);
        const a = low - weight * down;
        const b = high + weight * up;
        [a, a + 1, b - 1, b].forEach((fret, j) => {
          expect(contacts[j].x).toBeCloseTo(behindWire(0.648, fret + capo), 9);
          expect(fingers[j].tip.x).toBe(contacts[j].x);
        });
        expect(contacts[4].x).toBe(fretX(0.648, capo));
      }
    }
  });

  it('bends opposed strings towards the middle, with silent dead contacts', () => {
    const bend: [number, number][] = [
      [0, 0],
      [0.5, 2],
      [1, 0],
    ];
    const p = part(
      frame(0, [
        note({ string: 1, bend }),
        note({ string: 4, bend, finger: 3 }),
        note({ string: 3, dead: true, finger: 1 }),
      ]),
    );
    p.strings = 4;
    p.kind = 'bass';
    const { contacts } = fretting(p, 0.864, 0.25, 0.054);
    expect(contacts[0].bend).toBeCloseTo(-0.008);
    expect(contacts[1].bend).toBeCloseTo(0.008);
    expect(contacts[2]).toMatchObject({ dead: true, amplitude: 0 });
  });

  it('crosses the strings in the authored direction, clearing them on the return stroke', () => {
    const p = part(frame(1, [note({ palm: true })]), frame(1.5, [note()]), frame(2, [note()], -1));
    const lane = pickLane(p, 0.648);
    expect(lane(0.994).tip.y).toBeGreaterThan(lane(1.006).tip.y);
    expect(lane(1.994).tip.y).toBeLessThan(lane(2.006).tip.y);
    expect(lane(1).tip.x).toBeLessThan(lane(1.5).tip.x);
    expect(lane(1.25).tip.z).toBeGreaterThan(0.01);
    const before = lane(0.992);
    lane(9);
    lane(-1);
    expect(lane(0.992)).toEqual(before);
  });

  it('uses the rest to leave a slide without starting a new pick early', () => {
    const a = frame(0, [note({ fret: 4, slide: 4 })]);
    a.position = 4;
    const b = frame(1.9, [note({ fret: 0, finger: -1 })]);
    b.position = 7;
    const f = [a, b];
    expect(timeIn(f, 0.45).move).toBe(0);
    expect(timeIn(f, 1.1).move).toBe(0);
    expect(timeIn(f, 1.66).move).toBeGreaterThan(0.2);
    expect(timeIn(f, 1.66).press).toBe(false);
    expect(timeIn(f, 1.89999).move).toBeCloseTo(1, 5);
    expect(pickLane(part(a, b), 0.648)(1.66).tip.z).toBeGreaterThan(0.006);
  });

  it('brings the body into reach before a slide with bounded return speed', () => {
    const support = supportCurve(2, (t) => Math.max(0, 0.07 - 1.2 * Math.abs(t - 1)));
    expect(support(0.8)).toBeGreaterThan(0.02);
    expect(support(1)).toBeGreaterThan(0.062);
    expect(support(-1)).toBe(0);
    expect(support(3)).toBe(0);
    for (let i = 0; i < 240; i++)
      expect(Math.abs(support((i + 1) / 120) - support(i / 120))).toBeLessThanOrEqual(0.21 / 120 + 1e-8);
    expect(support(0.81)).toBeCloseTo(support(1.19), 12);
  });

  it('changes the waiting grip in a long rest without repeating the outgoing slide', () => {
    const a = frame(0, [note({ fret: 4, finger: 3, slide: 4 })]);
    const other = frame(0, [note({ fret: 13, finger: 4, slide: 3 })]);
    const b = frame(3.8, [note({ fret: 8, finger: 1 })]);
    const p = part(a, b);
    const entering = pose(p, 3.5);
    const fromOther = pose(part(other, b), 3.5);
    expect(entering.contacts).toEqual([]);
    expect(entering.center).toBeCloseTo(fromOther.center, 10);
    for (const [i, f] of entering.fingers.entries()) {
      expect(f.tip.distanceTo(fromOther.fingers[i].tip)).toBeLessThan(1e-9);
      expect(f.pressed).toBe(false);
    }
    const waiting = pose(p, 3);
    expect(timeIn(p.frames, 3).move).toBe(0);
    expect(waiting.fingers.every((f) => f.load === 0)).toBe(true);
    expect(waiting.contacts).toEqual([]);
    expect(waiting.resting).toBe(1);
    expect(pose(p, a.end).resting).toBe(0);
    expect(pose(p, a.end + 0.1).resting).toBeCloseTo(0.5, 8);
    expect(pose(p, a.end + 0.21).resting).toBe(1);
    expect(entering.resting).toBeGreaterThan(0);
    expect(entering.resting).toBeLessThan(1);
    expect(pose(p, b.time - 0.05).resting).toBe(0);
    expect(pose(p, b.time).contacts).toHaveLength(1);
  });

  it('rolls a held stop within its fret when a neighbour takes or leaves a place beside it', () => {
    const anchor = note({ finger: 1, string: 2, fret: 5 });
    const neighbour = note({ finger: 2, string: 3, fret: 5 });
    for (const leaving of [false, true]) {
      const together = [anchor, neighbour];
      const a = frame(0, leaving ? together : [anchor]);
      const b = frame(0.5, leaving ? [anchor] : together);
      const track = part(a, b);
      const x0 = pose(track, 0).fingers[0].tip.x;
      const x1 = pose(track, 0.5).fingers[0].tip.x;
      expect(Math.abs(x1 - x0)).toBeGreaterThan(0.003);
      const { duration, ahead } = timeIn(track.frames, 0);
      for (const phase of [0.25, 0.5, 0.75, 1]) {
        const t = 0.5 - ahead - (1 - phase) * duration;
        const hand = pose(track, t);
        const pad = hand.fingers[0];
        const contact = hand.contacts.find((c) => c.string === anchor.string)!;
        expect(hand.heldStrings).toContain(anchor.string);
        expect(pad.pressed).toBe(true);
        expect(pad.tip.z).toBeCloseTo(0.0035, 8);
        expect(contact.x).toBeCloseTo(pad.tip.x, 8);
        expect(contact.load ?? 1).toBe(1);
        expect(pad.tip.x).toBeGreaterThan(fretX(0.648, anchor.fret));
        expect(pad.tip.x).toBeLessThan(fretX(0.648, anchor.fret - 1));
        if (phase === 0.5) expect(pad.tip.x).toBeCloseTo((x0 + x1) / 2, 8);
      }
    }
  });
  it('releases for a new fret, changed course or rest even when the assigned digit stays the same', () => {
    const stop = note({ finger: 1, string: 2, fret: 5 });
    for (const dest of [
      { ...stop, fret: 6 },
      { ...stop, string: 3 },
    ]) {
      const track = part(frame(0, [stop]), frame(0.5, [dest]));
      const mid = pose(track, 0.5 - timeIn(track.frames, 0).duration / 2);
      expect(mid.heldStrings).not.toContain(stop.string);
      expect(mid.fingers[0].tip.z).toBeGreaterThan(0.006);
    }
    const rest = part(frame(0, [stop]), frame(1, [stop]));
    const hand = pose(rest, 0.74);
    expect(hand.heldStrings).toEqual([]);
    expect(hand.contacts).toEqual([]);
  });
  it('makes room in the air during a finger exchange while preserving the common anchor', () => {
    const anchor = note({ finger: 1, string: 3, fret: 4 });
    const a = frame(0, [anchor, note({ finger: 2, string: 4, fret: 6 })]);
    const b = frame(0.5, [anchor, note({ finger: 3, string: 4, fret: 5 })]);
    const p = part(a, b);
    const first = pose(p, 0);
    const { duration, ahead } = timeIn(p.frames, 0);
    const t = b.time - ahead - duration * 0.37;
    const transfer = pose(p, t);
    expect(transfer.fingers[0].tip.distanceTo(first.fingers[0].tip)).toBeLessThan(1e-9);
    expect(transfer.heldStrings).toContain(3);
    expect(transfer.fingers[1].tip.x - transfer.fingers[2].tip.x).toBeGreaterThan(0.0105);
    const repeated = part(a, frame(0.5, a.notes));
    for (const [i, f] of pose(repeated, t).fingers.entries())
      expect(f.tip.distanceTo(first.fingers[i].tip)).toBeLessThan(1e-9);
  });

  it('opens a released chord and seats the next one silently without disturbing connected slides', () => {
    const a = frame(0, [
      note({ string: 3, finger: 1, fret: 2, slide: 4 }),
      note({ string: 4, finger: 3, fret: 4, slide: 4 }),
      note({ string: 5, finger: 4, fret: 4, slide: 4 }),
    ]);
    const b = frame(6, [
      note({ string: 2, finger: 1, fret: 1 }),
      note({ string: 3, finger: 3, fret: 2 }),
      note({ string: 4, finger: 2, fret: 2 }),
    ]);
    const p = part(a, b);
    const [index, , ring, little] = pose(p, a.end - 1e-7).fingers;
    expect(index.tip.x).toBeCloseTo(behindWire(0.648, 1), 8);
    expect(index.tip.x - ring.tip.x).toBeGreaterThan(0.04);
    expect(ring.tip.x - little.tip.x).toBeGreaterThan(0.012);
    const leaving = pose(p, a.end + 0.12);
    for (let j = 1; j < 4; j++)
      expect(leaving.fingers[j - 1].tip.x - leaving.fingers[j].tip.x).toBeGreaterThan(0.012);
    for (const t of [0.51, 1.2, 4.9, 5.27, 5.49, 5.8, 5.94]) {
      const rest = pose(p, t);
      expect(rest.contacts).toEqual([]);
      expect(rest.heldStrings).toEqual([]);
    }
    const ready = pose(p, b.time - 1e-5);
    expect(ready.contacts).toHaveLength(3);
    expect(ready.contacts.every((c) => c.amplitude === 0)).toBe(true);
    for (const slide of [1, 2]) {
      const linked = part(frame(0, [note({ fret: 3, slide })]), frame(4, [note({ fret: 12 })]));
      const release = (dt: number) => pose(linked, 0.5 + dt).fingers[1].tip;
      expect(release(-1e-6).distanceTo(release(1e-6))).toBeLessThan(1e-6);
    }
  });

  it('does not interpolate continuously through a long silence', () => {
    const a = frame(0, [note()]),
      b = frame(14, [note({ fret: 12 })]);
    b.position = 12;
    expect(timeIn([a, b], 4)).toMatchObject({ move: 0, press: false, weight: 0 });
    const p = part(a, b);
    const last = pose(p, 13.92);
    pose(p, -1);
    pose(p, 17);
    expect(pose(p, 13.92)).toEqual(last);
  });
});

describe('band timeline and camera edit boundaries', () => {
  const show = {
    bars: Array.from({ length: 24 }, (_, i) => 2 * i),
    parts: [part(frame(4, [note()]))],
    voice: [],
    midiHash: 'example',
    ppq: 480,
    tempoMap: [
      { tick: 0, time: 0, microsecondsPerQuarter: 500000 },
      { tick: 1920, time: 2, microsecondsPerQuarter: 600000 },
    ],
  } satisfies Pick<Show, 'bars' | 'parts' | 'voice' | 'midiHash' | 'ppq' | 'tempoMap'>;
  it('evaluates musical beat from the active tempo segment', () => {
    expect(beatAt(show, 1.5)).toBe(3);
    expect(beatAt(show, 2.6)).toBeCloseTo(5);
    expect(beatAt(show, 2)).toBe(4);
  });
  it('builds gapless cuts, applies only the editable fields and rejects other takes', () => {
    const list = cutList(show, []);
    for (let i = 1; i < list.length; i++) expect(list[i].time).toBe(list[i - 1].end);
    const doc = saveCuts(show, list);
    doc.cuts[1].lens = 'pick';
    const restored = restoreCuts(doc, show, list);
    expect(restored[1].lens).toBe('pick');
    expect(list[1].lens).not.toBe('pick');
    expect(() => restoreCuts({ ...doc, midiHash: 'other' }, show, list)).toThrow();
    for (const bad of [
      { time: NaN },
      { player: -1 },
      { lens: 'vocal' },
      { side: 0 },
      { player: 4, lens: 'fret' },
    ]) {
      expect(() =>
        restoreCuts({ ...doc, cuts: [{ ...doc.cuts[0], ...bad }, ...doc.cuts.slice(1)] }, show, list),
      ).toThrow();
    }
  });
  it('brings a run of palm mutes and a syncopated strum into view without counting silent fingers', () => {
    const chord = [note(), note({ string: 3, finger: 3 })];
    const strum = [0, 1, 1.5, 2.5, 3, 3.5].map((beat, j) =>
      frame(4 + beat * 0.5, chord, [1, 1, -1, -1, 1, -1][j]),
    );
    const first = (fs: HandFrame[]) => cutList({ ...show, parts: [part(...fs)] }, [])[1];
    expect(first(strum).lens).toBe('pick');
    expect(first(strum.map((f) => ({ ...f, notes: [note()] }))).lens).toBe('portrait');
    expect(first(strum.map((f) => ({ ...f, pick: 1, notes: [note({ palm: true })] }))).lens).toBe('pick');
    expect(
      first(strum.map((f) => ({ ...f, pick: 0, notes: [note({ palm: true, tie: true })] }))).lens,
    ).not.toBe('pick');
  });
  it('reproduces the moving camera after a seek and honours a manual close-up', () => {
    const c = new PerspectiveCamera(),
      list = cutList(show, []);
    const sample = (t: number) => {
      const shot = direct(c, list, [], undefined, t);
      return [c.position.toArray(), c.quaternion.toArray(), shot.focus];
    };
    const a = sample(1);
    expect(sample(2)).not.toEqual(a);
    expect(direct(c, list, [], undefined, 1, { lens: 'overhead', player: 0 }).lens).toBe('overhead');
    sample(43);
    expect(sample(1)).toEqual(a);
  });
});

describe('unwritten damping during a pick sweep', () => {
  it('rests a spare finger on the skipped string without another note or stroke', () => {
    const f = frame(0.1, [note({ string: 4, fret: 8, finger: 3 }), note({ string: 2, fret: 6, finger: 1 })]);
    const original = part(f);
    const { posePart, touches } = dampSkipped(original);
    expect(touches[0]).toEqual([{ string: 3, finger: 2 }]);
    expect(original.frames[0].notes).toHaveLength(2);
    expect(pose(posePart, 0.1).contacts.find((c) => c.string === 3)).toMatchObject({
      dead: true,
      amplitude: 0,
    });
    expect(posePart.frames[0].notes.at(-1)).toMatchObject({ fret: 7, dead: true });
    expect(posePart.frames[0].pick).toBe(1);
  });
  it('never damps a tie and leaves impossible gaps unresolved', () => {
    const a = note({ string: 2, finger: 1, fret: 6 }),
      b = note({ string: 4, finger: 2, fret: 8 });
    const p = part(frame(0, [a, b]), frame(0.5, [a, b, note({ string: 3, finger: 3, tie: true })]));
    const { posePart, touches } = dampSkipped(p);
    expect(touches[0]).toEqual([{ string: 3, finger: 0 }]);
    expect(touches[1]).toEqual([]);
    expect(posePart.frames).toEqual(p.frames);
  });
});

describe('skin to wire contact', () => {
  it('measures a signed gap along the board normal independent of winding', () => {
    const wire = new Vector3(0.4, 0, 0.001);
    const a = new Vector3(0.39, -0.01, 0.002),
      b = new Vector3(0.41, -0.01, 0.002),
      c = new Vector3(0.4, 0.01, 0.002);
    expect(padGap([[a, b, c]], wire)).toBeCloseTo(0.001, 10);
    expect(padGap([[a, c, b]], wire)).toBeCloseTo(0.001, 10);
    wire.z = 0.0024;
    expect(padGap([[a, b, c]], wire)).toBeCloseTo(-0.0004, 10);
  });
  it('rejects absent, degenerate and off-string surfaces', () => {
    const a = new Vector3(),
      b = new Vector3(0.01, 0.01, 0),
      c = new Vector3(0.01, 0, 0);
    expect(padGap([], a)).toBe(Infinity);
    expect(padGap([[a, b, a]], a)).toBe(Infinity);
    expect(padGap([[a, b, c]], new Vector3(-0.005, 0, 0))).toBe(Infinity);
  });
  it('clips the whole bearing segment between coarse ray samples', () => {
    const a = new Vector3(0.0006, -0.001, 0.001),
      b = new Vector3(0.0009, -0.001, 0.001),
      c = new Vector3(0.00075, 0.001, 0.001);
    expect(padGap([[a, b, c]], new Vector3(0.004, 0, 0))).toBe(Infinity);
    expect(padGap([[a, b, c]], new Vector3())).toBeCloseTo(0.001, 10);
  });
});

describe('swept plectrum depth', () => {
  it.each([
    [6, 0.648],
    [4, 0.864],
    [8, 0.864],
  ])('reaches both outer strings of a %i-string chord', (strings, scale) => {
    for (const pick of [-1, 1]) {
      const p = part(frame(1, [note({ string: 1 }), note({ string: strings })], pick));
      p.strings = strings;
      p.kind = scale > 0.75 ? 'bass' : 'guitar';
      const lane = pickLane(p, scale);
      for (const string of [1, strings]) {
        let lo = 0.96,
          hi = 1.04;
        for (let i = 0; i < 28; i++) {
          const t = (lo + hi) / 2;
          const { tip } = lane(t);
          if (pick * (tip.y - stringY(strings, string, tip.x, scale)) > 0) lo = t;
          else hi = t;
        }
        const { tip } = lane((lo + hi) / 2);
        expect(tip.y).toBeCloseTo(stringY(strings, string, tip.x, scale), 6);
        expect(tip.z).toBeLessThan(-0.0008);
      }
    }
  });
});

it('splits the space above a crowded stop without rolling a pad off the high fret', () => {
  const f = frame(0, [
    note({ string: 6, finger: 4, fret: 14 }),
    note({ string: 5, finger: 2, fret: 13 }),
    note({ string: 4, finger: 3, fret: 14 }),
  ]);
  const p = part(f);
  const { fingers, contacts } = fretting(p, 0.648, 0, 0.05);
  expect(contacts.map(c => c.string)).toEqual([6, 5, 4]);
  const [, middle, ring, little] = fingers;
  expect(ring.tip.x).toBeGreaterThan(fretX(0.648, 14));
  expect(ring.tip.x).toBeLessThan(fretX(0.648, 13));
  expect(ring.tip.x - little.tip.x).toBeCloseTo(middle.tip.x - ring.tip.x, 6);
  expect(little.tip.x).toBeGreaterThan(fretX(0.648, 14));
  expect(fretting(p, 0.648, -0.2, 0.05).release).toBeCloseTo(0.008);
  expect(fretting(p, 0.648, 0, 0.05).release).toBe(0);
});
