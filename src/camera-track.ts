import type { SceneViewState } from './scene';
import { PRE_ROLL, songAtOutput } from './studio-time';
import { createTimelineGrid } from './timeline';
import type { PerformancePlan } from './types';

export const lenses = ['wide','hero','left','right','face','high','snare','fill','pedal','down','rear','front'] as const;
export const styles = ['live','cinematic','drums','fixed'] as const;
export type Lens = typeof lenses[number];
export type Style = typeof styles[number];
export interface Shot {
  start: number;
  lens: Lens;
  motion: number;
  /** Shift the center along the lens path, including for static shots. */
  offset?: number;
  manual: boolean;
  locked: boolean;
  from?: SceneViewState;
  to?: SceneViewState;
}
export interface CameraTrack {
  enabled: boolean;
  style: Style;
  strength: number;
  shots: Shot[];
}
export const minimumShot = .1;

/** A boundary belongs to both shots. The first and final edges are fixed. */
export function boundaryStart(shots: Shot[], end: number, i: number, proposed: number) {
  if (i <= 0 || i >= shots.length || shots[i-1].locked || shots[i].locked) return;
  const low = shots[i-1].start + minimumShot;
  const high = (shots[i+1]?.start ?? end) - minimumShot;
  const start = Math.min(high, Math.max(low, proposed));
  if (Math.abs(start - shots[i].start) > 1e-8) return start;
}

export function shotIndex(shots: Shot[], time: number) {
  let lo = 0, hi = shots.length;
  while (hi - lo > 1) {
    const mid = (lo + hi) >>> 1;
    if (shots[mid].start <= time) lo = mid;
    else hi = mid;
  }
  return lo;
}

// Keep the entire exposure (including the instrument) on the center frame's side.
export function shutterTime(track: CameraTrack | undefined, center: number, sample: number) {
  if (!track?.enabled) return sample;
  return shotIndex(track.shots, center) === shotIndex(track.shots, sample) ? sample : center;
}

type Cue = { time: number; priority: number; angles: Lens[]; resume?: number };
const rhythm: Lens[] = ['front','left','hero','right','down','rear'];
const details: Lens[] = ['high','fill','snare','rear','down'];

// Find runs in instrument time, so simultaneous chords cannot inflate a roll.
// The grid handles partial bars at meter changes and all MIDI tempo anchors.
function phrases(plan: PerformancePlan, style: Style) {
  const cues: Cue[] = [];
  const first = plan.hits[0].time;
  if (first > 6) cues.push({time:first/2, priority:10, angles:['face'], resume:first});
  const bars = createTimelineGrid(plan, 0, undefined, 8192).filter(m => m.major);
  for (const mark of bars) {
    if (songAtOutput(mark.outputTime) < first) continue;
    cues.push({ time: songAtOutput(mark.outputTime), priority: (mark.bar ?? 1) % 4 === 1 ? 3 : 1,
      angles: style === 'drums' ? details : rhythm });
  }
  const runs = new Map<string, number[]>();
  let previous = first, anchor = 0;
  for (const hit of plan.hits) {
    const { time, tick, instrument, velocity } = hit;
    const map = plan.tempoMap;
    while (map && map[anchor + 1]?.tick <= tick) anchor++;
    const beat = (map?.[anchor]?.microsecondsPerQuarter ?? 500000) / 1e6;
    if (time - previous > Math.max(2.4, beat * 5)) {
      const start = previous + .45;
      // Skip bar cuts through an instrumental break.
      cues.push({ time: start, priority: 10, angles: ['face'], resume:time });
      cues.push({ time, priority: 6, angles: ['front','hero'] });
    }
    previous = time;
    if (instrument === 'crash' && velocity >= 88) {
      cues.push({ time: time - .07, priority: 4 + velocity / 127, angles: ['hero','down','front','right','left'] });
    }
    const kind = instrument.startsWith('tom') ? 'tom' : instrument;
    if (!['tom','snare','kick'].includes(kind)) continue;
    let run = runs.get(kind) ?? [];
    const gap = time - (run.at(-1) ?? -Infinity);
    if (gap < .025 && kind !== 'tom') continue;
    if (gap > Math.min(.52, Math.max(.15, beat * (kind === 'kick' ? 1.04 : kind === 'snare' ? .51 : .76)))) run = [];
    run.push(time);
    runs.set(kind, run);
    const fastKick = run.length >= 3 && run[2]-run[0] < beat*1.55;
    if (run.length !== (kind === 'tom' ? 2 : kind === 'snare' ? 4 : fastKick ? 3 : 5)) continue;
    const angles: Lens[] = kind === 'tom' ? ['fill','high','rear'] : kind === 'snare' ? ['snare'] : ['pedal'];
    cues.push({ time: run[0] - Math.min(.32, beat * .55), priority: kind === 'tom' ? 9 : kind === 'snare' ? 8 : 7, angles });
  }
  return cues.sort((a,b) => a.time - b.time || b.priority - a.priority);
}

export function direct(plan: PerformancePlan, style: Style, strength: number, random?: () => number): Shot[] {
  const shots: Shot[] = [];
  const add = (start: number, lens: Lens, closing = false) => {
    const travel = style === 'fixed' ? 0 : strength * (style === 'cinematic' ? 1.5 : 1);
    shots.push({ start, lens, motion: !travel ? 0 : (closing || shots.length % 2 ? 1 : -1) * travel, manual:false, locked:false });
  };
  add(-PRE_ROLL, 'wide');
  if (style === 'fixed' || plan.duration < 4 || !plan.hits.length) return shots;
  const pace = (style === 'cinematic' ? 5 : style === 'drums' ? 2.8 : 3.5) * (1.45 - .7 * strength);
  const hold = Math.min(2.3, pace * .52);
  const ending = Math.min(plan.duration - 1, Math.max(plan.duration - pace, plan.hits.at(-1)!.time - .2));
  const cues = phrases(plan, style);
  let cursor = 0, lastDetail = -Infinity, resume = 0;
  while (cursor < cues.length) {
    const last = shots.at(-1)!;
    const cue = cues[cursor++];
    const gap = cue.time - last.start;
    if (cue.time > ending - hold) break;
    if (gap < hold || (cue.priority < 4 && gap < pace * (cue.priority === 3 ? .7 : .92))) continue;
    if (cue.time < resume && cue.priority < 6) continue;
    if (cue.priority >= 4 && cue.priority < 6 && gap < pace*.73) continue;
    if (cue.priority >= 7 && cue.priority < 10 && cue.time - lastDetail < pace * 1.4) continue;
    // Reserve room for an upcoming fill instead of cutting just before its lead-in.
    let skip = false;
    for (let j = cursor; j < cues.length && cues[j].time < cue.time + hold; j++) {
      if (cues[j].priority > cue.priority && cues[j].time <= ending - hold) { skip = true; break; }
    }
    // Dense repeating accents must not veto the bar grid indefinitely.
    if (skip && gap < pace * 2.4) continue;
    const recent = shots.slice(-5).map(s => s.lens);
    const options = cue.angles.filter(l => !recent.slice(-2).includes(l))
      .sort((a,b) => recent.lastIndexOf(a)-recent.lastIndexOf(b));
    if (!options.length) continue;
    const lens = random && options.length > 1 && random() < .35
      ? options[1 + Math.floor(random() * (options.length-1))] : options[0];
    add(cue.time, lens);
    resume = cue.resume ?? 0;
    if (cue.priority >= 7) lastDetail = cue.time;
  }
  if (shots.length > 1) add(ending, 'wide', true);
  return shots;
}

// Only locks protect intervals. Read the end from the unfiltered track so
// discarding an unlocked neighbor never extends a lock. Resume the active shot
// even if the new preset contains a single shot covering the whole song.
export function regenerate(generated: Shot[], old: Shot[]) {
  const result: Shot[] = [];
  let start = -PRE_ROLL;
  const fill = (end:number) => {
    if (start >= end) return;
    const first = shotIndex(generated,start);
    result.push({...generated[first],start});
    for (let j = first+1; j < generated.length && generated[j].start < end-.5; j++) {
      if (generated[j].start >= start+.5) result.push(generated[j]);
    }
  };
  for (const [i, shot] of old.entries()) {
    if (!shot.locked) continue;
    fill(shot.start);
    result.push(shot);
    start = old[i+1]?.start ?? Infinity;
  }
  fill(Infinity);
  return result;
}

// Sample once per explicit Regenerate action. Playback, export, project loading
// and redo all evaluate the stored shots without reading a random source.
export function newTake(plan: PerformancePlan, track: CameraTrack, random = Math.random) {
  const generated = direct(plan,track.style,track.strength,random);
  const shots = regenerate(generated,track.shots);
  for (const shot of shots) {
    if (shot.locked) continue;
    const previous = track.shots[shotIndex(track.shots,shot.start)];
    const prior = previous.offset ?? 0;
    let offset = (random() < .5 ? -1 : 1) * (.10 + random() * .18);
    if (Math.abs(offset - prior) < .10) offset = -offset;
    shot.offset = offset;
    // Both ends must stay within the framing solver's tested [-.75,.75] path.
    const travel = Math.min(Math.abs(shot.motion), 1.5 - 2*Math.abs(offset));
    if (travel) shot.motion = Math.sign(shot.motion) * (random() < .25 ? -travel : travel);
  }
  return shots;
}
