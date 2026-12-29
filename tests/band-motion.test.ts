import { describe, expect, it } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';
import { padGap } from '../src/band/skin-fit';
import { createInstrument, stringY } from '../src/band/gear';
import { beatAt, type HandFrame, type Show, type StringNote, type TabPart } from '../src/band/model';
import { behindWire, dampSkipped, fretX, fretting, pickLane, supportCurve, timeIn } from '../src/band/motion';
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
  it('uses a physical half scale at the octave, including capo and open strings', () => {
    expect(fretX(0.648, 12)).toBeCloseTo(0.324, 9);
    const p = part(frame(1, [note(), note({ string: 6, fret: 0, finger: -1 })]));
    p.capo = 2;
    const g = pose(p, 1);
    expect(g.contacts[0].x).toBeCloseTo(behindWire(0.648, 9), 10);
    expect(g.fingers[1].tip.x).toBe(g.contacts[0].x);
    expect(g.contacts[1].x).toBeCloseTo(fretX(0.648, 2), 10);
    expect(g.fingers.filter(f => f.pressed)).toHaveLength(1);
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
    const support = supportCurve(2, t => Math.max(0, 0.07 - 1.2 * Math.abs(t - 1)));
    expect(support(0.8)).toBeGreaterThan(0.02);
    expect(support(1)).toBeGreaterThan(0.062);
    expect(support(-1)).toBe(0);
    expect(support(3)).toBe(0);
    for (let i = 0; i < 240; i++)
      expect(Math.abs(support((i + 1) / 120) - support(i / 120))).toBeLessThanOrEqual(0.21 / 120 + 1e-8);
    expect(support(0.81)).toBeCloseTo(support(1.19), 12);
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
    expect(pose(posePart, 0.1).contacts.find(c => c.string === 3)).toMatchObject({ dead: true, amplitude: 0 });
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
    expect(padGap([[a, b, c]], wire, false)).toBeCloseTo(0.001, 10);
    expect(padGap([[a, c, b]], wire, true)).toBeCloseTo(0.001, 10);
    wire.z = 0.0024;
    expect(padGap([[a, b, c]], wire, true)).toBeCloseTo(-0.0004, 10);
  });
  it('rejects absent, degenerate and off-string surfaces', () => {
    const a = new Vector3(),
      b = new Vector3(0.01, 0.01, 0),
      c = new Vector3(0.01, 0, 0);
    expect(padGap([], a, false)).toBe(Infinity);
    expect(padGap([[a, b, a]], a, false)).toBe(Infinity);
    expect(padGap([[a, b, c]], new Vector3(-0.005, 0, 0), true)).toBe(Infinity);
  });
  it('picks up a barre between coarse ray samples', () => {
    const a = new Vector3(0.0006, -0.001, 0.001),
      b = new Vector3(0.0009, -0.001, 0.001),
      c = new Vector3(0.00075, 0.001, 0.001);
    expect(padGap([[a, b, c]], new Vector3(), false)).toBe(Infinity);
    expect(padGap([[a, b, c]], new Vector3(), true)).toBeCloseTo(0.001, 10);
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
