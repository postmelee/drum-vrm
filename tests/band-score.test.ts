import { describe, expect, it } from 'vitest';
import * as alpha from '@coderline/alphatab';
import { assign, readScore, unpack } from '../src/band/score';
import type { HandFrame } from '../src/band/model';
import type { SourceEvent } from '../src/types';

// Original, in-memory GP7 fixtures. No downloads, private scores or WASM build.
const m = alpha.model;
type Bars = alpha.model.Beat[][][];
type Attack = [tick: number, key: number];
const note = (string: number, fret: number, extra: Partial<alpha.model.Note> = {}) =>
  Object.assign(new m.Note(), { string, fret }, extra);
function beat(notes: alpha.model.Note[], extra: Partial<alpha.model.Beat> = {}) {
  const b = Object.assign(new m.Beat(), { duration: m.Duration.Quarter }, extra);
  for (const n of notes) b.addNote(n);
  return b;
}
const single = (
  string: number,
  fret: number,
  n: Partial<alpha.model.Note> = {},
  b: Partial<alpha.model.Beat> = {},
) => beat([note(string, fret, n)], b);
const bar = (...beats: alpha.model.Beat[]): Bars => [[beats]];

function track(score: alpha.model.Score, bars: Bars, program: number, channel: number) {
  const t = new m.Track(),
    staff = new m.Staff();
  t.name = 'Part';
  Object.assign(t.playbackInfo, { program, primaryChannel: channel, secondaryChannel: channel });
  if (channel === 9) staff.isPercussion = true;
  else staff.stringTuning = new m.Tuning('Custom', [64, 59, 55, 50, 45, 40], false);
  for (const voices of bars) {
    const measure = new m.Bar();
    for (const beats of voices) {
      const v = new m.Voice();
      for (const b of beats) v.addBeat(b);
      measure.addVoice(v);
    }
    staff.addBar(measure);
  }
  t.addStaff(staff);
  score.addTrack(t);
  return t;
}
function fixture(bars: Bars, edit?: (s: alpha.model.Score, tr: alpha.model.Track) => void) {
  const score = new m.Score(),
    settings = new alpha.Settings();
  for (let i = 0; i < bars.length; i++) score.addMasterBar(new m.MasterBar());
  const player = track(score, bars, 27, 0);
  track(
    score,
    bars.map(() => [
      [beat([Object.assign(new m.Note(), { percussionArticulation: 0 })], { duration: m.Duration.Whole })],
    ]),
    0,
    9,
  );
  edit?.(score, player);
  score.finish(settings);
  return readScore(new alpha.exporter.Gp7Exporter().export(score, settings));
}

function clock(strings: Attack[] = [], drums: Attack[] = [[0, 38]], vocal: Attack[] = []) {
  const sourceEvents = [strings, drums, vocal].flatMap((events, track) =>
    events.map(
      ([tick, key], eventIndex): SourceEvent => ({
        id: track + '-' + eventIndex,
        eventIndex,
        track,
        tick,
        timeUs: 0,
        channel: track === 1 ? 9 : 0,
        message: { kind: 'noteOn', key, velocity: 90 },
      }),
    ),
  );
  return { ppq: 960, tempoMap: [{ tick: 0, time: 0, microsecondsPerQuarter: 500000 }], sourceEvents };
}

describe('GP7 string contacts', () => {
  it('retains a capo, finger, hammer, legato slide, tie, inherited vibrato, mute and quarter-tone bend', () => {
    const bend = single(3, 9, { bendType: m.BendType.Custom });
    bend.notes[0].addBendPoint(new m.BendPoint(0, 0));
    bend.notes[0].addBendPoint(new m.BendPoint(60, 3));
    const gp = fixture(
      [
        [
          [
            single(
              2,
              3,
              { isHammerPullOrigin: true, leftHandFinger: m.Fingers.IndexFinger },
              { pickStroke: m.PickStroke.Up },
            ),
            single(2, 4, { slideOutType: m.SlideOutType.Legato }),
            single(2, 6, { vibrato: m.VibratoType.Wide }),
            single(2, 6, { isTieDestination: true }),
          ],
        ],
        [
          [
            single(1, 8, { isDead: true }, { pickStroke: m.PickStroke.Down }),
            single(1, 3, { isPalmMute: true, slideOutType: m.SlideOutType.OutUp }),
            single(1, 8, { slideInType: m.SlideInType.IntoFromAbove }),
            bend,
          ],
        ],
      ],
      (_, tr) => {
        tr.staves[0].capo = 2;
      },
    );
    // A hammer target changes MIDI pitch without another pick. Legato
    // slides and ties continue the earlier MIDI note.
    const result = unpack(
      gp,
      clock(
        [
          [0, 50],
          [960, 51],
          [3840, 50],
          [4800, 45],
          [5760, 50],
          [6720, 61],
        ],
        [
          [0, 38],
          [3840, 38],
        ],
      ),
    );
    expect(result.matches).toEqual([6, 2]);
    const p = result.parts[0];
    expect(p).toMatchObject({ kind: 'guitar', capo: 2, tuning: [40, 45, 50, 55, 59, 64] });
    expect(p.frames.map(f => f.pick)).toEqual([-1, 0, 0, 0, 1, 0, 0, 0]);
    expect(p.frames.map(f => f.notes[0])).toMatchObject([
      { string: 2, fret: 3, finger: 1, hammer: true },
      { legato: true, slide: 2 },
      { legato: true, vibrato: true },
      { tie: true, vibrato: true },
      { dead: true },
      { palm: true, slide: 3 },
      { into: -1 },
      {
        bend: [
          [0, 0],
          [1, 1.5],
        ],
      },
    ]);
  });

  it('splits a sustained bend over ties and holds the final displacement into vibrato', () => {
    const bend = single(2, 5, { bendType: m.BendType.Custom });
    bend.notes[0].addBendPoint(new m.BendPoint(0, 0));
    bend.notes[0].addBendPoint(new m.BendPoint(60, 4));
    const gp = fixture(
      bar(
        bend,
        single(2, 5, { isTieDestination: true }),
        single(2, 5, { isTieDestination: true, vibrato: m.VibratoType.Slight }),
      ),
    );
    const p = unpack(gp, clock([[0, 50]])).parts[0];
    expect(p.frames.map(f => f.notes[0].bend)).toEqual([
      [
        [0, 0],
        [1, 1],
      ],
      [
        [0, 1],
        [1, 2],
      ],
      [
        [0, 2],
        [1, 2],
      ],
    ]);
  });

  it('re-picks a shift destination, preserves an ascending entrance and descending exit', () => {
    const gp = fixture(
      bar(
        single(1, 7, { slideOutType: m.SlideOutType.Shift }),
        single(1, 4),
        single(1, 6, { slideInType: m.SlideInType.IntoFromBelow, slideOutType: m.SlideOutType.OutDown }),
      ),
    );
    const p = unpack(
      gp,
      clock([
        [0, 47],
        [960, 44],
        [1920, 46],
      ]),
    ).parts[0];
    expect(p.frames.map(f => f.notes[0])).toMatchObject([{ slide: 1 }, { legato: false }, { into: 1, slide: 4 }]);
  });

  it('reads custom four-string bass tuning and a tied vocal independently of track names', () => {
    const gp = fixture(bar(single(1, 1)), (s, tr) => {
      tr.playbackInfo.program = 34;
      tr.staves[0].stringTuning = new m.Tuning('Drop', [43, 38, 33, 26], false);
      track(s, bar(single(2, 0), single(2, 0, { isTieDestination: true })), 53, 1);
    });
    const r = unpack(gp, clock([[0, 27]], [[0, 38]], [[0, 45]]));
    expect(r.parts).toMatchObject([{ kind: 'bass', strings: 4, tuning: [26, 33, 38, 43] }]);
    expect(r.voice).toEqual([
      { time: 0, end: 0.5, pitch: 45, tie: false },
      { time: 0.5, end: 1, pitch: 45, tie: true },
    ]);
  });
});

describe('GP performance and MIDI verification', () => {
  it('keeps notated brush direction and checks staggered MIDI strikes at a different PPQ', () => {
    const gp = fixture(
      bar(
        beat([note(2, 4), note(4, 5)], { brushType: m.BrushType.BrushUp, brushDuration: 96 }),
        beat([note(3, 5), note(2, 0)], { brushType: m.BrushType.BrushDown, brushDuration: 200 }),
      ),
    );
    const plan = clock([
      [0, 60],
      [48, 49],
      [480, 45],
      [580, 55],
    ]);
    plan.ppq = 480;
    plan.tempoMap.push({ tick: 480, time: 0.5, microsecondsPerQuarter: 600000 });
    const p = unpack(gp, plan).parts[0];
    expect(p.frames.map(f => [f.time, f.end, f.pick])).toEqual([
      [0, 0.5, -1],
      [0.5, 1.1, 1],
    ]);
    expect(p.frames[1].notes.map(n => [n.string, n.fret])).toEqual([
      [3, 5],
      [2, 0],
    ]);
    plan.sourceEvents[1].tick = 0;
    expect(() => unpack(gp, plan)).toThrow(/mismatch in track 1/);
  });

  it('shifts the clock for a grace beat before the first downbeat', () => {
    const gp = fixture(bar(single(1, 4, {}, { graceType: m.GraceType.BeforeBeat }), single(1, 7), single(2, 4)));
    const r = unpack(
      gp,
      clock(
        [
          [0, 44],
          [120, 47],
          [1080, 49],
        ],
        [[120, 38]],
      ),
    );
    expect(r.parts[0].frames.map(f => f.time)).toEqual([0, 0.0625, 0.5625]);
    expect(r.bars).toEqual([0.0625]);
  });

  it('uses the performed duration of swung eighth notes', () => {
    const gp = fixture(bar(...[2, 3, 4, 5].map(x => single(1, x, {}, { duration: m.Duration.Eighth }))), s => {
      s.masterBars[0].tripletFeel = m.TripletFeel.Triplet8th;
    });
    const p = unpack(
      gp,
      clock([
        [0, 42],
        [640, 43],
        [960, 44],
        [1600, 45],
      ]),
    ).parts[0];
    expect(p.frames.map(f => f.time)).toEqual([0, 1 / 3, 0.5, 5 / 6]);
    expect(p.frames.map(f => f.end)).toEqual([1 / 3, 0.5, 5 / 6, 1]);
  });

  it('unfolds repeats and accepts either whole percussion encoding while rejecting mixed or missing attacks', () => {
    const gp = fixture(bar(single(2, 5), single(1, 0)), s => {
      s.masterBars[0].isRepeatStart = true;
      s.masterBars[0].repeatCount = 2;
    });
    const notes: Attack[] = [
      [0, 50],
      [960, 40],
      [3840, 50],
      [4800, 40],
    ];
    const gm = unpack(
      gp,
      clock(notes, [
        [0, 38],
        [3840, 38],
      ]),
    );
    expect(gm.bars).toEqual([0, 2]);
    expect(gm.parts[0].frames.map(f => f.beat)).toEqual([0, 1, 4, 5]);
    expect(
      unpack(
        gp,
        clock(notes, [
          [0, 0],
          [3840, 0],
        ]),
      ),
    ).toEqual(gm);
    expect(() =>
      unpack(
        gp,
        clock(notes, [
          [0, 0],
          [3840, 38],
        ]),
      ),
    ).toThrow(/mismatch in track 2/);
    expect(() => unpack(gp, clock(notes.slice(1)))).toThrow(/mismatch in track 1/);
    expect(() => unpack(gp, clock([[0, 51], ...notes.slice(1)]))).toThrow(/mismatch in track 1/);
  });

  it('merges simultaneous voices without dropping an upstroke or allowing impossible contacts', () => {
    function voices(second: alpha.model.Beat, first = single(2, 5)) {
      return unpack(fixture([[[first], [second]]]), clock(), false).parts[0].frames;
    }
    const up = () => single(3, 6, {}, { pickStroke: m.PickStroke.Up });
    expect(voices(up())).toMatchObject([
      {
        pick: -1,
        notes: [
          { string: 2, fret: 5 },
          { string: 3, fret: 6 },
        ],
      },
    ]);
    expect(() => voices(single(2, 3))).toThrow(/one string/);
    expect(() => voices(single(3, 4, {}, { duration: m.Duration.Eighth }))).toThrow(/Overlapping/);
    expect(() => voices(up(), single(2, 5, {}, { pickStroke: m.PickStroke.Down }))).toThrow(/Conflicting/);
  });

  it('reports unsupported physical techniques and incomplete setup', () => {
    const read = (b: alpha.model.Beat) => unpack(fixture(bar(b)), clock(), false);
    for (const slideOutType of [m.SlideOutType.PickSlideUp, m.SlideOutType.PickSlideDown])
      expect(() => read(single(3, 7, { slideOutType }))).toThrow(/Pick scrapes/);
    expect(() => read(single(1, 7, { leftHandFinger: m.Fingers.Thumb }))).toThrow(/Thumb/);
    expect(() => read(single(1, 7, {}, { slap: true }))).toThrow(/right-hand technique/);
    expect(() => read(beat([note(1, 0), note(2, 3)], { brushType: m.BrushType.ArpeggioUp }))).toThrow(/arpeggios/);
    expect(() =>
      fixture(bar(single(1, 7)), s => {
        s.tracks.pop();
      }),
    ).toThrow(/percussion staff/);
    const gp = fixture(bar(single(1, 7)));
    expect(() => unpack(gp, { ...clock(), ppq: 0 }, false)).toThrow(/metrical/);
  });
});

it('validates inferred fields and all authored contacts across the Rust boundary', () => {
  const gp = fixture(
    bar(
      single(1, 6, { leftHandFinger: m.Fingers.IndexFinger }, { pickStroke: m.PickStroke.Up }),
      single(1, 6, { isTieDestination: true }),
      single(2, 0),
    ),
  );
  const p = unpack(gp, clock(), false).parts[0];
  const run = (change?: (frames: HandFrame[]) => void) =>
    assign(p, input => {
      const frames: HandFrame[] = JSON.parse(input).frames;
      for (const f of frames) {
        f.position = 6;
        f.notes[0].finger = f.notes[0].fret ? 1 : -1;
        f.pick = f.notes[0].tie ? 0 : f.pick || 1;
      }
      change?.(frames);
      return JSON.stringify({ frames, warnings: [], name: 'unexpected' });
    });
  expect(run().name).toEqual(p.name);
  const changes: ((fs: HandFrame[]) => void)[] = [
    fs => {
      fs[0].notes[0].finger = 3;
    },
    fs => {
      fs[0].notes[0].bend.push([1, 2]);
    },
    fs => {
      fs[0].notes[0].palm = true;
    },
    fs => {
      fs[1].pick = 1;
    },
    fs => {
      fs[0].pick = 1;
    },
    fs => {
      fs[0].position = 0;
    },
    fs => {
      fs[2].notes[0].finger = 2;
    },
    fs => {
      fs[2].beat += 1;
    },
    fs => {
      fs[0].time = NaN;
    },
    fs => {
      fs[0].notes[0].string = 2;
    },
  ];
  for (const change of changes) expect(() => run(change)).toThrow(/authored contact/);
});

it('keeps the written stroke and validates a palm-muted downstroke independently of ties', () => {
  const gp = fixture(
    bar(
      single(2, 4, { isPalmMute: true }, { pickStroke: m.PickStroke.Up }),
      single(2, 4, { isTieDestination: true, isPalmMute: true }),
      beat(
        [note(2, 4, { isTieDestination: true, isPalmMute: true }), note(3, 0)],
        { pickStroke: m.PickStroke.Up },
      ),
    ),
  );
  const original = unpack(gp, clock(), false).parts[0];
  expect(original.frames.map(f => f.pick)).toEqual([-1, 0, -1]);
  const run = (directions: number[]) =>
    assign(original, json => {
      const frames: HandFrame[] = JSON.parse(json).frames;
      frames.forEach((f, i) => {
        f.pick = directions[i];
        f.position = 4;
        for (const n of f.notes) n.finger = n.fret ? 1 : -1;
      });
      return JSON.stringify({ frames, warnings: ['Frame 0 has a written upstroke. Palm mute plays down.'] });
    });
  const played = run([1, 0, -1]);
  expect(played.frames.map(f => f.pick)).toEqual([1, 0, -1]);
  expect(played.warnings[0]).toMatch(/written upstroke/);
  expect(original.frames[0].pick).toBe(-1);
  expect(() => run([-1, 0, -1])).toThrow(/authored contact/);
  expect(() => run([1, 1, -1])).toThrow(/authored contact/);
  expect(() => run([1, 0, 1])).toThrow(/authored contact/);
});

it('ignores a silent voice direction when merging a simultaneous active voice', () => {
  const gp = fixture([
    [
      [single(2, 5), single(2, 5, { isTieDestination: true }, { pickStroke: m.PickStroke.Down })],
      [single(4, 0), single(4, 0, {}, { pickStroke: m.PickStroke.Up })],
    ],
  ]);
  const part = unpack(gp, clock(), false).parts[0];
  expect(part.frames[1].notes[0].tie).toBe(true);
  expect(part.frames[1].pick).toBe(-1);
});
