// Side Street is an original, self-contained example. The performance and the
// recording share one score. No soundfont, recording or private take is read.
import * as alpha from '@coderline/alphatab';
import { Buffer } from 'node:buffer';

const m = alpha.model;
const bpm = 120;
const step = 60 / bpm / 4; // one sixteenth note
const lead = 0.5;
const rate = 32000;

// Course 1 is the thickest. Each box gives the low root and an upper voicing
// on three consecutive strings. P plays a fifth, C strums the upper chord,
// T picks its top note. The bass alternates root, fifth and octave.
const Am = { root: [1, 5], chord: [3, 7, 5, 5] };
const G = { root: [1, 3], chord: [3, 5, 4, 3] };
const D = { root: [2, 5], chord: [3, 4, 2, 3] };
const Em = { root: [2, 7], chord: [3, 5, 4, 5] };
const C = { root: [2, 3], chord: [3, 5, 5, 5] };

// Four beats per bar. Guitar and bass use eighths, the kit uses sixteenths.
// Space separates beats. A dot holds the previous attack.
const bars = [
  [Am, 'P. CC .T C.', 'R. .R F. OR', 'X.h. S.hk H.h. S.h.'],
  [G,  'P. .C TC .C', 'R. FR .O F.', 'H.h. S.H. hkh. S.ho'],
  [D,  'PC .C P. T.', 'R. .R O. FO', 'H.hk S.h. H.h. Skh.'],
  [Am, 'P. T. CC P.', 'R. O. FR R.', 'H.h. S.h. hkH. sstl'],

  [C,  'C. .T CC .T', 'R. .F O. RF', 'X... S.hk h.H. S.h.'],
  [D,  'C. TC .C P.', 'R. FR .R FO', 'H.h. S.H. .kh. S.H.'],
  [Em, 'P. P. T. CC', 'R. R. OF .O', 'H.h. S.h. H.kh S.h.'],
  [G,  'P. .C T. C.', 'R. .F O. F.', 'H.hh S.h. H... s.tt'],

  [Am, 'P. CC .T C.', 'R. .R F. OR', 'X.h. S.hk H.h. S.h.'],
  [G,  'P. .C TC .C', 'R. FR .O F.', 'H.kh S.H. hkh. S.h.'],
  [D,  'PC .C P. T.', 'R. .R O. FO', 'H.hk S.h. H.h. Shh.'],
  [Em, 'P. C. TT P.', 'R. R. FO F.', 'H.h. S.h. kt.t s.ll'],
  [Am, 'C. .. .. ..', 'R. .. .. ..', 'X... .... .... ....'],
];

// The entries are indices in alphaTab 1.8.1's standard GP percussion table.
const drums = { X: [8, 22], H: [8, 3], S: [0, 3], h: [3], o: [4], k: [8], s: [0], t: [10], l: [13] };

function notesFor(symbol, { root: [course, fret], chord: [first, low, mid, high] }, bass) {
  const root = [course, fret];
  const fifth = [course + 1, fret + 2];
  if (bass) return [{ R: root, F: fifth, O: [course + 2, fret + 2] }[symbol]];
  if (symbol === 'P') return [root, fifth];
  const top = [first + 2, high];
  return symbol === 'T' ? [top] : [[first, low], [first + 1, mid], top];
}

function addTrack(score, name, column, program, channel, tuning) {
  const track = new m.Track(), staff = new m.Staff();
  track.name = name;
  Object.assign(track.playbackInfo, { program, primaryChannel: channel, secondaryChannel: channel });
  if (tuning) staff.stringTuning = new m.Tuning(name, tuning, false);
  else staff.isPercussion = true;
  for (const row of bars) {
    const bar = new m.Bar(), voice = new m.Voice();
    const grid = row[column].replaceAll(' ', '');
    const unit = tuning ? 2 : 1;
    if (grid.length * unit !== 16) throw Error('Each sample bar must have four beats.');
    for (let i = 0; i < grid.length;) {
      const symbol = grid[i];
      let span = 1;
      while (grid[i + span] === '.') span++;
      // All holds are powers of two or dotted values.
      const ticks = span * unit;
      const dotted = ticks % 3 === 0;
      const beat = new m.Beat();
      beat.duration = (dotted ? 24 : 16) / ticks;
      if (!Number.isInteger(beat.duration)) throw Error('Unsupported note length in studio sample.');
      beat.dots = dotted ? 1 : 0;
      beat.dynamics = i === 0 ? m.DynamicValue.FF : (i * unit) % 4 === 0 ? m.DynamicValue.F : m.DynamicValue.MF;
      if (tuning) {
        beat.pickStroke = i % 2 ? m.PickStroke.Up : m.PickStroke.Down;
        for (const [string, fret] of notesFor(symbol, row[0], column === 2))
          beat.addNote(Object.assign(new m.Note(), { string, fret }));
      } else {
        for (const percussionArticulation of drums[symbol])
          beat.addNote(Object.assign(new m.Note(), { percussionArticulation }));
      }
      voice.addBeat(beat);
      i += span;
    }
    bar.addVoice(voice);
    staff.addBar(bar);
  }
  track.addStaff(staff);
  score.addTrack(track);
}

export function makeStudioSample() {
  // Repeated builds in one Node process should assign the same GP object IDs.
  m.Score.resetIds();
  const score = new m.Score(), settings = new alpha.Settings();
  score.title = 'Side Street';
  for (let i = 0; i < bars.length; i++) score.addMasterBar(new m.MasterBar());
  score.masterBars[0].tempoAutomations.push(m.Automation.buildTempoAutomation(false, 0, bpm, 2));
  addTrack(score, 'Guitar', 1, 27, 0, [64, 59, 55, 50, 45, 40]);
  addTrack(score, 'Bass', 2, 34, 1, [43, 38, 33, 28]);
  addTrack(score, 'Drums', 3, 0, 9);
  score.finish(settings);
  const tab = new alpha.exporter.Gp7Exporter().export(score, settings);
  return { title: score.title, tab, audio: render(score) };
}

const tau = 2 * Math.PI;
function render(score) {
  const mix = new Float32Array(Math.round((lead + bars.length * 16 * step) * rate));
  let seed = 17;
  const noise = () => ((seed = (1664525 * seed + 1013904223) >>> 0) / 2147483648 - 1);

  function pluck(start, key, length, gain, bass) {
    const omega = tau * 440 * 2 ** ((key - 69) / 12);
    const sustain = bass ? 2.2 : 3.4;
    for (let i = 0; i < length * rate; i++) {
      const t = i / rate;
      const attack = Math.min(1, t * 700, (length - t) * 65);
      const phase = omega * (t + 0.00016 * (1 - Math.exp(-60 * t)));
      const bright = Math.exp(-9 * t);
      const body = Math.sin(phase) + 0.55 * Math.sin(phase * 2) + 0.3 * Math.sin(phase * 3);
      const bite = (Math.sin(phase * 4) + 0.6 * Math.sin(phase * 6) + 0.4 * Math.sin(phase * 9)) * bright;
      const pick = 0.26 * noise() * Math.exp(-185 * t);
      const tone = Math.tanh((bass ? 1 : 1.65) * (body + (bass ? 0.18 : 0.48) * bite + pick));
      mix[start + i] += gain * attack * Math.exp(-sustain * t) * tone;
    }
  }

  function hit(start, id, gain) {
    const cymbal = id === 3 || id === 4 || id === 22;
    const decay = id === 22 ? 0.33 : id === 4 ? 0.11 : 0.024;
    const length = cymbal ? decay * 6 : 0.55;
    let last = 0;
    for (let i = 0; i < rate * length; i++) {
      const t = i / rate;
      const air = noise();
      const high = air - last;
      last = air;
      let sample;
      if (cymbal) {
        const ring = Math.sin(tau * 5243 * t) + Math.sin(tau * 7411 * t);
        sample = (0.095 * high + 0.014 * ring) * Math.exp(-t / decay);
      } else if (id === 8) {
        const head = Math.sin(tau * (53 * t + 1.87 * (1 - Math.exp(-72 * t))));
        sample = 0.92 * head * Math.exp(-13 * t) + 0.35 * air * Math.exp(-240 * t);
      } else {
        const snare = id === 0;
        const frequency = snare ? 187 : id === 10 ? 156 : 100;
        const head = Math.sin(tau * (frequency * t + 0.72 * (1 - Math.exp(-57 * t))));
        sample = 0.55 * head * Math.exp(-(snare ? 22 : 13) * t)
          + (snare ? 0.52 : 0.26) * air * Math.exp(-(snare ? 19 : 80) * t);
      }
      mix[start + i] += gain * sample;
    }
  }

  for (const track of score.tracks) {
    const staff = track.staves[0];
    const bass = staff.tuning.length === 4;
    for (const bar of staff.bars) {
      let time = lead + bar.index * 16 * step;
      for (const beat of bar.voices[0].beats) {
        const length = 16 * step * (beat.dots ? 1.5 : 1) / beat.duration;
        const gain = beat.dynamics === m.DynamicValue.FF ? 1 : beat.dynamics === m.DynamicValue.F ? 0.91 : 0.73;
        const notes = beat.pickStroke === m.PickStroke.Up ? [...beat.notes].reverse() : beat.notes;
        if (staff.isPercussion) {
          for (const note of notes) hit(Math.round(time * rate), note.percussionArticulation, gain);
        } else {
          for (const [j, note] of notes.entries()) {
            const delay = 0.006 * j;
            pluck(Math.round((time + delay) * rate), note.realValue, length - delay,
              gain * (bass ? 0.35 : 0.32 / Math.sqrt(notes.length)), bass);
          }
        }
        time += length;
      }
    }
  }
  return wav(mix);
}

function wav(mix) {
  const audio = Buffer.alloc(44 + 2 * mix.length);
  audio.write('RIFF');
  audio.writeUInt32LE(audio.length - 8, 4);
  audio.write('WAVEfmt ', 8);
  audio.writeUInt32LE(16, 16);
  audio.writeUInt16LE(1, 20);
  audio.writeUInt16LE(1, 22);
  audio.writeUInt32LE(rate, 24);
  audio.writeUInt32LE(2 * rate, 28);
  audio.writeUInt16LE(2, 32);
  audio.writeUInt16LE(16, 34);
  audio.write('data', 36);
  audio.writeUInt32LE(mix.length * 2, 40);
  // Short early reflections and gentle saturation leave room for the kick.
  for (let i = 0; i < mix.length; i++) {
    const room = 0.115 * (mix[i - 1024] ?? 0) + 0.08 * (mix[i - 1696] ?? 0);
    const fade = Math.min(1, (mix.length - 1 - i) / (0.05 * rate));
    audio.writeInt16LE(Math.round(31000 * fade * Math.tanh(1.4 * (mix[i] + room))), 44 + 2 * i);
  }
  return audio;
}
