import { MathUtils, Quaternion, Vector3 } from 'three';
import { STICK_PROFILE } from './stick-geometry';
import type { Hit, PerformancePlan, RigProfile } from './types';

const shaftDiameter = 2 * STICK_PROFILE.terminal.at(-1)![1];

type Sweep = { start: number; end: number; amount: number };

/** Follow only the outer-to-inner swings accepted by the motion solver.
 * Hit IDs index the full plan, including feet and simultaneous strikes.
 * The planner emits these intervals in time order within each hand. */
export function crossingSwings(plan: Pick<PerformancePlan, 'hits' | 'pacedCrossings'>) {
  const spans: Sweep[][] = [[], []];
  for (const { fromHitId, toHitId, tipSpeedFraction } of plan.pacedCrossings ?? []) {
    const a = plan.hits[fromHitId], b = plan.hits[toHitId];
    const limb = a?.limb;
    if ((limb !== 0 && limb !== 1) || b?.limb !== limb || !(a.time < b.time)) continue;
    // At modest speed the wrist can already open. Close to the speed
    // limit the mapped wrist has no room for an extra turn.
    const amount = .8 * MathUtils.smoothstep(tipSpeedFraction, .65, .80)
      * (1 - MathUtils.smoothstep(tipSpeedFraction, .85, .90));
    if (amount) spans[limb].push({ start: a.time, end: b.time, amount });
  }
  return spans;
}

/** A long forearm can tuck into the chest on an inward swing even
 * when there is no timing cue. Never add this turn on top of
 * a timed path, including a cue whose displayed weight is zero. */
export function inwardSwings(plan: Pick<PerformancePlan, 'hits' | 'pacedCrossings'>, hands: readonly Hit[]) {
  const paced = new Set(plan.pacedCrossings?.map(c => plan.hits[c.fromHitId]));
  const spans: Sweep[][] = [[], []];
  const last: (Hit | undefined)[] = [];
  for (const b of hands) {
    const limb = b.limb;
    if (limb !== 0 && limb !== 1) continue;
    const a = last[limb];
    last[limb] = b;
    const side = limb ? 1 : -1;
    if (!a || paced.has(a) || side * a.target[0] <= 0 || side * b.target[0] >= 0) continue;
    const dt = b.time - a.time;
    if (dt <= .045 || dt >= .14) continue;
    const speed = side * (a.target[0] - b.target[0]) / dt;
    const amount = MathUtils.smoothstep(speed, 6, 6.5) * (1 - MathUtils.smoothstep(speed, 7.2, 7.8))
      * MathUtils.smoothstep(dt, .045, .065) * (1 - MathUtils.smoothstep(dt, .130, .14));
    if (amount) spans[limb].push({ start: a.time, end: b.time, amount });
  }
  return spans;
}

/** Lead the elbow and turn the grip together only while the source
 * wrist is near the chest. Read the target proportions at rest so
 * the correction does not feed back into its own eligibility. */
export function inwardTurn(span: Sweep, time: number, upper: number, lower: number,
  advance: number, wristDepth: number, shaftRoom: number, gap: number) {
  if (lower <= upper || advance <= 0) return 0;
  const u = (time - span.start) / (span.end - span.start);
  const swing = MathUtils.smoothstep(u, .27, .62) * (1 - MathUtils.smoothstep(u, .66, 1));
  return span.amount * swing * MathUtils.smoothstep((lower - upper) / (upper + lower), 0, .03)
    * MathUtils.smoothstep(advance, 0, .015) * (1 - MathUtils.smoothstep(wristDepth, 0, .17))
    * shaftRoom * MathUtils.smoothstep(gap, .05, .15);
}

export function crossingAt(spans: readonly Sweep[], time: number) {
  let lo = 0, hi = spans.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (spans[mid].end <= time) lo = mid + 1;
    else hi = mid;
  }
  const span = spans[lo];
  return span && time > span.start ? span : undefined;
}

function swingWeight(span: Sweep, time: number) {
  const u = (time - span.start) / (span.end - span.start);
  return span.amount * MathUtils.smoothstep(u, .15, .4) * (1 - MathUtils.smoothstep(u, .90, 1));
}

/** Round only the upper corner of the yaw clamp. The two tangents
 * meet the requested turn and its limit without exceeding either. */
export function crossingYaw(request: number, limit: number, span: Sweep | undefined, time: number) {
  if (span) {
    const width = .025 * swingWeight(span, time);
    const d = limit - request;
    if (Math.abs(d) < width) return limit - (width + d) ** 2 / (4 * width);
  }
  return MathUtils.clamp(request, 0, limit);
}

/** As the sticks pass, lateral reach and tip separation can both
 * rise in the last few milliseconds. Approach the same torso turn
 * over the swing. Once the tips clear three shaft diameters, keep
 * the turn steady even on a close pass. The shaft veto still applies. */
export function crossingTurn(span: Sweep, time: number, ordinary: number,
  alignment: number, shaftRoom: number, gap: number) {
  const u = (time - span.start) / (span.end - span.start);
  const ramp = alignment * MathUtils.smoothstep(u, .4, 1.12) * MathUtils.smoothstep(shaftRoom, 0, .8)
    * MathUtils.smoothstep(gap, shaftDiameter, 3 * shaftDiameter);
  return MathUtils.lerp(ordinary, ramp, swingWeight(span, time));
}

function firstStrike(hits: readonly Hit[], time: number) {
  let low = 0, high = hits.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (hits[mid].time < time) low = mid + 1;
    else high = mid;
  }
  return low;
}

/** The displayed sleeve can need clearance even on a stroke whose
 * reference curve stayed unchanged. Use the two surrounding strikes
 * on this hand, ignoring unisons on the opposite hand. */
export function rapidSweep(hits: readonly Hit[], limb: number, time: number, window = .14) {
  let prev: Hit | undefined;
  for (let i = firstStrike(hits, time - window); i < hits.length && hits[i].time <= time + window; i++) {
    const hit = hits[i];
    if (hit.limb !== limb) continue;
    if (hit.time < time) prev = hit;
    else {
      if (!prev || hit.time === time) return false;
      const dt = hit.time - prev.time;
      return dt >= .045 && dt <= window && Math.abs(hit.target[0] - prev.target[0]) >= 6 * dt;
    }
  }
  return false;
}

/** Distance in seconds to the nearest hit on this hand, capped at window. */
export function nearestStrike(hits: readonly Hit[], limb: number, time: number, window: number) {
  const low = firstStrike(hits, time - window);
  let nearest = window;
  for (let i = low; i < hits.length && hits[i].time <= time + window; i++) {
    if (hits[i].limb === limb) nearest = Math.min(nearest, Math.abs(hits[i].time - time));
  }
  return nearest;
}

/** A side return can switch between a trailing wrist and a level
 * reach within milliseconds of a hit. Round the larger of the two
 * distances only where they meet. Both are fractions of arm length. */
export function lateralBand(trailing: number, level: number, nearest: number) {
  const larger = Math.max(trailing, level);
  if (nearest <= .005 || nearest >= .040 || !trailing || !level) return larger;
  const weight = MathUtils.smoothstep(nearest, .005, .015) * (1 - MathUtils.smoothstep(nearest, .020, .040));
  const width = .40 * weight * trailing * level / Math.max(1e-9, trailing + level);
  const overlap = width - Math.abs(trailing - level);
  return overlap > 0 ? larger + overlap ** 2 / (4 * width) : larger;
}

/** Return the fraction of the turn available between this hand's strikes. */
export function freeTurn(hits: readonly Hit[], limb: number, time: number, start: number, window: number,
  crossing?: Sweep) {
  let nearest = nearestStrike(hits, limb, time, window);
  if (crossing) {
    // The nearer strike switches at mid-swing. Round the cusp in
    // distance with a parabola tangent to both sides, staying outside
    // the protected time around both contacts.
    const dt = crossing.end - crossing.start;
    const width = Math.min(.022, dt - 2 * start);
    const d = Math.abs(2 * time - crossing.start - crossing.end);
    if (d < width) {
      const rounded = .5 * dt - .25 * (width + d * d / width);
      nearest = MathUtils.lerp(nearest, rounded, crossing.amount);
    }
  }
  return MathUtils.smoothstep(nearest, start, window);
}

/** For very unequal arm segments a crossing can ask the wrist to
 * pass inside the arm's minimum radius. Turning the grip around
 * the fixed tip gives the elbow a stable direction before IK. */
export function openTightFold(target: Vector3, offset: Vector3, tool: Quaternion,
  lengths: readonly number[], hits: readonly Hit[], limb: number, time: number, room: number) {
  const [upper, lower] = lengths, reach = upper + lower;
  const inner = Math.abs(upper - lower), limit = Math.min(1.9 * inner, inner + .10 * reach);
  const wrist = target.clone().sub(offset), distance = wrist.length();
  if (distance >= limit || room <= .055 || !rapidSweep(hits, limb, time)) return;
  // Lower the hand first. Add forward clearance only inside the
  // unreachable sphere, so a glancing pass keeps its momentum.
  const forward = 1 - MathUtils.smoothstep(distance, 0, inner);
  const down = new Vector3(0, -1, forward).normalize();
  const deficit = 1.25 * inner - wrist.dot(down);
  const arm = offset.length();
  if (arm < 1e-6 || deficit <= 0) return;
  const current = -offset.dot(down) / arm;
  if (Math.abs(current) >= .93) return;
  const goal = Math.min(1, current + deficit / arm);
  const weight = (1 - MathUtils.smoothstep(distance, .40 * inner, limit))
    * freeTurn(hits, limb, time, .006, .020) * MathUtils.smoothstep(room, .055, .12)
    * (1 - MathUtils.smoothstep(Math.abs(current), .72, .93));
  const angle = weight * Math.min(.35, Math.asin(goal) - Math.asin(current));
  if (!angle) return;
  const swing = new Quaternion().setFromAxisAngle(down.cross(offset).normalize(), angle);
  const next = offset.clone().applyQuaternion(swing);
  const span = next.distanceTo(target);
  if (span >= reach - 1e-6 || span <= Math.min(distance, inner + 1e-6)) return;
  offset.copy(next);
  tool.premultiply(swing);
}

/** The forearm lies on a cone around the shoulder-to-wrist line. If its
 * closest direction still forces a sharp wrist bend, turn the grip about
 * the fixed tip to give the elbow more freedom before solving the chain.
 * Return the part of the turn available to settle a folded arm afterwards. */
export function easeWrist(target: Vector3, offset: Vector3, tool: Quaternion, forward: Vector3,
  lengths: readonly number[], hits: readonly Hit[], limb: number, time: number, gap: number, shaftGap: number,
  crossing?: Sweep) {
  const [upper, lower] = lengths, reach = upper + lower;
  const arm = target.clone().sub(offset), distance = arm.length(), extension = distance / reach;
  if (extension <= .40 || extension >= 1.06 || gap <= .014 || shaftGap <= .065 || lower <= 0) return 0;
  const cosine = (lower ** 2 + distance ** 2 - upper ** 2) / (2 * distance * lower);
  const minimum = forward.angleTo(arm) - Math.acos(MathUtils.clamp(cosine, -1, 1));
  if (minimum <= .78) return 0;
  // Close tips can still leave room to turn a long reach if the shafts
  // diverge. Ease into the turn before the wrist tightens, but release
  // the extra swing once ordinary shaft clearance drops to half weight.
  const room = MathUtils.smoothstep(minimum, .90, 1.13) * MathUtils.smoothstep(extension, .80, .90)
    * freeTurn(hits, 1 - limb, time, .03, .085)
    * MathUtils.smoothstep(shaftGap, .225, .27) * MathUtils.smoothstep(gap, .08, .145);
  const bend = MathUtils.smoothstep(minimum, .78, 1.40);
  const ordinary = .115 * bend * freeTurn(hits, limb, time, .01, .095)
    * MathUtils.smoothstep(extension, .40, .70) * (1 - MathUtils.smoothstep(extension, .94, 1.06))
    * Math.max(MathUtils.smoothstep(gap, .12, .26), room) * MathUtils.smoothstep(shaftGap, .15, .30);
  // On a low return the wrist can fold back to shoulder depth. When the
  // shafts diverge, let this hand keep turning through the opposite hit.
  // A tip inside the grip radius needs more swing to open the same bend.
  let fold = 0;
  // A separated pair gives the hand room to turn through the forward
  // reach as well. Releasing on the first few cm makes the wrist snap.
  const spread = MathUtils.smoothstep(shaftGap, .34, .44);
  const release = .40 + .20 * spread;
  // Meet the flexion threshold tangentially so the returning grip
  // does not pick up the full folding velocity in a single frame.
  const band = crossing ? .015 * swingWeight(crossing, time) : 0;
  if (minimum > .88 - band && arm.z < release * reach && arm.y < -.12 * reach) {
    // With the shafts far apart a fold can persist past the grip radius.
    // Spread its release over more travel without opening a close roll.
    const ratio = target.length() / offset.length();
    const close = 1 - MathUtils.smoothstep(ratio, .74, 1 + .15 * spread);
    // With the tips almost touching, leave the sleeve on its original
    // path until the forearm cone actually demands a large bend.
    const clearance = Math.max(MathUtils.smoothstep(gap, .035, .08), MathUtils.smoothstep(minimum, .95, 1.07));
    // Even with a distant tip, a nearly extended arm can trail behind
    // the shoulder. Keep some bend until the wrist has passed it.
    const back = MathUtils.smoothstep(-arm.z / reach, .14, .33) * MathUtils.smoothstep(extension, .84, .98);
    const d = minimum - .88;
    const excess = d >= band ? d : (band + d) ** 2 / (4 * band);
    fold = Math.min(.42, excess * (.33 + .40 * close + .15 * back))
      * MathUtils.smoothstep(-arm.y / reach, .12, .32) * (1 - MathUtils.smoothstep(arm.z / reach, .14, release))
      * MathUtils.smoothstep(Math.abs(arm.x) / reach, .12, .28)
      * MathUtils.smoothstep(extension, .40, .60) * (1 - MathUtils.smoothstep(extension, .98, 1.06))
      * MathUtils.smoothstep(shaftGap, .15, .22) * MathUtils.smoothstep(gap, .014, .03)
      * clearance * freeTurn(hits, limb, time, .01, .065);
  }
  // During a lateral lift, approaching shafts can suppress the ordinary
  // turn even while both hands are airborne. Share some of the lift with
  // the arm, fading out towards a close pass and either hand's attack.
  let lift = 0;
  if (arm.y > 0 && shaftGap < .27 && gap > .04) {
    const height = arm.y / reach;
    lift = .10 * (MathUtils.smoothstep(height, 0, .22) + MathUtils.smoothstep(height, .12, .30))
      * bend * MathUtils.smoothstep(Math.abs(arm.x) / reach, .32, .52)
      * MathUtils.smoothstep(extension, .55, .73) * (1 - MathUtils.smoothstep(extension, .98, 1.06))
      * MathUtils.smoothstep(shaftGap, .065, .115) * (1 - MathUtils.smoothstep(shaftGap, .15, .27))
      * MathUtils.smoothstep(gap, .04, .15)
      * freeTurn(hits, limb, time, .015, .080) * freeTurn(hits, 1 - limb, time, .025, .085);
  }
  // Near full extension the elbow has little leverage. Carry the grip
  // through the change from separated shafts to a lateral lift. A low
  // return with widely separated tips can continue past the other strike.
  let extended = 0;
  if (shaftGap < .32 && gap > .05 && extension > .84 && minimum > .98) {
    const height = arm.y / reach;
    const rising = MathUtils.smoothstep(height, 0, .15)
      * MathUtils.smoothstep(Math.abs(arm.x) / reach, .54, .76)
      * freeTurn(hits, 1 - limb, time, .025, .085);
    const low = MathUtils.smoothstep(-height, .45, .68) * MathUtils.smoothstep(gap, .24, .34);
    extended = Math.max(.10 * rising, .06 * low) * MathUtils.smoothstep(minimum, .98, 1.28)
      * MathUtils.smoothstep(extension, .84, .95) * (1 - MathUtils.smoothstep(extension, .98, 1.06))
      * MathUtils.smoothstep(gap, .05, .14) * MathUtils.smoothstep(shaftGap, .065, .095)
      * (1 - MathUtils.smoothstep(shaftGap, .25, .32)) * freeTurn(hits, limb, time, .015, .080);
  }
  const turn = Math.max(ordinary, fold, lift, extended), axis = offset.clone().cross(target);
  if (!turn || axis.lengthSq() < 1e-12) return 0;
  const angle = Math.min(turn, offset.angleTo(target));
  const swing = new Quaternion().setFromAxisAngle(axis.normalize(), angle);
  const next = offset.clone().applyQuaternion(swing);
  if (next.distanceTo(target) <= Math.abs(upper - lower) + 1e-6) return 0;
  offset.copy(next);
  tool.premultiply(swing);
  return Math.min(angle, fold);
}

/** Rotating just the elbow can put the bend back into a relieved wrist.
 * Rotate the whole arm about the shoulder-to-tip line instead. Both ends
 * stay pinned and every relative angle from elbow to shaft is preserved. */
export function settleFold(root: Vector3, elbow: Vector3, wrist: Vector3, tip: Vector3,
  tool: Quaternion, upper: number, fold: number) {
  const axis = tip.clone().sub(root).normalize();
  const arm = elbow.clone().sub(root);
  const slope = axis.clone().cross(arm).y;
  const angle = -1.8 * fold * Math.tanh(14 * slope) * MathUtils.smoothstep(arm.y / upper, -.36, .20);
  if (!angle) return;
  const swing = new Quaternion().setFromAxisAngle(axis, angle);
  elbow.copy(arm.applyQuaternion(swing)).add(root);
  wrist.sub(root).applyQuaternion(swing).add(root);
  tool.premultiply(swing);
}

/** A hanging cuff can extend beyond the wrist even when the forearm
 * itself clears the torso. After both elbows settle, rotate the forearm,
 * hand and stick together about the elbow-to-tip line between strikes. */
export function freeCuff(pose: Float32Array, body: RigProfile, limb: number, torso: Quaternion,
  hits: readonly Hit[], time: number, gap: number, shaftGap: number) {
  const geometry = body.bodyGeometry;
  if (geometry?.source !== 'mesh-estimate' || body.handFrames?.[limb].palmReference !== 'shaftHeading' || !body.torsoPivot) return;
  const [upper, lower] = geometry.armRadii[limb];
  if (lower <= upper || shaftGap <= .08 || gap <= .013) return;
  const side = limb ? 1 : -1, i = limb * 12, q = 57 + limb * 4;
  const elbow = new Vector3().fromArray(pose, i + 3);
  const wrist = new Vector3().fromArray(pose, i + 6);
  const forearm = wrist.clone().sub(elbow);
  // Keep the planned pitch through shallow strokes. A steeply
  // descending arm can leave its cuff hanging alongside the waist.
  const drop = MathUtils.smoothstep(-forearm.y / body.lengths[limb][1], .58, .80);
  const timing = freeTurn(hits, limb, time, .012, .085);
  if (!drop || !timing) return;

  const pivot = new Vector3(...body.torsoPivot);
  const center = new Vector3(...geometry.torso.center).sub(pivot).applyQuaternion(torso).add(pivot)
    .add(new Vector3().fromArray(pose, 48)).sub(new Vector3(...body.pelvis));
  const outward = new Vector3(side, 0, 0).applyQuaternion(torso).setY(0).normalize();
  const front = new Vector3(-outward.z, 0, outward.x).multiplyScalar(side);
  // Probe beyond the wrist in the torso's horizontal ellipse. Allow for
  // both the flared hem and a wider garment below the measured chest.
  const [rx, , rz] = geometry.torso.halfExtents;
  const cuff = wrist.clone().addScaledVector(forearm, .65).sub(center);
  const x = cuff.dot(outward), z = cuff.dot(front);
  const dist = Math.hypot(x / (rx + 2.5 * lower), z / (rz + 2.5 * lower));
  const close = (1 - MathUtils.smoothstep(dist, .95, 1.20)) * MathUtils.smoothstep(x, .1 * rx, .8 * rx);
  if (!close) return;

  // Only turn if the rotation moves the wrist outwards on this side.
  const axis = new Vector3().fromArray(pose, i + 9).sub(elbow).normalize();
  const tangent = axis.clone().cross(forearm).multiplyScalar(side);
  const turn = .09 * timing * drop * close * MathUtils.smoothstep(lower - upper, 0, .015)
    * MathUtils.smoothstep(shaftGap, .08, .15) * MathUtils.smoothstep(gap, .013, .055)
    * MathUtils.smoothstep(tangent.dot(outward), 0, .060);
  if (!turn) return;
  const swing = new Quaternion().setFromAxisAngle(axis, side * turn);
  forearm.applyQuaternion(swing).add(elbow).toArray(pose, i + 6);
  new Quaternion().fromArray(pose, q).premultiply(swing).toArray(pose, q);
}
