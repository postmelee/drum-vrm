import { RIG_POSE_FLOATS, type PerformancePlan } from './types';
import { PRE_ROLL, outputDuration } from './studio-time';

// Real-time display only. Editing, review and export always use the
// arbitrary-time Rust evaluator. Include exact strikes between display ticks.
const HZ = 240;
const JOIN_SECONDS = .45;
export interface PoseBlock {
  times: Float64Array;
  poses: Float32Array;
}
type Evaluate = (time: number) => Float32Array;

export function* displayBlocks(plan: PerformancePlan, evaluate: Evaluate): Generator<PoseBlock> {
  const end = outputDuration(plan) - PRE_ROLL;
  const lastTick = Math.ceil(end * HZ);
  let hit = 0;
  let tick = -Math.round(PRE_ROLL * HZ);
  while (tick <= lastTick) {
    const times: number[] = [];
    while (times.length < HZ * 4 && tick <= lastTick) {
      const nextHit = plan.hits[hit]?.time ?? Infinity;
      const time = Math.min(tick / HZ, nextHit);
      if (time === tick / HZ) tick++;
      while (plan.hits[hit]?.time === time) hit++;
      times.push(time);
    }
    const poses = new Float32Array(times.length * RIG_POSE_FLOATS);
    times.forEach((time, i) => poses.set(evaluate(time), i * RIG_POSE_FLOATS));
    yield {times: Float64Array.from(times), poses};
  }
}

// The audio source stays connected throughout. Reject a mismatched worker
// before using any of its display samples with the original PCM.
export function scoreKey(plan: PerformancePlan) {
  return JSON.stringify([plan.midiHash, plan.duration, plan.controls,
    plan.hits.map(h => [h.id,h.note,h.track,h.time,h.instrument,h.velocity,h.pieceId,h.articulation])]);
}

function packed(block: PoseBlock, i: number) {
  return block.poses.subarray(i * RIG_POSE_FLOATS, (i + 1) * RIG_POSE_FLOATS);
}

/** Retained by the validated player as well as the temporary opening.
 * Include the entire score so a rewind never needs another installation. */
export class DisplayTrack {
  private readonly blocks: PoseBlock[] = [];

  append(block: PoseBlock) {
    const {times, poses} = block;
    if (!times.length || times.length * RIG_POSE_FLOATS !== poses.length ||
        !(times[0] > (this.blocks.at(-1)?.times.at(-1) ?? -Infinity))) {
      throw new Error('Invalid display transfer');
    }
    this.blocks.push(block);
  }

  complete(plan: PerformancePlan) {
    return this.blocks[0]?.times[0] === -PRE_ROLL &&
      (this.blocks.at(-1)?.times.at(-1) ?? -Infinity) >= outputDuration(plan) - PRE_ROLL - 1e-7;
  }

  sample(time: number) {
    const index = this.blocks.findIndex(b => b.times[b.times.length - 1] >= time);
    const block = this.blocks[index];
    if (!block) {
      const last = this.blocks.at(-1);
      return last && packed(last, last.times.length-1);
    }
    let lo = 0, hi = block.times.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (block.times[mid] < time) lo = mid + 1;
      else hi = mid;
    }
    if (lo === 0 && index > 0) {
      const prior = this.blocks[index-1];
      const end = prior.times.length-1;
      if (time - prior.times[end] < block.times[0] - time) return packed(prior, end);
    }
    if (lo && time - block.times[lo-1] < block.times[lo] - time) lo--;
    return packed(block, lo);
  }

}

export class OpeningPlayback {
  readonly track = new DisplayTrack();
  private join = Infinity;
  private wake?: () => void;
  private released = false;
  constructor(readonly plan: PerformancePlan, private readonly player: {
    evaluate_rig_at: Evaluate;
    transition_at(time: number, next: Float32Array, weight: number): Float32Array;
    free(): void;
  }) {}

  append(block: PoseBlock) {
    if (this.released) return;
    this.track.append(block);
  }

  // Use a fixed interval ahead of the playhead, including after a rewind.
  // Only bridge where contact targets agree. Rust solves the actual joints.
  finish(now: number) {
    if (this.released || !this.track.complete(this.plan)) return;
    const contacts = this.plan.hits.filter(hit => hit.limb !== null && hit.limb < 2
      && hit.time >= now && hit.time < now + 5);
    let best = Infinity;
    for (let i = 0; i < 120; i++) {
      const time = now + .3 + i / 30;
      if (time + JOIN_SECONDS / 2 > this.plan.duration) break;
      const b = this.track.sample(time);
      if (!b) continue;
      const a = this.player.evaluate_rig_at(time);
      let distance = 0;
      // Arm joints, wrists and tips in world metres.
      for (let j = 0; j < 24; j++) distance += (a[j] - b[j]) ** 2;
      if (distance >= best) continue;
      const start = time - JOIN_SECONDS / 2;
      if (contacts.some(hit => {
        const weight = (hit.time - start) / JOIN_SECONDS;
        if (weight <= 0 || weight >= 1) return false;
        const next = this.track.sample(hit.time);
        if (!next) return true;
        const pose = this.player.transition_at(hit.time, next, weight);
        const tip = 12 * hit.limb! + 9;
        return Math.hypot(...hit.target.map((v, axis) => pose[tip+axis] - v)) > .001;
      })) continue;
      best = distance;
      this.join = start;
    }
  }

  evaluate(time: number) {
    const next = time >= this.join && this.track.sample(time);
    if (!next) return this.player.evaluate_rig_at(time);
    const weight = (time - this.join) / JOIN_SECONDS;
    return weight >= 1 ? next : this.player.transition_at(time, next, weight);
  }

  // Keep the first-pass transition alive until the transport stops.
  waitForStop() {
    if (this.released) return Promise.resolve();
    return new Promise<void>(resolve => { this.wake = resolve; });
  }
  stopped() { this.wake?.(); this.wake = undefined; }
  dispose() {
    if (this.released) return;
    this.released = true;
    this.stopped();
    this.player.free();
  }
}
