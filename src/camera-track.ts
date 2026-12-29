import type { SceneViewState } from './scene';
import { PRE_ROLL, songAtOutput } from './studio-time';
import { createTimelineGrid } from './timeline';
import type { KitPiece, PerformancePlan } from './types';

export const lenses = ['wide','hero','left','right','face','high','snare','fill','pedal','down','rear','front','crashFocus'] as const;
export const styles = ['live','cinematic','drums','fixed'] as const;
export type Lens = typeof lenses[number];
export type Style = typeof styles[number];
export const crashes = ['crash','crashRight'] as const;
export const crashAngles = ['profile','raised','low','across','close'] as const;
type CrashAngle = typeof crashAngles[number];
export interface CrashFocus {
  piece: typeof crashes[number];
  angle?: CrashAngle;
  /** Absolute song seconds. Splitting a shot must not restart the pull. */
  at: number;
  duration: number;
  blur: number;
}

// Resolve against the current plan, never against a previously fitted kit.
// Old projects and markers moved away from a strike still use the bell.
export function crashTarget(plan:PerformancePlan | null | undefined, piece:KitPiece, focus:CrashFocus) {
  if (!plan || !focus.angle) return piece.position;
  const hits = plan.hits;
  const tolerance = .0005; // Marker input rounds to milliseconds.
  let lo = 0, hi = hits.length;
  while (lo < hi) {
    const mid = (lo+hi) >>> 1;
    if (hits[mid].time < focus.at-tolerance) lo = mid+1;
    else hi = mid;
  }
  for (let i=lo; i<hits.length && hits[i].time <= focus.at+tolerance; i++) {
    const h = hits[i];
    if (h.instrument === 'crash' && h.limb !== null && (h.pieceId ?? 'crash') === piece.id && h.target)
      return h.target;
  }
  return piece.position;
}

export interface Shot {
  start: number;
  lens: Lens;
  motion: number;
  /** Shift the center along the lens path, including for static shots. */
  offset?: number;
  manual: boolean;
  locked: boolean;
  focus?: CrashFocus;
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

export function focusForShot(plan: PerformancePlan, start: number, end: number, playhead: number): CrashFocus {
  let at = start + (end-start)*.35, piece: CrashFocus['piece'] = 'crash', best = Infinity;
  for (const hit of plan.hits) {
    if (hit.time >= end) break;
    if (hit.time < start || hit.instrument !== 'crash' || hit.limb === null) continue;
    const distance = Math.abs(hit.time-playhead);
    if (distance >= best) continue;
    at = hit.time;
    piece = hit.pieceId === 'crashRight' ? 'crashRight' : 'crash';
    best = distance;
  }
  return {piece, at, duration:.4, blur:.8};
}

export function focusProgress(focus: CrashFocus, time: number) {
  const u = Math.min(1,Math.max(0,(time-focus.at)/focus.duration));
  return u*u*(3-2*u);
}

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
  insertCrashFocus(shots,plan,style,strength,pace,hold,ending);
  if (shots.length > 1) add(ending,'wide',true);
  return shots;
}

// Treat overhead and high angle as one visual family. Keep a tom lead-in
// on the hands and kit even when the last accent already opened overhead.
const elevated = (lens?: Lens) => lens === 'high' || lens === 'down';
function frameCrash(shots: Shot[], before: number, after: number, focus: CrashFocus,
  lastLead: Lens | undefined, exits: Lens[]): Lens {
  const lead = shots[before], previous = shots[before-1]?.lens, following = shots[after+1]?.lens ?? 'wide';
  const side = focus.piece === 'crash' ? 'right' : 'left';
  if (elevated(lead.lens) && (elevated(previous) || elevated(lastLead))) {
    const alternatives: Lens[] = lead.lens === 'high' ? ['fill','rear',side] : [side,'front','hero'];
    lead.lens = alternatives.find(l => l !== previous && l !== following) ?? side;
  }
  // Open out from a frontal shot when there is room. Otherwise follow the
  // struck cymbal's side and avoid matching the next scheduled cut.
  const options: Lens[] = [side,'front','hero',side === 'right' ? 'left' : 'right','wide'];
  if (lead.lens === 'front' && !elevated(following) && !elevated(previous)) options.unshift('down');
  return options.filter(l => l !== lead.lens && l !== following && l !== previous)
    .sort((a,b) => exits.lastIndexOf(a) - exits.lastIndexOf(b))[0];
}

function insertCrashFocus(shots: Shot[], plan: PerformancePlan, style: Style, strength: number,
  pace: number, hold: number, ending: number) {
  const hits = plan.hits.filter(h=>h.instrument === 'crash' && h.limb !== null);
  if (!hits.length) return;
  const duration = style === 'cinematic' ? .55 : .4;
  const lead = style === 'cinematic' ? .8 : .55;
  const length = style === 'cinematic' ? 2 : style === 'drums' ? 1.32 : 1.56;
  type CrashWindow = {hit:typeof hits[number]; start:number; reveal:number; replace:number};
  function windowFor(hit:typeof hits[number], flexible:boolean): CrashWindow | undefined {
    if (hit.time+duration+1.2 > ending) return;
    let start = hit.time-lead;
    const desired = start+length;
    const before = shotIndex(shots,start);
    const earliest = shots[before].start + Math.min(hold,1.25);
    if (flexible) start = Math.max(start,earliest);
    if (start < earliest || hit.time-start < .35) return;
    let after = shotIndex(shots,desired);
    const following = shots[after+1]?.start ?? ending;
    let reveal = Math.min(desired,following-1,ending-1);
    // Hold through to a nearby rhythm cut instead of squeezing in a short shot.
    if (flexible && reveal < hit.time+duration+.2 && following < ending) {
      reveal = following;
      after++;
    }
    if (after > before+1 || reveal < hit.time+duration+.2) return;
    if (after !== before && ['pedal','fill','snare','high','rear','face'].includes(shots[after].lens)) return;
    return {hit,start,reveal,replace:after-before};
  }

  // Reserve the strong accents first so an earlier, softer hit cannot displace one.
  const selected: CrashWindow[] = [];
  const spacing = Math.max(12,pace*5);
  for (const hit of hits) {
    if (hit.velocity < 100 || hit.time < (selected.at(-1)?.hit.time ?? -Infinity)+spacing) continue;
    const window = windowFor(hit,false);
    if (window) selected.push(window);
  }
  // Only fill long gaps. Keep the ordinary crash cue floor even on quiet tracks.
  const gap = Math.max(24,pace*8);
  const velocities = hits.map(h=>h.velocity).sort((a,b)=>a-b);
  const threshold = Math.max(88,Math.min(100,velocities[Math.floor(hits.length/2)]));
  // Prefer complete lead-ins to shorter inserts, even for simultaneous crashes.
  for (const flexible of [false,true]) {
    for (const hit of hits) {
      if (hit.velocity < threshold || hit.time < gap || ending-hit.time < gap) continue;
      if (selected.some(w=>Math.abs(w.hit.time-hit.time)<gap)) continue;
      const window = windowFor(hit,flexible);
      if (window) selected.push(window);
    }
  }

  let lastLead: Lens | undefined;
  const exits: Lens[] = [];
  const recent: CrashAngle[] = [];
  const reverse = new Set<CrashAngle>();
  for (const {hit,start,reveal,replace} of selected.sort((a,b)=>a.start-b.start)) {
    const before = shotIndex(shots,start), after = before+replace;
    const resume = shots[after];
    // Open up after a detail, move in on a strong accent and avoid
    // repeating the same approach even on a run of identical strikes.
    const lead = shots[before].lens;
    const preferred = [...crashAngles];
    if (lead === 'snare') preferred.unshift('across');
    if (lead === 'rear') preferred.unshift('low');
    if (hit.velocity >= 110) preferred.unshift('close');
    const angle = preferred.find(a=>!recent.includes(a) && !(a==='raised' && elevated(lead)))!;
    recent.push(angle);
    if (recent.length > 3) recent.shift();
    const focus: CrashFocus = {
      at:hit.time, piece:hit.pieceId === 'crashRight' ? 'crashRight' : 'crash',
      angle, duration, blur:.45+.5*strength,
    };
    const accent: Shot = {start, lens:'crashFocus', focus, motion:strength, manual:false, locked:false};
    if (reverse.delete(angle)) {
      accent.motion = -strength;
      accent.offset = .22;
    } else reverse.add(angle);
    const lens = frameCrash(shots,before,after,focus,lastLead,exits);
    lastLead = shots[before].lens;
    exits.push(lens);
    const next: Shot = {...resume, start:reveal, lens};
    shots.splice(before+1,replace,accent,next);
  }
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
    // A lock can split a generated focus shot. Keep its timing but give
    // each fragment an independent set of editable focus parameters.
    result.push({...structuredClone(generated[first]),start});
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
