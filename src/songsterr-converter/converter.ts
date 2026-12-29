// Adapted from Songsterr Downloader (https://github.com/Metaphysics0/songsterr-downloader,
// commit d74a6d705419391502e4a1ca6c16e38473c77ad0), Copyright 2026 Ryan Roberts, MIT License.
// Extended with exact 1/128 and 1/256 duration mapping for drum grace notes and rolls,
// omitting unused GP7 export patches.

import * as alphaTab from '@coderline/alphatab';
import type {
  ConversionWarning,
  SongsterrRevisionAutomationTempoPoint,
  SongsterrRevisionBeatPayload,
  SongsterrRevisionNotePayload,
  SongsterrRevisionTrackPayload,
  SongsterrRevisionVoicePayload,
  SongsterrStateMetaCurrent,
  SongsterrStateMetaCurrentTrack,
} from './types';

export interface DurationMappingResult {
  duration: alphaTab.model.Duration;
  dots: number;
  isApproximate: boolean;
}

const baseDurations: alphaTab.model.Duration[] = [
  alphaTab.model.Duration.Whole,
  alphaTab.model.Duration.Half,
  alphaTab.model.Duration.Quarter,
  alphaTab.model.Duration.Eighth,
  alphaTab.model.Duration.Sixteenth,
  alphaTab.model.Duration.ThirtySecond,
  alphaTab.model.Duration.SixtyFourth,
];

export function mapSongsterrDuration(duration: [number, number] | undefined): DurationMappingResult {
  if (!duration) {
    return { duration: alphaTab.model.Duration.Quarter, dots: 0, isApproximate: true };
  }
  const [numerator, denominator] = duration;
  if (!numerator || !denominator) {
    return { duration: alphaTab.model.Duration.Quarter, dots: 0, isApproximate: true };
  }
  const targetValue = numerator / denominator;
  for (const base of [alphaTab.model.Duration.OneHundredTwentyEighth, alphaTab.model.Duration.TwoHundredFiftySixth]) {
    for (const [dots, factor] of [1, 1.5, 1.75].entries()) {
      if (targetValue === factor / Number(base)) {
        return { duration: base, dots, isApproximate: false };
      }
    }
  }
  let bestDuration = alphaTab.model.Duration.Quarter;
  let bestDots = 0;
  let bestDelta = Number.POSITIVE_INFINITY;
  for (const candidateDuration of baseDurations) {
    const baseValue = 1 / Number(candidateDuration);
    for (const dots of [0, 1, 2]) {
      const dottedValue = baseValue + (dots >= 1 ? baseValue / 2 : 0) + (dots >= 2 ? baseValue / 4 : 0);
      const delta = Math.abs(dottedValue - targetValue);
      if (delta < bestDelta) {
        bestDelta = delta;
        bestDuration = candidateDuration;
        bestDots = dots;
      }
    }
  }
  return { duration: bestDuration, dots: bestDots, isApproximate: bestDelta > 0.000001 };
}

function mapSongsterrInstrumentToPlayback(instrumentId: number | undefined) {
  if (instrumentId === 1024) {
    return { program: 0, isPercussion: true, primaryChannel: 9, secondaryChannel: 9 };
  }
  const normalizedProgram = typeof instrumentId === 'number' ? Math.min(Math.max(instrumentId, 0), 127) : 24;
  return { program: normalizedProgram, isPercussion: false };
}

export interface SongsterrRevisionTrackInput {
  trackMeta: SongsterrStateMetaCurrentTrack;
  revision: SongsterrRevisionTrackPayload;
}

interface SongsterrToMidiInput {
  meta: SongsterrStateMetaCurrent;
  revisions: SongsterrRevisionTrackInput[];
}

interface MidiExportOptions {
  separateTracks?: boolean;
}

export interface SongsterrToAlphaTabOutput {
  data: Uint8Array;
  warnings: ConversionWarning[];
}

const MAX_WARNINGS = 200;

const velocityToDynamicMap: Record<string, alphaTab.model.DynamicValue> = {
  ppp: alphaTab.model.DynamicValue.PPP,
  pp: alphaTab.model.DynamicValue.PP,
  p: alphaTab.model.DynamicValue.P,
  mp: alphaTab.model.DynamicValue.MP,
  mf: alphaTab.model.DynamicValue.MF,
  f: alphaTab.model.DynamicValue.F,
  ff: alphaTab.model.DynamicValue.FF,
  fff: alphaTab.model.DynamicValue.FFF,
};

const harmonicTypeMap: Record<string, alphaTab.model.HarmonicType> = {
  natural: alphaTab.model.HarmonicType.Natural,
  artificial: alphaTab.model.HarmonicType.Artificial,
  pinch: alphaTab.model.HarmonicType.Pinch,
  tap: alphaTab.model.HarmonicType.Tap,
  semi: alphaTab.model.HarmonicType.Semi,
  feedback: alphaTab.model.HarmonicType.Feedback,
};

function getTupletRatio(tuplet: number): [number, number] {
  switch (tuplet) {
    case 3: return [3, 2];
    case 5: return [5, 4];
    case 6: return [6, 4];
    case 7: return [7, 4];
    case 9: return [9, 8];
    case 10: return [10, 8];
    case 12: return [12, 8];
    default:
      if (tuplet > 1) return [tuplet, Math.pow(2, Math.floor(Math.log2(tuplet)))];
      return [1, 1];
  }
}

function buildPercussionIndexMap(): Map<number, number> {
  const score = new alphaTab.model.Score();
  score.addMasterBar(new alphaTab.model.MasterBar());
  const track = new alphaTab.model.Track();
  track.playbackInfo.primaryChannel = 9;
  track.playbackInfo.secondaryChannel = 9;
  const staff = new alphaTab.model.Staff();
  staff.isPercussion = true;
  track.addStaff(staff);
  const bar = new alphaTab.model.Bar();
  const voice = new alphaTab.model.Voice();
  const beat = new alphaTab.model.Beat();
  beat.isEmpty = true;
  voice.addBeat(beat);
  bar.addVoice(voice);
  staff.addBar(bar);
  score.addTrack(track);

  const settings = new alphaTab.Settings();
  score.finish(settings);
  const data = new alphaTab.exporter.Gp7Exporter().export(score, settings);
  const reimported = alphaTab.importer.ScoreLoader.loadScoreFromBytes(data, settings);

  const map = new Map<number, number>();
  for (const [i, articulation] of reimported.tracks[0].percussionArticulations.entries()) {
    if (!map.has(articulation.id)) map.set(articulation.id, i);
  }
  return map;
}

let percussionIndexMap: Map<number, number> | null = null;

function ensurePercussionIndexMap(): Map<number, number> {
  if (!percussionIndexMap) percussionIndexMap = buildPercussionIndexMap();
  return percussionIndexMap;
}

function getPercussionArticulationIndex(midiNote: number): number {
  return ensurePercussionIndexMap().get(midiNote) ?? midiNote;
}

function encodeVariableLengthQuantity(value: number): number[] {
  const bytes = [value & 0x7f];
  let remaining = value >> 7;
  while (remaining > 0) {
    bytes.unshift((remaining & 0x7f) | 0x80);
    remaining >>= 7;
  }
  return bytes;
}

function addTrackNamesToMidi(midiData: Uint8Array, trackNames: string[]): Uint8Array {
  const bytes = Array.from(midiData);
  let offset = 14;
  for (let trackIndex = 0; trackIndex < trackNames.length; trackIndex++) {
    if (offset + 8 > bytes.length) break;
    const chunkId = String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);
    if (chunkId !== 'MTrk') throw new Error(`Unexpected MIDI chunk ${chunkId} at offset ${offset}`);
    const length = (bytes[offset + 4] << 24) | (bytes[offset + 5] << 16) | (bytes[offset + 6] << 8) | bytes[offset + 7];
    const trackDataStart = offset + 8;
    const trackDataEnd = trackDataStart + length;
    const trackName = trackNames[trackIndex] || `Track ${trackIndex + 1}`;
    const trackNameBytes = Array.from(new TextEncoder().encode(trackName));
    const metaEvent = [0x00, 0xff, 0x03, ...encodeVariableLengthQuantity(trackNameBytes.length), ...trackNameBytes];
    bytes.splice(trackDataStart, 0, ...metaEvent);
    const newLength = length + metaEvent.length;
    bytes[offset + 4] = (newLength >> 24) & 0xff;
    bytes[offset + 5] = (newLength >> 16) & 0xff;
    bytes[offset + 6] = (newLength >> 8) & 0xff;
    bytes[offset + 7] = newLength & 0xff;
    offset = trackDataEnd + metaEvent.length;
  }
  return Uint8Array.from(bytes);
}

export class SongsterrToAlphaTabConverter {
  toMidi(input: SongsterrToMidiInput, options: MidiExportOptions = {}): SongsterrToAlphaTabOutput {
    const { score, settings, warnings } = this.buildScore(input);
    score.finish(settings);

    const midiFile = new alphaTab.midi.MidiFile();
    midiFile.format = options.separateTracks
      ? alphaTab.midi.MidiFileFormat.MultiTrack
      : alphaTab.midi.MidiFileFormat.SingleTrackMultiChannel;
    const handler = new alphaTab.midi.AlphaSynthMidiFileHandler(midiFile, true);
    new alphaTab.midi.MidiFileGenerator(score, settings, handler).generate();
    let data = midiFile.toBinary();

    if (options.separateTracks) {
      const trackNames = score.tracks.map((track, index) => {
        const candidate = track.name?.trim() || track.shortName?.trim();
        return candidate || `Track ${index + 1}`;
      });
      data = addTrackNamesToMidi(data, trackNames);
    }

    return { data, warnings };
  }

  private buildScore({ meta, revisions }: SongsterrToMidiInput) {
    const warnings: ConversionWarning[] = [];
    ensurePercussionIndexMap();

    const score = new alphaTab.model.Score();
    score.title = meta.title;
    score.artist = meta.artist;
    score.tab = 'Songsterr Downloader';

    const masterTrack = revisions.length === 0 ? null : revisions.reduce((longest, current) =>
      (current.revision?.measures?.length || 0) > (longest.revision?.measures?.length || 0) ? current : longest,
    ).revision;
    const masterBarCount = Math.max(1, revisions.reduce((max, entry) => Math.max(max, entry.revision?.measures?.length || 0), 0));

    this.buildMasterBars({ score, masterTrack, masterBarCount, warnings });

    let nextChannel = 0;
    for (const entry of revisions) {
      const instrumentId = entry.trackMeta.instrumentId ?? entry.revision.instrumentId;
      const isPercussion = instrumentId === 1024 || !!entry.trackMeta.isDrums;
      let channel: number;
      if (isPercussion) {
        channel = 9;
      } else {
        if (nextChannel === 9) nextChannel++;
        channel = nextChannel++;
      }
      this.buildTrack({ score, entry, masterBarCount, warnings, channel });
    }

    const settings = new alphaTab.Settings();
    score.finish(settings);
    return { score, settings, warnings };
  }

  private buildMasterBars({
    score,
    masterTrack,
    masterBarCount,
    warnings,
  }: {
    score: alphaTab.model.Score;
    masterTrack: SongsterrRevisionTrackPayload | null;
    masterBarCount: number;
    warnings: ConversionWarning[];
  }): void {
    let timeSignatureNumerator = 4;
    let timeSignatureDenominator = 4;

    for (let index = 0; index < masterBarCount; index++) {
      const measure = masterTrack?.measures?.[index];
      if (Array.isArray(measure?.signature) && measure.signature.length === 2 && measure.signature[0] && measure.signature[1]) {
        [timeSignatureNumerator, timeSignatureDenominator] = measure.signature;
      }

      const masterBar = new alphaTab.model.MasterBar();
      masterBar.timeSignatureNumerator = timeSignatureNumerator;
      masterBar.timeSignatureDenominator = timeSignatureDenominator;

      if (measure?.marker) {
        const section = new alphaTab.model.Section();
        const markerText = typeof measure.marker === 'string' ? measure.marker : measure.marker?.text || '';
        section.marker = markerText;
        section.text = markerText;
        masterBar.section = section;
      }

      if (measure?.repeatStart) masterBar.isRepeatStart = true;

      const repeatCount = typeof measure?.repeat === 'number' ? measure.repeat
        : typeof measure?.repeatCount === 'number' ? measure.repeatCount : 0;
      if (repeatCount > 0) masterBar.repeatCount = repeatCount;

      const alternateEnding = measure?.alternateEnding;
      let alternateMask = 0;
      if (Array.isArray(alternateEnding)) {
        for (const n of alternateEnding) {
          if (typeof n === 'number' && n >= 1 && n <= 8) alternateMask |= 1 << (n - 1);
        }
      } else if (typeof alternateEnding === 'number' && alternateEnding > 0) {
        alternateMask = alternateEnding;
      }
      if (alternateMask) masterBar.alternateEndings = alternateMask;

      if (measure?.doubleBarline) masterBar.isDoubleBar = true;

      score.addMasterBar(masterBar);
    }

    const tempoPoints = Array.isArray(masterTrack?.automations?.tempo) ? masterTrack.automations.tempo : [];
    this.applyTempoAutomations(score, tempoPoints, warnings);
  }

  private buildTrack({
    score,
    entry,
    masterBarCount,
    warnings,
    channel,
  }: {
    score: alphaTab.model.Score;
    entry: SongsterrRevisionTrackInput;
    masterBarCount: number;
    warnings: ConversionWarning[];
    channel: number;
  }): void {
    const { trackMeta, revision } = entry;
    const playbackMapping = mapSongsterrInstrumentToPlayback(trackMeta.instrumentId ?? revision.instrumentId);

    const track = new alphaTab.model.Track();
    track.name = trackMeta.title || trackMeta.name || revision.name || 'Track';
    track.shortName = track.name.slice(0, 20);
    track.playbackInfo.program = playbackMapping.program;
    track.playbackInfo.primaryChannel = channel;
    track.playbackInfo.secondaryChannel = channel;

    const staff = new alphaTab.model.Staff();
    const tuning = revision.tuning || trackMeta.tuning;
    if (Array.isArray(tuning) && tuning.length > 0) {
      staff.stringTuning = new alphaTab.model.Tuning('Custom', tuning, false);
    }
    const isPercussion = playbackMapping.isPercussion || !!trackMeta.isDrums;
    staff.isPercussion = isPercussion;
    const numStrings = Array.isArray(tuning) ? tuning.length : 6;

    let maxVoiceCount = 1;
    for (let i = 0; i < masterBarCount; i++) {
      maxVoiceCount = Math.max(maxVoiceCount, revision.measures?.[i]?.voices?.length || 0);
    }

    for (let measureIndex = 0; measureIndex < masterBarCount; measureIndex++) {
      const bar = new alphaTab.model.Bar();
      const measure = revision.measures?.[measureIndex];
      const voiceCount = measure?.voices?.length || 0;

      if (voiceCount === 0) {
        const voice = new alphaTab.model.Voice();
        this.fillWithRestBeats(voice, score.masterBars[measureIndex]);
        bar.addVoice(voice);
      } else {
        for (let voiceIndex = 0; voiceIndex < voiceCount; voiceIndex++) {
          const voice = new alphaTab.model.Voice();
          this.fillVoice({
            voice,
            sourceVoice: measure!.voices![voiceIndex],
            masterBar: score.masterBars[measureIndex],
            warnings,
            locationPrefix: `track:${trackMeta.partId}|measure:${measureIndex}|voice:${voiceIndex}`,
            isPercussion,
            numStrings,
          });
          bar.addVoice(voice);
        }
      }

      for (let v = bar.voices.length; v < maxVoiceCount; v++) {
        const restVoice = new alphaTab.model.Voice();
        this.fillWithRestBeats(restVoice, score.masterBars[measureIndex]);
        bar.addVoice(restVoice);
      }

      staff.addBar(bar);
    }

    track.addStaff(staff);
    score.addTrack(track);
  }

  private fillVoice({
    voice,
    sourceVoice,
    masterBar,
    warnings,
    locationPrefix,
    isPercussion,
    numStrings,
  }: {
    voice: alphaTab.model.Voice;
    sourceVoice: SongsterrRevisionVoicePayload | undefined;
    masterBar: alphaTab.model.MasterBar;
    warnings: ConversionWarning[];
    locationPrefix: string;
    isPercussion: boolean;
    numStrings: number;
  }): void {
    const beats = sourceVoice?.beats || [];
    if (beats.length === 0 || sourceVoice?.rest) {
      this.fillWithRestBeats(voice, masterBar);
      return;
    }
    for (let beatIndex = 0; beatIndex < beats.length; beatIndex++) {
      voice.addBeat(this.mapBeat(beats[beatIndex], warnings, `${locationPrefix}|beat:${beatIndex}`, isPercussion, numStrings));
    }
    if (voice.beats.length === 0) this.fillWithRestBeats(voice, masterBar);
  }

  private mapBeat(
    beatData: SongsterrRevisionBeatPayload,
    warnings: ConversionWarning[],
    location: string,
    isPercussion: boolean,
    numStrings: number,
  ): alphaTab.model.Beat {
    const beat = new alphaTab.model.Beat();
    if (beatData.rest) beat.isEmpty = true;

    const mappedDuration = mapSongsterrDuration(beatData.duration);
    beat.duration = mappedDuration.duration;
    beat.dots = beatData.dots ?? mappedDuration.dots;
    const rawText = beatData.text;
    const textStr = typeof rawText === 'string' ? rawText : rawText?.text;
    beat.text = textStr || null;

    if (mappedDuration.isApproximate && !beatData.tuplet) {
      this.pushWarning(warnings, {
        code: 'duration_approximated',
        message: `Approximated unsupported duration ${JSON.stringify(beatData.duration)}`,
        location,
      });
    }

    if (typeof beatData.graceNote === 'string') {
      const gn = beatData.graceNote.toLowerCase();
      if (gn === 'beforebeat') beat.graceType = alphaTab.model.GraceType.BeforeBeat;
      else if (gn === 'onbeat') beat.graceType = alphaTab.model.GraceType.OnBeat;
    }

    if (typeof beatData.tuplet === 'number' && beatData.tuplet > 1) {
      const [num, den] = getTupletRatio(beatData.tuplet);
      beat.tupletNumerator = num;
      beat.tupletDenominator = den;
      if (typeof beatData.type === 'number' && beatData.type > 0) {
        const baseDuration = mapSongsterrDuration([1, beatData.type]);
        beat.duration = baseDuration.duration;
        beat.dots = beatData.dots ?? 0;
      }
    }

    if (typeof beatData.velocity === 'string') {
      const mappedDynamic = velocityToDynamicMap[beatData.velocity.toLowerCase()];
      if (typeof mappedDynamic === 'number') beat.dynamics = mappedDynamic;
      else this.pushWarning(warnings, { code: 'velocity_unknown', message: `Unsupported beat velocity "${beatData.velocity}"`, location });
    }

    if (typeof beatData.pickStroke === 'string') {
      const ps = beatData.pickStroke.toLowerCase();
      if (ps === 'down') beat.pickStroke = alphaTab.model.PickStroke.Down;
      else if (ps === 'up') beat.pickStroke = alphaTab.model.PickStroke.Up;
    }

    if (beatData.wideVibrato || beatData.vibratoWithTremoloBar) beat.vibrato = alphaTab.model.VibratoType.Wide;
    else if (beatData.vibrato) beat.vibrato = alphaTab.model.VibratoType.Slight;

    for (const [noteIndex, noteData] of (beatData.notes || []).entries()) {
      if (noteData.rest) continue;
      beat.addNote(this.mapNote(noteData, beatData, warnings, `${location}|note:${noteIndex}`, isPercussion, numStrings));
    }

    return beat;
  }

  private mapNote(
    noteData: SongsterrRevisionNotePayload,
    beatData: SongsterrRevisionBeatPayload,
    warnings: ConversionWarning[],
    location: string,
    isPercussion: boolean,
    numStrings: number,
  ): alphaTab.model.Note {
    const note = new alphaTab.model.Note();
    note.string = isPercussion ? -1 : numStrings - (noteData.string ?? 0);
    note.fret = noteData.fret ?? 0;
    if (isPercussion) note.percussionArticulation = getPercussionArticulationIndex(noteData.fret ?? 0);
    if (noteData.tie) note.isTieDestination = true;
    if (noteData.dead) note.isDead = true;
    if (noteData.ghost) note.isGhost = true;
    if (noteData.hp) note.isHammerPullOrigin = true;
    if (noteData.staccato) note.isStaccato = true;
    if (noteData.accentuated) note.accentuated = alphaTab.model.AccentuationType.Normal;
    if (beatData.palmMute) note.isPalmMute = true;
    if (noteData.wideVibrato) note.vibrato = alphaTab.model.VibratoType.Wide;
    else if (noteData.vibrato) note.vibrato = alphaTab.model.VibratoType.Slight;
    if (typeof noteData.slide === 'string') this.mapSlide(note, noteData.slide, warnings, location);
    if (typeof noteData.harmonic === 'string') this.mapHarmonic(note, noteData, warnings, location);
    if (noteData.bend?.points?.length) this.mapBend(note, noteData.bend);
    return note;
  }

  private mapSlide(note: alphaTab.model.Note, slide: string, warnings: ConversionWarning[], location: string): void {
    const s = slide.toLowerCase();
    if (s === 'shift') note.slideOutType = alphaTab.model.SlideOutType.Shift;
    else if (s === 'legato') note.slideOutType = alphaTab.model.SlideOutType.Legato;
    else if (s === 'into_from_below' || s === 'below') note.slideInType = alphaTab.model.SlideInType.IntoFromBelow;
    else if (s === 'into_from_above') note.slideInType = alphaTab.model.SlideInType.IntoFromAbove;
    else if (s === 'out_up') note.slideOutType = alphaTab.model.SlideOutType.OutUp;
    else if (s === 'out_down' || s === 'downwards') note.slideOutType = alphaTab.model.SlideOutType.OutDown;
    else this.pushWarning(warnings, { code: 'slide_unsupported', message: `Unsupported slide effect "${slide}"`, location });
  }

  private mapHarmonic(note: alphaTab.model.Note, noteData: SongsterrRevisionNotePayload, warnings: ConversionWarning[], location: string): void {
    const mappedType = harmonicTypeMap[noteData.harmonic!.toLowerCase()];
    if (typeof mappedType === 'number') {
      note.harmonicType = mappedType;
      if (typeof noteData.harmonicFret === 'number') note.harmonicValue = noteData.harmonicFret;
    } else {
      this.pushWarning(warnings, { code: 'harmonic_unsupported', message: `Unsupported harmonic type "${noteData.harmonic}"`, location });
    }
  }

  private mapBend(note: alphaTab.model.Note, bend: { tone: number; points: { position: number; tone: number }[] }): void {
    const points = bend.points;
    if (!points?.length) return;
    const toAlphaTabValue = (tone: number) => Math.round(tone / 25);
    const firstTone = points[0].tone;
    if (firstTone > 0) {
      const firstVal = toAlphaTabValue(firstTone);
      const lastPoint = points[points.length - 1];
      const destVal = toAlphaTabValue(lastPoint.tone);
      const maxTone = Math.max(...points.map((p) => p.tone));
      if (maxTone > firstTone) {
        note.bendType = alphaTab.model.BendType.PrebendBend;
        note.addBendPoint(new alphaTab.model.BendPoint(0, firstVal));
        note.addBendPoint(new alphaTab.model.BendPoint(60, toAlphaTabValue(maxTone)));
      } else if (lastPoint.tone < firstTone) {
        note.bendType = alphaTab.model.BendType.PrebendRelease;
        note.addBendPoint(new alphaTab.model.BendPoint(0, firstVal));
        note.addBendPoint(new alphaTab.model.BendPoint(60, destVal));
      } else {
        note.bendType = alphaTab.model.BendType.Prebend;
        note.addBendPoint(new alphaTab.model.BendPoint(0, firstVal));
        note.addBendPoint(new alphaTab.model.BendPoint(60, destVal));
      }
      return;
    }
    note.bendType = alphaTab.model.BendType.Custom;
    let pointsToUse = points;
    if (points.length > 4) {
      let maxTone = 0;
      let peakIdx = 0;
      for (let i = 0; i < points.length; i++) {
        if (points[i].tone >= maxTone) {
          maxTone = points[i].tone;
          peakIdx = i;
        }
      }
      pointsToUse = peakIdx === 0 || peakIdx === points.length - 1
        ? [points[0], points[points.length - 1]]
        : [points[0], points[peakIdx], points[points.length - 1]];
    }
    for (const point of pointsToUse) {
      note.addBendPoint(new alphaTab.model.BendPoint(Math.round(point.position), toAlphaTabValue(point.tone)));
    }
  }

  private fillWithRestBeats(voice: alphaTab.model.Voice, masterBar: alphaTab.model.MasterBar): void {
    const denominator = masterBar.timeSignatureDenominator || 4;
    const numerator = masterBar.timeSignatureNumerator || 4;
    const mappedDuration = mapSongsterrDuration([1, denominator]);
    for (let i = 0; i < numerator; i++) {
      const restBeat = new alphaTab.model.Beat();
      restBeat.isEmpty = true;
      restBeat.duration = mappedDuration.duration;
      restBeat.dots = mappedDuration.dots;
      voice.addBeat(restBeat);
    }
  }

  private applyTempoAutomations(score: alphaTab.model.Score, points: SongsterrRevisionAutomationTempoPoint[], warnings: ConversionWarning[]): void {
    for (const point of points) {
      const masterBar = score.masterBars[point.measure];
      if (!masterBar) {
        this.pushWarning(warnings, {
          code: 'tempo_measure_out_of_range',
          message: `Tempo automation references missing measure ${point.measure}`,
          location: `measure:${point.measure}`,
        });
        continue;
      }
      const ratioPosition = point.position > 0 ? Math.max(0, Math.min(1, point.position / (point.type || 4))) : 0;
      masterBar.tempoAutomations.push(alphaTab.model.Automation.buildTempoAutomation(false, ratioPosition, point.bpm, 2, true));
    }
  }

  private pushWarning(warnings: ConversionWarning[], warning: ConversionWarning): void {
    if (warnings.length < MAX_WARNINGS) warnings.push(warning);
  }
}
