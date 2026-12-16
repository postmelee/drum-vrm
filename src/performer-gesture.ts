import type { PerformancePlan } from './types';

/** Local rotation in native +Z-forward space. Eye angles follow VRM (degrees). */
export interface PerformerGesture {
  pitch: number; yaw: number; roll: number;
  eyeYaw: number; eyePitch: number; blink: number;
}
interface Cue { time: number; side: number; down: number; weight: number; accent: number }
interface Track { cues: Cue[]; blinks: number[] }
const tracks = new WeakMap<PerformancePlan, Track>();
const clamp = (x: number) => Math.max(-1, Math.min(1, x));

// Finite support with vanishing first and second derivatives at both edges.
function pulse(t: number, radius: number) {
  const v = t / radius;
  return Math.max(0, 1 - v * v) ** 3;
}
function lowerBound(list: Cue[], time: number) {
  let low = 0, high = list.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (list[mid].time < time) low = mid + 1;
    else high = mid;
  }
  return low;
}

function createTrack(plan: PerformancePlan): Track {
  // Read assigned destinations only. Average simultaneous hands before looking
  // for accents so neither hand wins simply by being first in the MIDI file.
  const cues: Cue[] = [];
  for (const hit of plan.hits.filter(h => h.limb === 0 || h.limb === 1).sort((a,b) => a.time - b.time)) {
    const weight = .18 + .82 * (hit.velocity / 127) ** 2;
    const side = clamp(-hit.target[0] / .54);
    const down = clamp((1.19 - hit.target[1]) / .45);
    const last = cues.at(-1);
    if (last && hit.time === last.time) {
      last.side = (last.side * last.weight + side * weight) / (last.weight + weight);
      last.down = (last.down * last.weight + down * weight) / (last.weight + weight);
      last.weight += weight;
    } else cues.push({ time: hit.time, side, down, weight, accent: 0 });
  }
  // Prefer strong arrivals and the start of a phrase. A roll shares one
  // head impulse instead of copying every stick oscillation into the neck.
  const arrivals = cues.map((cue, i) => ({
    cue, strength: Math.min(1, cue.weight) + (i === 0 || cue.time - cues[i - 1].time > .45 ? .25 : 0),
  })).sort((a, b) => b.strength - a.strength);
  for (const {cue, strength} of arrivals) {
    if (strength < .45) break;
    let i = lowerBound(cues, cue.time - .36);
    while (i < cues.length && cues[i].time < cue.time + .36 && !cues[i].accent) i++;
    if (i === cues.length || cues[i].time >= cue.time + .36) cue.accent = strength;
  }

  // Choose quiet moments using the score itself. No random state to rewind.
  const blinks: number[] = [];
  for (let start = 2.8; start < plan.duration; ) {
    let best = start, cost = Infinity;
    for (let i = 0; i <= 24; i++) {
      const t = start + i * .08;
      let energy = .04 * (i / 12 - 1) ** 2;
      for (let j = lowerBound(cues, t - .19); j < cues.length && cues[j].time < t + .19; j++) {
        energy += cues[j].weight * pulse(t - cues[j].time, .19);
      }
      if (energy < cost) { best = t; cost = energy; }
    }
    blinks.push(best);
    start = best + 2.8;
  }
  return { cues, blinks };
}

/** A broad target for the head and a faster, earlier one for the eyes.
 * All envelopes are functions of song time, including during silent lead-ins. */
export function performerGesture(plan: PerformancePlan, time: number): PerformerGesture {
  let track = tracks.get(plan);
  if (!track) { track = createTrack(plan); tracks.set(plan, track); }
  const { cues, blinks } = track;
  let side = 0, down = 0, weight = .38, focus = 0, focusWeight = .27, nod = 0;
  for (let i = lowerBound(cues, time - .6); i < cues.length && cues[i].time <= time + .7; i++) {
    const cue = cues[i], dt = time - cue.time;
    const look = pulse(dt + .07, .60) * cue.weight;
    const glance = pulse(dt + .145, .36) * cue.weight;
    side += look * cue.side; down += look * cue.down; weight += look;
    focus += glance * cue.side; focusWeight += glance;
    if (cue.accent) nod += cue.accent * (.059 * pulse(dt - .055, .245) - .032 * pulse(dt + .15, .22));
  }
  side /= weight; down /= weight; focus /= focusWeight;
  const breath = Math.sin(time * 1.56 + .22 * Math.sin(time * .59));
  const blinkTime = blinks.find(t => t >= time - .13);
  const blink = blinkTime === undefined ? 0 : pulse(time - blinkTime, time < blinkTime ? .085 : .13);
  return {
    pitch: .035 + down * .125 + nod + .013 * breath,
    yaw: side * .27 + .012 * Math.sin(time * .93),
    roll: -.047 * side + .009 * breath,
    eyeYaw: 12 * focus - 6 * side, eyePitch: 3 + 5 * down, blink,
  };
}
