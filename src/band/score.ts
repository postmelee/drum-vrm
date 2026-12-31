import * as alpha from '@coderline/alphatab';
import type { Chord, StringNote, TabPart, Voice } from './model.ts';
import { before } from './model.ts';
import type { PerformancePlan } from '../types.ts';

export type TabInput = Omit<TabPart, 'warnings' | 'frames'> & { frames: Chord[] };
type Timeline = Required<Pick<PerformancePlan, 'ppq' | 'tempoMap' | 'sourceEvents'>>;
type Event = { tick: number; pitch: number };

type Played = { beat: alpha.model.Beat; start: number; end: number };
type Curve = StringNote['bend'];
const { BrushType, PickStroke, SlideInType, SlideOutType } = alpha.model;

// With alphaTab's default extendBendArrowsOnTiedNotes, a curve may span
// several notes. A new curve takes over, and a vibrato holds the last pitch.
function tiedBends(rows: Played[]) {
  const curves = new Map<alpha.model.Note, Curve>();
  const durations = new Map(rows.map(r => [r.beat, r.end - r.start]));
  for (const row of rows)
    for (const n of row.beat.notes) {
      if (!n.bendPoints?.length || curves.has(n)) continue;
      const curve: Curve = n.bendPoints.map(p => [p.offset / alpha.model.BendPoint.MaxPosition, p.value / 2]);
      const chain = [n];
      let hold = false;
      for (let next = n.tieDestination; next && !next.hasBend; next = next.tieDestination) {
        hold ||= !!next.vibrato;
        if (hold) {
          const value = curve.at(-1)![1];
          curves.set(next, [
            [0, value],
            [1, value],
          ]);
        } else chain.push(next);
      }
      if (chain.length === 1) {
        curves.set(n, curve);
        continue;
      }
      const valueAt = (at: number) => {
        const i = Math.max(
          0,
          before(curve, at, p => p[0]),
        );
        const [x, y] = curve[i],
          next = curve[i + 1];
        return next && x < at ? y + ((next[1] - y) * (at - x)) / (next[0] - x) : y;
      };
      const duration = (note: alpha.model.Note) => durations.get(note.beat) ?? note.beat.playbackDuration;
      const total = chain.reduce((sum, note) => sum + duration(note), 0);
      let elapsed = 0;
      for (const note of chain) {
        const a = elapsed / total,
          b = (elapsed += duration(note)) / total;
        const section: Curve = [[0, valueAt(a)]];
        for (const [at, value] of curve) if (a < at && at < b) section.push([(at - a) / (b - a), value]);
        section.push([1, valueAt(b)]);
        curves.set(note, section);
      }
    }
  return curves;
}

function noteOf(n: alpha.model.Note, curves: Map<alpha.model.Note, Curve>): StringNote {
  if (n.slideOutType === SlideOutType.PickSlideDown || n.slideOutType === SlideOutType.PickSlideUp)
    throw Error('Pick scrapes need a separate picking motion.');
  if (n.isTrill || n.ornament || n.isLeftHandTapped || n.isHarmonic)
    throw Error('Trills, ornaments, tapping and harmonics need an explicit TAB reduction.');
  if (n.leftHandFinger === alpha.model.Fingers.Thumb && n.fret > 0)
    throw Error('Thumb fretting needs a dedicated thumb contact.');
  return {
    string: n.string,
    fret: n.fret,
    finger: n.leftHandFinger,
    dead: n.isDead,
    tie: n.isTieDestination,
    legato: n.isHammerPullDestination || n.slideOrigin?.slideOutType === SlideOutType.Legato,
    slide: n.slideOutType,
    hammer: n.isHammerPullOrigin,
    palm: n.isPalmMute,
    bend: curves.get(n) ?? [],
    vibrato: !!(n.vibrato || n.beat.vibrato || n.tieOrigin?.vibrato),
    into:
      n.slideInType === SlideInType.IntoFromBelow ? 1 : n.slideInType === SlideInType.IntoFromAbove ? -1 : 0,
  };
}

function direction(b: alpha.model.Beat) {
  if (b.slap || b.pop || b.tap || b.deadSlapped || b.hasRasgueado || b.isTremolo || b.hasWhammyBar)
    throw Error('Unsupported right-hand technique. Supply an explicit TAB reduction.');
  if (b.brushType === BrushType.ArpeggioUp || b.brushType === BrushType.ArpeggioDown)
    throw Error('Notate arpeggios as individual TAB attacks.');
  const brush = b.brushType === BrushType.BrushUp ? -1 : b.brushType === BrushType.BrushDown ? 1 : 0;
  const pick = b.pickStroke === PickStroke.Up ? -1 : b.pickStroke === PickStroke.Down ? 1 : 0;
  if (brush && pick && brush !== pick) throw Error('Conflicting pick and brush directions.');
  return pick || brush;
}

export function readScore(bytes: Uint8Array) {
  const settings = new alpha.Settings();
  const score = alpha.importer.ScoreLoader.loadScoreFromBytes(bytes, settings);
  if (!score.masterBars.length || score.masterBars.length > 2048 || score.tracks.length > 64)
    throw Error('Unsupported number of bars or tracks.');
  const drums = score.tracks.filter(t => t.staves.some(s => s.isPercussion)).map(t => t.index);
  if (!drums.length) throw Error('The band needs a notated percussion staff.');
  const file = new alpha.midi.MidiFile();
  file.format = alpha.midi.MidiFileFormat.MultiTrack;
  const generator = new alpha.midi.MidiFileGenerator(
    score,
    settings,
    new alpha.midi.AlphaSynthMidiFileHandler(file, true),
  );
  generator.generate();
  const bars = generator.tickLookup.masterBars;
  // Use the generated attacks for evidence, including brush staggering and
  // percussion mapping. The track-local lists avoid flattening a large SMF.
  const attacks = file.tracks.map(track => {
    const events: Event[] = [];
    for (const e of track.events) {
      if (e instanceof alpha.midi.NoteOnEvent && e.noteVelocity > 0)
        events.push({ tick: e.tick, pitch: e.noteKey });
    }
    return events;
  });
  return {
    score,
    drums,
    bars,
    attacks,
    division: file.division,
    tickShift: file.tickShift,
    midi: file.toBinary(),
  };
}

// Lookup slices already reflect swing, pickups, alternate endings and repeats.
// A long beat can appear in many slices as other tracks advance.
function playedBeats(gp: ReturnType<typeof readScore>) {
  const played = gp.score.tracks.map((): Played[] => []);
  for (const bar of gp.bars) {
    const beats = new Map<alpha.model.Beat, Played>();
    for (let slice = bar.firstBeat; slice; slice = slice.nextBeat) {
      for (const { beat, playbackStart } of slice.highlightedBeats) {
        if (!beat.notes.length) continue;
        const old = beats.get(beat),
          end = bar.start + slice.end;
        if (old) old.end = Math.max(old.end, end);
        else beats.set(beat, { beat, start: bar.start + playbackStart, end });
      }
    }
    for (const row of beats.values()) played[row.beat.voice.bar.staff.track.index].push(row);
  }
  return played;
}

export function secondsAt(plan: Pick<Timeline, 'ppq' | 'tempoMap'>, tick: number) {
  const anchor =
    plan.tempoMap[
      Math.max(
        0,
        before(plan.tempoMap, tick, a => a.tick),
      )
    ];
  return anchor.time + ((tick - anchor.tick) * anchor.microsecondsPerQuarter) / (1e6 * plan.ppq);
}

function matching(a: Event[], b: Event[]) {
  const order = (x: Event, y: Event) => x.tick - y.tick || x.pitch - y.pitch;
  a.sort(order);
  b.sort(order);
  return a.length === b.length && a.every((e, i) => !order(e, b[i]));
}

const strikes = (n: StringNote) => !n.tie && !n.legato;

function mergeFrames(frames: Chord[]) {
  const merged: Chord[] = [];
  for (const frame of frames.sort((a, b) => a.time - b.time)) {
    const last = merged.at(-1);
    if (last && last.time === frame.time && last.end === frame.end) {
      // A sustained voice cannot dictate the stroke on another string.
      const a = last.notes.some(strikes) ? last.pick : 0;
      const b = frame.notes.some(strikes) ? frame.pick : 0;
      if (a && b && a !== b) throw Error('Conflicting simultaneous picks.');
      last.pick = a || b;
      last.notes.push(...frame.notes);
    } else if (last && last.end > frame.time + 1e-6) {
      throw Error('Overlapping voices on one fretboard need an explicit reduction.');
    } else merged.push(frame);
  }
  for (const [i, frame] of merged.entries()) {
    if (new Set(frame.notes.map(n => n.string)).size !== frame.notes.length)
      throw Error('Multiple simultaneous notes on one string.');
    for (const n of frame.notes) {
      const prior = merged[i - 1],
        next = merged[i + 1];
      if (
        (n.tie || n.legato) &&
        !(
          prior?.end === frame.time &&
          prior.notes.some(p => p.string === n.string && (!n.tie || p.fret === n.fret))
        )
      )
        throw Error('A tie or legato needs an adjacent origin on the same string.');
      if (
        (n.slide === SlideOutType.Shift || n.slide === SlideOutType.Legato || n.hammer) &&
        !(next?.time === frame.end && next.notes.some(p => p.string === n.string))
      )
        throw Error('A slide or hammer/pull needs an adjacent destination on the same string.');
    }
  }
  return merged;
}

/** GP owns strings and articulations. The Rust SMF reader owns all event/tempo evidence. */
export function unpack(gp: ReturnType<typeof readScore>, plan: Timeline, verify = true) {
  const ppq = plan.ppq;
  if (!Number.isInteger(ppq) || ppq <= 0 || !plan.tempoMap.length)
    throw Error('A metrical MIDI clock with a tempo map is required.');
  const tickAt = (x: number) => Math.round((x * ppq) / gp.division);
  const parts: TabInput[] = [],
    voice: Voice[] = [],
    matches: number[] = [];
  const played = playedBeats(gp);
  for (const tr of gp.score.tracks) {
    const program = tr.playbackInfo.program;
    const drums = gp.drums.includes(tr.index);
    const vocal = !drums && ((program >= 52 && program <= 54) || /vocals?|voice|歌唱|보컬/i.test(tr.name));
    const bass = (program >= 32 && program <= 39) || /bass|ベース|베이스/i.test(tr.name);
    const fretted =
      !drums && !vocal && (bass || (program >= 24 && program <= 31) || /guitar|기타|ギター/i.test(tr.name));
    const staff = tr.staves[0];
    if ((fretted || vocal) && (tr.staves.length !== 1 || staff.bars.some(bar => bar.simileMark)))
      throw Error('Use one staff per player and expand simile marks.');
    const rows = played[tr.index],
      frames: Chord[] = [],
      written: Event[] = [];
    const curves = fretted ? tiedBends(rows) : new Map<alpha.model.Note, Curve>();
    for (const { beat: b, start, end: stop } of rows) {
      const tick = tickAt(start + gp.tickShift);
      const time = secondsAt(plan, tick);
      const end = secondsAt(plan, tickAt(stop + gp.tickShift));
      for (const n of b.notes) {
        if (!n.isTieDestination && n.slideOrigin?.slideOutType !== SlideOutType.Legato)
          written.push({ tick, pitch: n.realValue });
      }
      if (vocal) voice.push({ time, end, pitch: b.notes[0].realValue, tie: b.notes[0].isTieDestination });
      if (fretted) {
        if (!Number.isFinite(time) || !Number.isFinite(end) || end <= time)
          throw Error('A TAB beat has no positive playback duration.');
        frames.push({
          time,
          end,
          beat: tick / ppq,
          pick: direction(b),
          notes: b.notes.map(n => noteOf(n, curves)),
        });
      }
    }
    const emitted = gp.attacks[tr.index].map(e => ({ tick: tickAt(e.tick), pitch: e.pitch }));
    if (fretted && written.length !== emitted.length)
      throw Error('A string track has attacks without a corresponding TAB contact.');
    if (verify) {
      const evidence: Event[] = [];
      for (const e of plan.sourceEvents) {
        if (e.track === tr.index && e.message.kind === 'noteOn' && e.message.velocity)
          evidence.push({ tick: e.tick, pitch: e.message.key });
      }
      // A percussion exporter can use GP articulation IDs or GM pitches.
      // Require one consistent interpretation for the entire track.
      if (!matching(emitted, evidence) && !(drums && matching(written, evidence)))
        throw Error(
          'GP/MIDI attack mismatch in track ' +
            (tr.index + 1) +
            '. Use matching parts or omit the optional MIDI.',
        );
    }
    matches.push(emitted.length);
    if (frames.length) {
      parts.push({
        track: tr.index,
        name: tr.name,
        kind: bass ? 'bass' : 'guitar',
        strings: staff.tuning.length,
        tuning: [...staff.tuning].reverse(),
        capo: staff.capo,
        frames: mergeFrames(frames),
      });
    }
  }
  if (!parts.length || parts.length > 3) throw Error('The club supports one to three string players.');
  voice.sort((a, b) => a.time - b.time);
  const bars = gp.bars.map(b => secondsAt(plan, tickAt(b.start + gp.tickShift)));
  return { title: gp.score.title, parts, voice, matches, bars };
}

const close = (x: number, y: number) => Number.isFinite(x) && Math.abs(x - y) <= 1e-8;

function sameContact(n: StringNote, x: StringNote) {
  const validFinger =
    x.finger >= 0
      ? n.finger === x.finger
      : x.fret === 0
        ? n.finger === (x.dead ? 1 : -1)
        : Number.isInteger(n.finger) && n.finger >= 1 && n.finger <= 4;
  return (
    validFinger &&
    n.string === x.string &&
    n.fret === x.fret &&
    n.dead === x.dead &&
    n.tie === x.tie &&
    n.legato === x.legato &&
    n.hammer === x.hammer &&
    n.slide === x.slide &&
    n.into === x.into &&
    n.palm === x.palm &&
    n.vibrato === x.vibrato &&
    Array.isArray(n.bend) &&
    n.bend.length === x.bend.length &&
    n.bend.every(
      (p, i) => Array.isArray(p) && p.length === 2 && close(p[0], x.bend[i][0]) && close(p[1], x.bend[i][1]),
    )
  );
}

function validPick(frame: Chord, pick: number) {
  const attacks = frame.notes.filter(strikes);
  if (!attacks.length) return pick === 0;
  // Preserve the GP mark in the input. Only the performed direction of
  // a real palm-muted attack may override a written stroke.
  if (attacks.some(n => n.palm)) return pick === 1;
  return (pick === 1 || pick === -1) && (!frame.pick || pick === frame.pick);
}

export function assign(part: TabInput, plan: (json: string) => string): TabPart {
  const { kind, strings, frames } = part;
  const powerGrip = part.powerGrip && { ...part.powerGrip, tuning: part.tuning };
  const result = JSON.parse(
    plan(JSON.stringify({ kind, strings, frames, capo: part.capo, powerGrip })),
  ) as Pick<TabPart, 'frames' | 'warnings'>;
  if (
    !Array.isArray(result?.warnings) ||
    !result.warnings.every(w => typeof w === 'string') ||
    !Array.isArray(result.frames) ||
    result.frames.length !== frames.length ||
    result.frames.some((f, i) => {
      const x = frames[i];
      return (
        !f ||
        !close(f.time, x.time) ||
        !close(f.end, x.end) ||
        !close(f.beat, x.beat) ||
        !Number.isFinite(f.position) ||
        f.position < 1 ||
        f.position > 36 ||
        !validPick(x, f.pick) ||
        !Array.isArray(f.notes) ||
        f.notes.length !== x.notes.length ||
        f.notes.some((n, j) => !n || !sameContact(n, x.notes[j]))
      );
    })
  )
    throw Error('Fingering changed an authored contact or supplied an invalid plan.');
  return { ...part, frames: result.frames, warnings: result.warnings };
}
