import type { PathFailures } from './engine-protocol';
import { reviewTimes } from './performance-review';
import { POSE_CLEARANCE_TOLERANCE_METERS as tolerance } from './review-clearance';
import { RIG_POSE_FLOATS, type Hit, type PerformancePlan, type PoseInspection } from './types';
import type { ExactFrame } from './worker-performance';

export const pathCodes = {
  posture: 'POSTURE_LIMIT', anatomy: 'POSTURE_LIMIT', palm: 'POSTURE_LIMIT',
  equipment: 'EQUIPMENT_PATH_CLEARANCE', impact: 'BODY_PATH_CLEARANCE', torso: 'UPPER_BODY_PATH_CLEARANCE',
  TOOL_EQUIPMENT_PATH_CLEARANCE: 'TOOL_EQUIPMENT_PATH_CLEARANCE', TOOL_PAIR_PATH_CLEARANCE: 'TOOL_PAIR_PATH_CLEARANCE',
} as const;
export type Category = keyof typeof pathCodes;
export const categories = Object.keys(pathCodes) as Category[];
const tool = (key: Category) => key === 'TOOL_EQUIPMENT_PATH_CLEARANCE' || key === 'TOOL_PAIR_PATH_CLEARANCE';
export interface Count { count: number; worst: number }
export interface Interval extends Count { longest: number; first?: number; start?: number }
export interface Difference<T extends Count> { before: T; after: T; worse: boolean; time?: number }
export interface HardwareReview {
  decision: 'apply' | 'review' | 'blocked' | 'incomplete';
  reason?: 'source' | 'contact' | 'physical' | 'missing';
  first?: number;
  samples: number;
  changedHands: number;
  firstHandChange?: number;
  wrist?: { limb: 0 | 1; meters: number; time: number };
  contactCode?: string;
  movedTargets: number;
  newHits: number;
  missing: [number, number];
  paths: Partial<Record<Category, Difference<Count>>>;
  paired: Partial<Record<Category, Difference<Interval>>>;
}
interface Evidence {
  plan: PerformancePlan;
  failures?: PathFailures;
  inspect: (times: number[]) => Promise<ExactFrame[]>;
}

function sourceHit(hit: Hit) {
  return [hit.id, hit.sourceEventId, hit.eventIndex, hit.tick, hit.timeUs, hit.time, hit.track, hit.channel,
    hit.note, hit.velocity, hit.instrument, hit.pieceId, hit.articulation];
}
function sameScore(a: PerformancePlan, b: PerformancePlan) {
  const keys = ['midiHash','duration','ppq','tempoMap','timeSignatures','sourceEvents','interpretations','controls',
    'handOverrides','omittedSourceEventIds','mappingProfile','mappingVersion','countInNote75','hihatPolicy','hihatOpenness'] as const;
  return keys.every(key => JSON.stringify(a[key]) === JSON.stringify(b[key]))
    && a.hits.length === b.hits.length
    && a.hits.every((hit, i) => JSON.stringify(sourceHit(hit)) === JSON.stringify(sourceHit(b.hits[i])));
}

function firstWarning(plan: PerformancePlan, category: Category) {
  return plan.diagnostics.find(d => d.code === pathCodes[category])?.time;
}

function path(e: Evidence, key: Category): Count | undefined {
  const value = e.failures?.[key];
  if (!value) return { count: 0, worst: 0 };
  const [count, worst] = value;
  if (Number.isSafeInteger(count) && count >= 0 && worst !== null && Number.isFinite(worst) && worst >= 0)
    return { count, worst };
}

function coversDiagnostics({ plan, failures }: Evidence) {
  // Serialized demo players may lack fresh planner measurements. An absent
  // measurement cannot be treated as zero for an existing warning.
  return plan.diagnostics.every(({code}) => {
    const key = categories.find(key => pathCodes[key] === code);
    if (!key) return true;
    if (key === 'posture' && !(failures?.anatomy || failures?.palm)) return false;
    return !!failures?.[key];
  });
}

function comparePlan(old: Evidence, next: Evidence): HardwareReview {
  const a = old.plan, b = next.plan;
  const review: HardwareReview = {
    decision: 'apply', samples: 0, newHits: 0, changedHands: 0, movedTargets: 0, paths: {}, paired: {},
    missing: [a.hits.filter(h => h.limb === null).length, b.hits.filter(h => h.limb === null).length],
  };
  if (!sameScore(a, b)) return { ...review, decision: 'blocked', reason: 'source' };
  const block = (time?: number) => {
    review.decision = 'blocked'; review.reason = 'contact';
    if (time !== undefined && (review.first === undefined || time < review.first)) review.first = time;
  };
  b.hits.forEach((hit, i) => {
    const prior = a.hits[i].limb;
    if (hit.target.some((v, axis) => Math.abs(v - a.hits[i].target[axis]) > 1e-10)) review.movedTargets++;
    if (prior !== null && hit.limb === null) block(hit.time);
    if (prior !== null && hit.limb !== null && prior !== hit.limb) {
      if (prior < 2 && hit.limb < 2) {
        review.changedHands++;
        review.firstHandChange ??= hit.time;
      }
      else block(hit.time);
    }
    const forced = hit.sourceEventId && b.handOverrides?.[hit.sourceEventId];
    if (typeof forced === 'number' && forced !== hit.limb) block(hit.time);
  });
  const contacts = new Map(b.contactEvents?.map(c => [c.id,c]));
  for (const event of a.contactEvents ?? []) {
    if (event.status !== 'planned') continue;
    const after = contacts.get(event.id);
    if (after?.status !== 'planned' || after.sourceEventId !== event.sourceEventId || after.timeUs !== event.timeUs
      || after.pieceId !== event.pieceId || after.role !== event.role) block(event.time);
  }
  const mandatory = new Set(['EQUIPMENT_LAYOUT_CLEARANCE','HAND_OVERRIDE_INFEASIBLE','COUNT_IN_GESTURE_UNAVAILABLE','CONTACT_PITCH_LIMIT']);
  for (const d of b.diagnostics) if (mandatory.has(d.code)) {
    block(d.time);
    review.contactCode ??= d.code;
  }
  if (review.changedHands && review.decision === 'apply') review.decision = 'review';
  for (const key of categories) {
    const before = path(old, key), after = path(next, key);
    if (!before || !after) {
      if (review.decision !== 'blocked') { review.decision = 'incomplete'; review.reason = 'missing'; }
      continue;
    }
    const time = firstWarning(b, key);
    const worse = after.count > before.count || after.worst > before.worst + tolerance
      || (after.count > 0 && time !== firstWarning(a, key));
    review.paths[key] = { before, after, worse, time };
    if (worse && tool(key)) {
      if (review.decision !== 'blocked') review.reason = 'physical';
      review.decision = 'blocked';
    }
    if (worse && time !== undefined && (review.first === undefined || time < review.first)) review.first = time;
    if (worse && review.decision === 'apply') review.decision = 'review';
  }
  if (review.decision !== 'blocked' && (!coversDiagnostics(old) || !coversDiagnostics(next)))
    return { ...review, decision: 'incomplete', reason: 'missing' };
  return review;
}

const measured = {
  equipment: (p: PoseInspection) => p.equipmentClearanceMeters,
  torso: (p: PoseInspection) => p.upperBodyCoreClearanceMeters,
  TOOL_EQUIPMENT_PATH_CLEARANCE: (p: PoseInspection) => p.toolEquipmentClearanceMeters,
  TOOL_PAIR_PATH_CLEARANCE: (p: PoseInspection) => p.toolPairClearanceMeters,
  impact: (p: PoseInspection) => Math.min(p.torsoClearanceMeters, p.armClearanceMeters, p.stickClearanceMeters, p.crossClearanceMeters ?? NaN),
};
const measuredKeys = Object.keys(measured) as (keyof typeof measured)[];
const interval = (): Interval => ({ count: 0, worst: 0, longest: 0 });
function record(stat: Interval, value: number, time: number) {
  if (value >= -tolerance) { stat.start = undefined; return; }
  stat.start ??= time; stat.first ??= time;
  stat.count++; stat.worst = Math.max(stat.worst, -value);
  stat.longest = Math.max(stat.longest, time - stat.start);
}

/** Exact Rust poses on one score-time grid, including impacts and the first
 * reported problem on either route. Keep planner-only checks separate. */
export async function compareHardware(old: Evidence, next: Evidence, yieldControl: () => Promise<void>) {
  const review = comparePlan(old, next);
  if (review.reason === 'source') return review;
  const hits = new Map<number, number>();
  const impacts = new Set<number>();
  for (const h of old.plan.hits) {
    hits.set(h.time, (hits.get(h.time) ?? 0) + 1);
    if (h.limb === 0 || h.limb === 1) impacts.add(h.time);
  }
  const rate = 30;
  const grid = new Set(reviewTimes(old.plan,rate));
  for (const e of [old,next]) for (const key of categories) {
    const time = firstWarning(e.plan, key);
    if (time !== undefined && Number.isFinite(time)) grid.add(time);
  }
  const times = [...grid].sort((a,b) => a - b);
  for (const key of measuredKeys) review.paired[key] = { before: interval(), after: interval(), worse: false };
  for (let offset = 0; offset < times.length; offset += 128) {
    if (offset) await yieldControl();
    const batch = times.slice(offset,offset+128);
    const [before, after] = await Promise.all([old.inspect(batch),next.inspect(batch)]);
    for (const [index,time] of batch.entries()) {
      const aFrame = before[index], bFrame = after[index];
      if (aFrame?.pose?.length !== RIG_POSE_FLOATS || bFrame?.pose?.length !== RIG_POSE_FLOATS
        || !aFrame.pose.every(Number.isFinite) || !bFrame.pose.every(Number.isFinite)) {
        if (review.decision !== 'blocked') { review.decision = 'incomplete'; review.reason = 'missing'; }
      } else {
        // The third point of each arm is the wrist in the pre-retarget rig.
        // A change between contacts can be invisible in the hit comparison.
        for (const limb of [0, 1] as const) {
          const k = limb * 12 + 6, a = aFrame.pose, b = bFrame.pose;
          const meters = Math.hypot(b[k] - a[k], b[k+1] - a[k+1], b[k+2] - a[k+2]);
          if (meters <= (review.wrist?.meters ?? tolerance)) continue;
          review.wrist = { limb, meters, time };
          if (review.decision === 'apply') review.decision = 'review';
        }
      }
      let newFailure = false;
      for (const key of measuredKeys) {
        if (key === 'impact' && !impacts.has(time)) continue;
        const a = aFrame?.inspection && measured[key](aFrame.inspection);
        const b = bFrame?.inspection && measured[key](bFrame.inspection);
        if (a === undefined || b === undefined || !Number.isFinite(a) || !Number.isFinite(b)) {
          if (review.decision !== 'blocked') { review.decision = 'incomplete'; review.reason = 'missing'; }
          continue;
        }
        const diff = review.paired[key]!;
        // Isolated impacts and gaps before/after the regular grid must not
        // imply an unobserved continuous overlap.
        if (key === 'impact' || time - times[offset+index-1] > 1/rate + 1e-9) {
          diff.before.start = undefined; diff.after.start = undefined;
        }
        record(diff.before, a, time); record(diff.after, b, time);
        if (b >= -tolerance || (a < -tolerance && b >= a - tolerance)) continue;
        if (a >= -tolerance) newFailure = true;
        diff.worse = true; diff.time ??= time;
        if (tool(key)) {
          if (review.decision !== 'blocked') review.reason = 'physical';
          review.decision = 'blocked';
        } else if (review.decision === 'apply') review.decision = 'review';
        if (review.first === undefined || time < review.first) review.first = time;
      }
      if (newFailure) review.newHits += hits.get(time) ?? 0;
      review.samples++;
    }
  }
  return review;
}
