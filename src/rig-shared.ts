import { MathUtils, Quaternion, Vector3 } from 'three';
import { resolveContactEvent, stickSurfaceOffset } from './contact-events';
import type { PerformerGesture } from './performer-gesture';
import { STICK_PROFILE } from './stick-geometry';
import { guideSideStroke, lowerElbows } from './rig-elbow';
import { guidePassage, stickPassages } from './rig-passage';
import { handBreaks, restGrip, restMotion } from './rig-rest';
import { armFreedom, bellTransfer, followPhrase, reachSwing } from './rig-phrase';
import { sharedModelSeat } from './rig-seat';
import { shoulderReach } from './rig-shoulder';
import { applyFlights, planFlights, type Flight } from './rig-flight';
import { verifyStickFit, type StickFit } from './stick-fit';
import { easeSleeves } from './rig-sleeve';
import {
  crossingAt, crossingSwings, crossingTurn, crossingYaw, easeWrist, freeCuff, freeTurn,
  inwardSwings, inwardTurn, lateralBand, nearestStrike, openTightFold, settleFold,
} from './rig-wrist';
import { carryBeadPitch, carryRimPitch, snareRollAt, snareRolls } from './rig-snare';
import {
  activeGrab, CROSS_STICK_SLIDE, NativeHumanoidRigAdapter, solveBentChain, stickGripSlide,
  type ActiveGrab, type HumanoidCalibration, type HumanoidRigAdapter,
} from './rig-humanoid';
import { RIG_POSE_FLOATS, type ContactEvent, type Vec3, type Hit, type KitGeometry, type KitPiece, type PerformancePlan, type RigProfile } from './types';

/** Calculate a bounded lean for each half of the kit once, at calibration.
 * Use the smooth torso turn for timing. Following the moving tips instead
 * would throw the whole upper body toward a distant cymbal at impact. */
function sideLeans(body: RigProfile, kit: readonly KitPiece[]) {
  const leans = [new Vector3(), new Vector3()];
  if (!body.torsoPivot) return leans;
  const pivot = new Vector3(...body.torsoPivot);
  for (const piece of kit) {
    const instrument = piece.instrument ?? piece.id;
    if (instrument === 'kick' || instrument === 'pedalHat') continue;
    const side = piece.position[0] < body.pelvis[0] ? 0 : 1;
    const shoulder = new Vector3(...body.roots[side]).sub(pivot);
    const target = new Vector3(...piece.position).sub(pivot);
    const offset = new Vector3(...body.gripOffsets[side]).add(new Vector3(...body.tipOffsets[side]));
    const [a, b] = body.lengths[side];
    // Rank the required turns before capping them. Otherwise round-off
    // between two saturated turns can swap the axis on a tiny layout edit.
    const lean = reachSwing(target, shoulder, .9 * (a + b + offset.length()), Math.PI);
    if (lean.lengthSq() > leans[side].lengthSq()) leans[side] = lean;
  }
  for (const lean of leans) if (lean.length() > .32) lean.setLength(.32);
  return leans;
}

// Index hand assignments once. Both hands have the same approach time
// on a simultaneous hit, even if pedals sound before or during the rest.
interface Reach { hit: Hit; rest: number; approach: number; lip?: Vec3; previous?: Hit }
const reaches = new WeakMap<PerformancePlan, Reach[]>();
const LEAN_SECONDS = .22;
const EXTRA_LEAD = .08;
const RETURN_PEAK = .145;
const RETURN_SECONDS = .32;

// Ramp speed over the first and last quarters. A constant middle
// speed avoids piling the fastest shoulder motion on top of torso yaw.
function returnWeight(elapsed: number) {
  if (elapsed >= RETURN_PEAK) return 1 - MathUtils.smoothstep(elapsed, RETURN_PEAK, RETURN_SECONDS);
  const t = elapsed / RETURN_PEAK;
  const u = Math.min(t, 1 - t);
  const distance = u < .25 ? 8 * u * u / 3 : (4 * u - .5) / 3;
  return t < .5 ? distance : 1 - distance;
}

function handReach(body: RigProfile, plan: PerformancePlan, time: number) {
  if (!body.torsoPivot) return;
  let hits = reaches.get(plan);
  if (!hits) {
    const hands = plan.hits.filter(h => h.limb === 0 || h.limb === 1).sort((a, b) => a.time - b.time);
    const lips = new Map<number, Vec3>();
    for (const e of plan.contactEvents ?? []) {
      if (e.toolPart !== 'stickShoulder' || e.status !== 'planned' || e.hitId === null) continue;
      const point = resolveContactEvent(e, plan.kit);
      if (point) lips.set(e.hitId, point.position);
    }
    hits = [];
    for (const [i, hit] of hands.entries()) {
      const paired = hands[i - 1]?.time === hit.time;
      const previous = hands[paired ? i - 2 : i - 1];
      const sameSide = hit.limb === 0 ? hit.target[0] <= 0 : hit.target[0] >= 0;
      const approach = sameSide && previous ? MathUtils.smoothstep(hit.time - previous.time, .32, .50) : 0;
      // Short arms can need help reaching a cymbal with the shoulder
      // even on the same side, where normal strokes use no extra lean.
      const lip = sameSide ? lips.get(hit.id) : undefined;
      if (sameSide && !approach && !lip) continue;
      const rest = paired || sameSide ? 0 : (hands[i + 1]?.time ?? hit.time) - hit.time;
      hits.push({ hit, rest, approach, lip, previous });
    }
    reaches.set(plan, hits);
  }
  let lo = 0, hi = hits.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (hits[mid].hit.time < time - RETURN_SECONDS) lo = mid + 1;
    else hi = mid;
  }
  // Ease in ahead of the strike and out afterwards. Avoid a sudden torso
  // jump from following the moving stick tip during a fast rebound.
  const sum = new Vector3();
  let weight = 0;
  const pivot = new Vector3(...body.torsoPivot);
  for (let i = lo; i < hits.length && hits[i].hit.time <= time + LEAN_SECONDS + EXTRA_LEAD; ++i) {
    const { hit, rest, approach, lip, previous }: Reach = hits[i];
    const side = hit.limb!;
    const shoulder = new Vector3(...body.roots[side]).sub(pivot);
    const offset = new Vector3(...body.gripOffsets[side]).add(new Vector3(...body.tipOffsets[side]));
    const [a,b] = body.lengths[side];
    // Give the returning sticks room in front of the shoulders after a
    // high, wide crossing. Use elapsed score time so a fast vertical tip
    // reversal cannot jerk the head back. Finish before the next hand hit.
    const elapsed = time - hit.time;
    if (elapsed > 0 && rest > RETURN_SECONDS && body.handFrames?.[side].palmReference === 'shaftHeading') {
      const width = Math.abs(hit.target[0] - body.roots[side][0]) / (a + b);
      const height = (hit.target[1] - body.roots[side][1]) / (a + b);
      const room = MathUtils.smoothstep(width, .75, 1.15) * MathUtils.smoothstep(height, -.3, .12)
        * MathUtils.smoothstep(rest, RETURN_SECONDS, .50);
      // Limit the added shoulder arc to 35 mm even on a long torso.
      const radius = Math.hypot(shoulder.y, shoulder.z);
      sum.x -= Math.min(.22, .035 / Math.max(radius, 1e-6)) * room * returnWeight(elapsed);
    }
    // As the high hand returns, follow it briefly with the shoulders
    // before the other hand crosses underneath. A wrist-only turn can
    // swing the returning shaft directly into the approaching stick.
    if (elapsed < 0 && previous && previous.limb !== side && body.handFrames?.[side].palmReference === 'shaftHeading') {
      const arm = a + b, sign = side ? 1 : -1;
      const interval = hit.time - previous.time, lead = Math.min(.11, interval / 2);
      const width = (x: number) => sign * (body.roots[side][0] - x) / arm;
      const transfer = MathUtils.smoothstep(width(hit.target[0]), 1.24, 1.48)
        * MathUtils.smoothstep(width(previous.target[0]), .75, 1.15)
        * MathUtils.smoothstep((previous.target[1] - hit.target[1]) / arm, .10, .36)
        * MathUtils.smoothstep(interval, .15, .25) * (1 - MathUtils.smoothstep(interval, .38, .68));
      sum.z += sign * .19 * transfer * (1 - MathUtils.smoothstep(Math.abs(elapsed + lead), 0, lead));
    }
    // A wide crossing needs an earlier approach on shorter arms. A
    // same-side stroke after a long rest can start with almost zero yaw,
    // so allow some room for the raised stick before the hands come down.
    const target = new Vector3(...(lip ?? hit.target)).sub(pivot);
    if (lip) offset.z -= STICK_PROFILE.terminal.at(-1)![0];
    const reach = a + b + offset.length();
    const lean = reachSwing(target, shoulder, (lip ? .956 : approach ? .91 : .985) * reach, .4);
    if (!lean.lengthSq()) continue;
    const lead = elapsed < 0 ? EXTRA_LEAD * MathUtils.smoothstep(target.distanceTo(shoulder) / reach, 1.05, 1.08) : 0;
    const w = (lip ? 1 : approach || 1) * (1 - MathUtils.smoothstep(Math.abs(elapsed), 0, LEAN_SECONDS + lead));
    sum.addScaledVector(lean, w);
    weight += w;
  }
  // The return can outlast the original 220 ms reach.
  return sum.lengthSq() ? sum.divideScalar(Math.max(weight, 1)) : undefined;
}

/** On a high, distant transfer the target can briefly pass beyond the
 * straight arm and stick. Bring the shoulder forward on its clavicle
 * before elbow flexion and wrist yaw both run out at full extension. */
function reserveReach(root: Vector3, tip: Vector3, offset: Vector3, torso: Quaternion, clavicle: Vec3,
  shift: Vector3, arm: number, room: number, hits: readonly Hit[], limb: number, time: number, support = 0) {
  const target = tip.clone().sub(root);
  const extension = (target.length() - offset.length()) / arm;
  // Let the wrist finish a low rebound before lifting the shoulder.
  const start = MathUtils.lerp(.023, .012, MathUtils.smoothstep(target.y / arm, -.10, .10));
  const phase = MathUtils.smoothstep(extension, 0.88, 1.18)
    * MathUtils.smoothstep((target.y - offset.y) / arm, -0.33, 0.1)
    * MathUtils.smoothstep(room, .30, .50)
    * freeTurn(hits, limb, time, start, .050) * (1 - support);
  if (!phase) return;
  const rest = new Vector3(...clavicle);
  const link = rest.clone().add(shift).applyQuaternion(torso);
  target.add(link);
  const angle = link.angleTo(target);
  const swing = 0.85 * phase * MathUtils.smoothstep(angle, .60, .95);
  if (!swing) return;
  const axis = link.clone().cross(target).normalize();
  const next = link.clone().applyAxisAngle(axis, Math.min(swing, angle));
  root.add(next).sub(link);
  shift.copy(next.applyQuaternion(torso.clone().invert())).sub(rest);
}

/** Reserve elbow bend from the uncorrected wrist in one swing about the tip.
 * Allow a little more rotation on a wide lateral return to avoid locking
 * the elbow at full extension on shorter arms. */
function accommodateGrip(target: Vector3, offset: Vector3, rotation: Quaternion, reach: number,
  natural: boolean, spread: number, shaftGap: number, nearest = 0, support = 0) {
  const freedom = MathUtils.smoothstep(nearest, .018, .080);
  const lift = natural ? MathUtils.smoothstep((target.y - offset.y) / reach, 0, .54) : 0;
  // A wrist far out to the side and near the shoulder's depth can leave
  // the forearm pointing across the grip during an otherwise easy return.
  const back = freedom * MathUtils.smoothstep((offset.z - target.z) / reach, .04, .15);
  const lateral = natural ? MathUtils.smoothstep(Math.abs(target.x - offset.x) / reach + .14 * back, .45, .82)
    * (1 - MathUtils.smoothstep((target.z - offset.z) / reach, .12, .45)) : 0;
  // A close target can leave the stick pointing back along the arm. Fold
  // the elbow further here so the wrist doesn't take the entire turn.
  const folded = natural && spread && target.lengthSq() < (1.3 * reach) ** 2
    ? MathUtils.smoothstep(-offset.clone().normalize().dot(target.clone().sub(offset).normalize()), .18, .65)
      * (1 - MathUtils.smoothstep(target.length() / reach, .8, 1.3)) : 0;
  // At the reach boundary a fully aligned stick has no remaining swing.
  // Ease the reserve out 2% of an arm length before that singularity.
  const room = Math.max(0, .965 - (target.length() - offset.length()) / reach);
  // A hard minimum abruptly arrests the wrist on the approach to a
  // distant cymbal. This smooth reserve stays below both limits.
  const demand = Math.max(.10 * lift, .18 * lateral * spread, .30 * folded * spread);
  const soft = demand * room / Math.max(1e-8, Math.hypot(demand, room));
  // A high stick can change from lift-limited to reach-limited mid-flight.
  // Round that corner locally, retaining the full reserve outside the join.
  const width = Math.min(.055, demand);
  const trim = width > 0 ? Math.max(0, width - Math.abs(demand - room)) ** 2 / (4 * width) : 0;
  const reserve = MathUtils.lerp(Math.min(demand, room) - lift * trim, soft, MathUtils.smoothstep(lateral * spread, 0, .30));
  const limit = MathUtils.lerp(Math.PI / 6, .66, Math.max(lateral * spread, support));
  // Round the onset of the reach correction on high or lateral swings.
  // The quadratic joins the free and constrained distances tangentially.
  const radius = (.985 - reserve) * reach;
  // A level reach to the side can exhaust the elbow reserve in a single
  // stroke. Widen the transition there, leaving a low wrist free to drop.
  const level = MathUtils.smoothstep((target.y - offset.y) / reach, -.25, -.12);
  // The tips may still be close as the shafts fan apart. If the wrist
  // trails behind the shoulder, start bending before the elbow locks.
  const trailing = lateral * MathUtils.smoothstep((offset.z - target.z) / reach, .04, .15)
    * MathUtils.smoothstep(shaftGap, .24, .33);
  const sideBand = lateralBand(.20 * trailing, (.08 + .09 * level) * lateral * spread, nearest);
  const band = reach * Math.max(.40 * freedom * folded * spread, sideBand, .08 * lift);
  const distance = target.distanceTo(offset);
  const overlap = band - Math.abs(distance - radius);
  const rounded = overlap > 0 ? Math.min(distance, radius) - overlap ** 2 / (4 * band) : radius;
  const axis = reachSwing(target, offset, rounded, limit);
  const angle = axis.length();
  if (!angle) return;
  const swing = new Quaternion().setFromAxisAngle(axis.normalize(), angle);
  rotation.premultiply(swing);
  offset.applyQuaternion(swing);
}

interface HeadStroke { hit: Hit; alternating: boolean; next?: Hit }
const gripLanes = new WeakMap<PerformancePlan, {
  hands: Hit[]; heads: HeadStroke[]; breaks: [number, number][]; spans: [number, number][]; bells: boolean;
  rolls: ReturnType<typeof snareRolls>; passages: ReturnType<typeof stickPassages>;
  crossings: ReturnType<typeof crossingSwings>; inward: ReturnType<typeof inwardSwings>;
}>();
const GRIP_WINDOW = .20;
const CUFF_RELEASE = .10;

function gripHits(plan: PerformancePlan) {
  let lanes = gripLanes.get(plan);
  if (!lanes) {
    const hands = plan.hits.filter(h => h.limb === 0 || h.limb === 1).sort((a, b) => a.time - b.time);
    const heads: HeadStroke[] = [];
    const spans: [number, number][] = [[Infinity, -Infinity], [Infinity, -Infinity]];
    const pending: (HeadStroke | undefined)[] = [];
    for (const [i, hit] of hands.entries()) {
      const limb = hit.limb!, span = spans[limb];
      const last = pending[limb];
      if (last) {
        last.next = hit;
        pending[limb] = undefined;
      }
      span[0] = Math.min(span[0], hit.time);
      span[1] = hit.time;
      if (!['snare', 'tomHigh', 'tomMid', 'tomLow'].includes(hit.instrument)) continue;
      const alternating = [hands[i - 1], hands[i + 1]].some(other => other && other.limb !== hit.limb
        && (other.pieceId ?? other.instrument) === (hit.pieceId ?? hit.instrument)
        && hit.time !== other.time && Math.abs(hit.time - other.time) < .24);
      const head = { hit, alternating };
      if (alternating) pending[limb] = head;
      heads.push(head);
    }
    lanes = { hands, heads, spans, breaks: handBreaks(plan, hands), rolls: snareRolls(hands), passages: stickPassages(hands),
      crossings: crossingSwings(plan), inward: inwardSwings(plan, hands),
      bells: hands.some(hit => hit.articulation === 'bell') };
    gripLanes.set(plan, lanes);
  }
  return lanes;
}

/** Last few centimetres of a reach on a very short arm. Limit the
 * horizontal shift along the seat by both planted ankles. Intersect the
 * ray with each leg's reach sphere and keep room for a bent knee. */
function seatedShift(body: RigProfile, pose: Float32Array, translation: Vector3, direction: Vector3, distance: number) {
  direction.setY(0).normalize();
  for (const limb of [2, 3]) {
    const sole = new Vector3(...body.gripOffsets[limb]).add(new Vector3(...body.tipOffsets[limb]))
      .applyQuaternion(new Quaternion().fromArray(pose, 57 + 4 * limb));
    const leg = new Vector3().fromArray(pose, 12 * limb + 9).sub(sole).sub(translation).sub(new Vector3(...body.roots[limb]));
    const [a, b] = body.lengths[limb], along = leg.dot(direction);
    const space = (.99 * (a + b)) ** 2 - leg.lengthSq();
    if (space <= 0) return;
    distance = Math.min(distance, along + Math.sqrt(along ** 2 + space), leg.length() - Math.abs(a - b) - 1e-6);
  }
  return direction.multiplyScalar(Math.max(0, distance));
}

/** Sustain one reach through a run on the bell. Release it early as
 * the same hand comes back to a nearer drum, before the elbow folds
 * against its own shoulder. All timing comes from score neighbours. */
function bellReach(body: RigProfile, hands: readonly Hit[], time: number, torso: Quaternion,
  shoulders: ReturnType<typeof shoulderReach>, clavicles: readonly (Vec3 | null)[]) {
  const window = .34;
  let lo = 0, hi = hands.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (hands[mid].time < time - window) lo = mid + 1;
    else hi = mid;
  }
  const targets = [new Vector3(), new Vector3()];
  const weights = [0, 0], near = [window, window], other = [window, window];
  for (let i = lo; i < hands.length && hands[i].time < time + window; ++i) {
    const hit = hands[i], side = hit.limb!, dt = Math.abs(time - hit.time);
    if (hit.articulation !== 'bell' || (side ? 1 : -1) * (hit.target[0] - body.roots[side][0]) <= 0) {
      other[side] = Math.min(other[side], dt);
      continue;
    }
    const amount = 1 - MathUtils.smoothstep(dt, .11, window);
    targets[side].addScaledVector(new Vector3(...hit.target), amount);
    weights[side] += amount;
    near[side] = Math.min(near[side], dt);
  }
  const side = weights[0] > weights[1] ? 0 : 1, lever = clavicles[side];
  const weight = Math.min(1, weights[side]) - Math.min(1, weights[1 - side]);
  if (!weight || !lever || body.handFrames?.[side].palmReference !== 'shaftHeading') return;
  const pivot = new Vector3(...body.torsoPivot!);
  const target = targets[side].divideScalar(weights[side]).sub(pivot);
  const root = new Vector3(...body.roots[side]).sub(pivot);
  const [a, b] = body.lengths[side];
  const reach = a + b + new Vector3(...body.gripOffsets[side]).add(new Vector3(...body.tipOffsets[side])).length();
  const phase = weight * MathUtils.smoothstep(target.distanceTo(root) / reach, .94, 1.01)
    * MathUtils.smoothstep(other[side] / Math.max(1e-6, other[side] + near[side]), .05, .74);
  if (!phase) return;
  const swing = reachSwing(target, root, .96 * reach, .4);
  const orientation = new Quaternion().setFromAxisAngle(swing.clone().normalize(), swing.length());
  torso.slerp(orientation, phase);
  const bone = new Vector3(...lever);
  const local = target.applyQuaternion(orientation.clone().invert()).sub(root).add(bone);
  const advance = reachSwing(local, bone, .96 * reach, .4);
  const arm = bone.clone().applyAxisAngle(advance.clone().normalize(), advance.length());
  shoulders.offsets[side].add(bone).lerp(arm, phase).setLength(bone.length()).sub(bone);
  const direction = local.sub(arm).applyQuaternion(orientation);
  const shift = MathUtils.clamp(direction.length() - .984 * reach, 0, .030) * phase;
  return { side, phase, direction, shift, reach };
}

/** A raised tip can run beyond the whole chain even though the bell
 * itself is reachable. Round the crest of that rebound in free flight
 * instead of locking the elbow and snapping the grip into alignment. */
function bellRebound(target: Vector3, root: Vector3, hands: readonly Hit[], time: number,
  support: NonNullable<ReturnType<typeof bellReach>>) {
  const { reach, phase, side } = support;
  const distance = target.distanceTo(root), limit = .95 * reach, width = .04 * reach;
  const overlap = distance - limit + width;
  if (overlap <= 0) return;
  const cut = overlap >= 2 * width ? distance - limit : overlap ** 2 / (4 * width);
  target.lerp(root, phase * freeTurn(hands, side, time, .012, .050) * cut / distance);
}

/** A low head directly ahead of one shoulder can trap that wrist against
 * the chest even on an isolated backbeat. Time both this opening and the
 * wider spread for alternating hands from the score. */
function headGrip(plan: PerformancePlan, body: RigProfile, limb: number, time: number) {
  const hits = gripHits(plan).heads;
  let lo = 0, hi = hits.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (hits[mid].hit.time < time - .45) lo = mid + 1;
    else hi = mid;
  }
  const root = body.roots[limb], reach = body.lengths[limb][0] + body.lengths[limb][1];
  let tail = 0, carry = 0, finish = 0, spread = 0, lowHead = 0, elbow = 0, outward = 0;
  for (let i = lo; i < hits.length && hits[i].hit.time <= time + GRIP_WINDOW; i++) {
    const { hit, alternating, next } = hits[i];
    if (hit.limb !== limb) continue;
    const across = (limb ? 1 : -1) * (root[0] - hit.target[0]) / reach;
    const low = (root[1] - hit.target[1]) / reach;
    const elapsed = Math.abs(hit.time - time);
    if (hit.articulation === 'center') {
      // Base this on the drum, so an accent raising the tip does not
      // release and recapture the elbow in the middle of a return.
      outward = Math.max(outward, MathUtils.smoothstep(-across, .20, .45) * MathUtils.smoothstep(low, .25, .55)
        * (1 - MathUtils.smoothstep(elapsed, .085, GRIP_WINDOW)));
    }
    if (alternating) {
      // Keep the wrist open from an alternating edge strike through a
      // quick crossover. The tips can still be close after the flam.
      // After a paired head stroke keep the waiting hand outside the
      // ribs while its partner crosses. Leave both contacts unchanged.
      if (hit.articulation === 'center' && next && time > hit.time) {
        const gap = MathUtils.smoothstep(next.time - hit.time, .45, .65);
        const hold = MathUtils.smoothstep(elapsed, .035, .130) * (1 - MathUtils.smoothstep(elapsed, .28, .45));
        tail = Math.max(tail, gap * hold * MathUtils.smoothstep(low, .25, .55));
      }
      if (hit.articulation === 'rimshotEdge' && next && next.time > hit.time && time > hit.time && time < next.time + CUFF_RELEASE) {
        const width = (limb ? 1 : -1) * (hit.target[0] - next.target[0]) / reach;
        const interval = next.time - hit.time;
        const phase = elapsed / interval;
        const travel = MathUtils.smoothstep(width, .35, .70) * MathUtils.smoothstep(interval, .075, .14)
          * (1 - MathUtils.smoothstep(interval, .17, GRIP_WINDOW)) * MathUtils.smoothstep(phase, 0, .55);
        carry = Math.max(carry, travel * (1 - MathUtils.smoothstep(phase, .68, 1)));
        // The sleeve follows the wrist through the destination and first rebound.
        finish = Math.max(finish, travel * (1 - MathUtils.smoothstep(Math.abs(time - next.time), .025, CUFF_RELEASE)));
      }
      spread += MathUtils.smoothstep(across, .08, .36) * MathUtils.smoothstep(low, .25, .55)
        * (1 - MathUtils.smoothstep(elapsed, .025, .14));
    }
    if (hit.articulation === 'center' || hit.articulation === 'rimshot') {
      lowHead += (1 - MathUtils.smoothstep(Math.abs(across), .17, .45)) * MathUtils.smoothstep(low, .20, .50)
        * (1 - MathUtils.smoothstep(elapsed, .065, .155));
      // Carry the elbow through successive strokes. The sleeve may graze
      // the flank even if the wrist already has room in front of the body.
      elbow += MathUtils.smoothstep(low, 0, .36) * (1 - MathUtils.smoothstep(across, .55, .90))
        * (1 - MathUtils.smoothstep(elapsed, .04, GRIP_WINDOW));
    }
  }
  return { outward, tail, carry, finish, alternating: Math.min(1, spread), lowHead: Math.min(1, lowHead), elbow: Math.min(1, elbow) };
}

/** A small model sits closer to the kit. On a low cross-body stroke the
 * original stick heading can then put its wrist behind the chest surface.
 * Turn about the fixed tip and give the elbow a lateral and forward bias.
 * Read both hands from the source pose, including when seeking backwards. */
function clearTorso(body: RigProfile, limb: number, pose: Float32Array, torso: Quaternion,
  target: Vector3, offset: Vector3, tool: Quaternion, opening: number, gap: number, shaftRoom: number, diverging: number,
  plan: PerformancePlan | null | undefined, time: number, pass: number,
  shoulders: ReturnType<typeof shoulderReach> | undefined) {
  const geometry = body.bodyGeometry;
  if (geometry?.source !== 'mesh-estimate') return;
  const side = limb ? 1 : -1, i = limb * 12, other = (1 - limb) * 12;
  const right = new Vector3(1, 0, 0).applyQuaternion(torso);
  right.y = 0;
  right.normalize();
  const front = new Vector3(-right.z, 0, right.x);
  const [a, b] = body.lengths[limb], reach = a + b;
  const across = -side * target.dot(right) / reach;
  const depth = target.dot(front) - offset.dot(front);
  // A thick jacket can put the torso centre ahead of the shoulder line.
  // Both depths come from the same rest pose, before the planned turn.
  const advance = Math.max(0, geometry.torso.center[2] - body.roots[limb][2]);
  // Reserve space for the oblique forearm as well as the wrist. The elbow
  // trails the wrist, so its sleeve can still catch the front of the torso.
  const clearance = advance + geometry.torso.halfExtents[2] + geometry.armRadii[limb][1];
  const margin = Math.min(.29, clearance + .05);
  // The opposite tip can rise much faster than its wrist on a rebound.
  // Fade over its forward travel in the kit, with a small allowance for
  // height, so a vertical snap alone won't jerk this hand backwards.
  const rise = pose[other + 10] - pose[i + 10];
  const lead = pose[other + 11] - pose[i + 11] + .2 * rise;
  const wristHeight = pose[i + 7] - pose[other + 7];
  const over = MathUtils.smoothstep(wristHeight, -.15, -.025)
    * (1 - MathUtils.smoothstep(lead, .15, .30));
  // Once the other stick clears the crossing both above and ahead, the
  // lower wrist can come forward again instead of retreating into the chest.
  const under = MathUtils.smoothstep(rise, .16, .34) * MathUtils.smoothstep(lead, .26, .40);
  // A pitched-up stick opens a path earlier than a level stick lifted
  // with its hand. Require more forward travel for this narrower opening.
  const pitchLift = rise + wristHeight;
  const pitched = MathUtils.smoothstep(rise, .08, .16) * MathUtils.smoothstep(lead, .31, .39)
    * MathUtils.smoothstep(pitchLift, 0, .11);
  // A raised hand can also carry a level shaft clear. Use wrist travel
  // for the gradual release, so a fast tip reversal cannot open it alone.
  const raised = MathUtils.smoothstep(-wristHeight, .02, .23)
    * MathUtils.smoothstep(pose[other + 8] - pose[i + 8], 0, .20)
    * MathUtils.smoothstep(lead, .12, .38);
  // During rebound the tip can clear the shoulder while the wrist still
  // crosses the chest. Keep the opening until both have risen.
  const crossingHeight = target.y - Math.max(0, offset.y);
  // Let a high crossing start its yaw earlier and use more of the arc.
  // A late, narrow turn can swing a folded elbow faster than the hand.
  const sweep = plan && rise < -.14 ? freeTurn(gripHits(plan).hands, limb, time, .04, .105)
    * MathUtils.smoothstep(-rise, .14, .24) : 0;
  const lanes = plan && gripHits(plan);
  const height = 1 - MathUtils.smoothstep(crossingHeight / reach, -.16, .4);
  const parting = Math.max(over, under, pitched, raised);
  const ordinaryWeight = MathUtils.smoothstep(across, MathUtils.lerp(.5, .15, sweep), MathUtils.lerp(1.02, 1.25, sweep))
    * height * opening * parting;
  const span = lanes ? crossingAt(lanes.crossings[limb], time) : undefined;
  const weight = span
    ? crossingTurn(span, time, ordinaryWeight, height * parting, shaftRoom, gap)
    : ordinaryWeight;
  // The lateral lever is the derivative of forward wrist travel under yaw.
  // Damping keeps the correction finite for a nearly forward-pointing shaft.
  const lever = Math.max(0, -side * offset.dot(right));
  const depthStart = .20 - .04 * MathUtils.smoothstep(geometry.torso.halfExtents[2], .108, .116);
  const { outward, tail, carry, finish, alternating, lowHead, elbow } = plan ? headGrip(plan, body, limb, time)
    : { outward: 0, tail: 0, carry: 0, finish: 0, alternating: 0, lowHead: 0, elbow: 0 };
  const [upper, lower] = geometry.armRadii[limb];
  const flare = finish * MathUtils.smoothstep(clearance, .19, .24) * MathUtils.smoothstep(lower - upper, 0, .025);
  const arrival = (shoulders?.arrival[limb] ?? 0) * MathUtils.smoothstep(clearance, .20, .24);
  const limit = .39 + .06 * MathUtils.smoothstep(clearance, depthStart, .24) + .10 * flare + .05 * arrival;
  const request = (margin - depth) * lever / (.01 + lever * lever);
  const crossing = weight * crossingYaw(request, limit, span, time);
  // Expand the horizontal torso ellipse by the sleeve radius. Fade the
  // turn as the wrist clears that envelope or approaches full extension.
  let sleeve = 0;
  // During a longer transfer the wrist can fold into the chest long
  // before the next head strike. Reuse the tip pivot if the sticks part.
  const free = lanes && time > lanes.spans[limb][0] && time < lanes.spans[limb][1] && opening && lever > .035
    ? freeTurn(lanes.hands, limb, time, .10, .32) * opening * MathUtils.smoothstep(lever, .035, .25) : 0;
  if (lowHead || free) {
    const r = geometry.armRadii[limb][1];
    const rx = geometry.torso.halfExtents[0] + r, rz = geometry.torso.halfExtents[2] + r;
    const wrist = target.clone().sub(offset);
    const x = wrist.dot(right) + body.roots[limb][0] - geometry.torso.center[0];
    if (rx > 0 && rz > 0) {
      const gap = (Math.hypot(x / rx, (depth - advance) / rz) - 1) * Math.min(rx, rz);
      // A flared cuff can touch the chest before the wrist reaches the
      // low head. Start opening earlier without raising the yaw limit.
      const cuffLead = .040 * lowHead * MathUtils.smoothstep(lower - upper, 0, .015);
      sleeve = Math.max(lowHead, free) * shaftRoom * (1 - MathUtils.smoothstep(gap, -.025, .070 + cuffLead))
        * (1 - MathUtils.smoothstep(wrist.length() / reach, .74, .95));
    }
  }
  // For a low roll, estimate the lateral distance from the shoulder to
  // the outside of the sleeve. Limit the turn on a shallow chest.
  const overhang = geometry.torso.halfExtents[0] + geometry.armRadii[limb][1]
    - side * (body.roots[limb][0] - geometry.torso.center[0]);
  const spread = MathUtils.clamp(Math.min(overhang / Math.max(1e-6, offset.length()), (margin - .16) * 4.5), 0, .4);
  // Hold the upper stick open as the opposite hand passes underneath.
  // Tip the advancing stick up so its butt drops below the crossing shaft.
  // While the other hand descends, turn the lower stick around its tip
  // before it approaches the chest. Release into the normal impact yaw.
  const transfer = (shoulders?.under[limb] ?? 0) * MathUtils.smoothstep(lever, 0, .24);
  // Carry the yaw across the handover from a crossing into alternating
  // strokes. A hard maximum can reverse the wrist at the crossover.
  const yaw = Math.min(Math.max(limit, .40), Math.hypot(crossing, alternating * spread));
  const idle = tail && tail * shaftRoom * MathUtils.smoothstep(overhang, .05, .09)
    * (1 - MathUtils.smoothstep(depth, .10, .18))
    * (1 - MathUtils.smoothstep(side * target.clone().sub(offset).dot(right), .08, .17));
  const underpass = .36 + .075 * (1 - MathUtils.smoothstep(depth, .075, .14)) * MathUtils.smoothstep(rise, -.14, .025);
  const ordinary = MathUtils.lerp(Math.max(yaw, .23 * sleeve, .14 * idle), underpass, transfer);
  const spreadAngle = MathUtils.lerp(ordinary, Math.max(ordinary, .40), carry * shaftRoom);
  const ordinaryAngle = MathUtils.lerp(spreadAngle, pass > 0 ? .34 : .30, Math.abs(pass));
  const inward = lanes && crossingAt(lanes.inward[limb], time);
  const leadArm = inward ? inwardTurn(inward, time, a, b, advance, pose[i + 8] - pose[53], shaftRoom, gap) : 0;
  const angle = -side * MathUtils.lerp(ordinaryAngle, .70, leadArm);
  if (angle) {
    // Keep the lower shaft below the opposing butt. Ease out as soon
    // as the other wrist itself lifts, even on a level rebound.
    // Avoid turning a waiting grip all the way over and back when a
    // passing stick releases it for just a moment.
    const passRoom = MathUtils.smoothstep(lead, .28, .30) * (1 - MathUtils.smoothstep(rise, .16, .26))
      * (1 - MathUtils.smoothstep(-wristHeight, .03, .09));
    const wait = lanes && passRoom > .15 && time > lanes.spans[limb][0] && time < lanes.spans[limb][1]
      ? freeTurn(lanes.hands, limb, time, .16, .24) * MathUtils.smoothstep(pose[i + 1] - pose[i + 10], .16, .28)
        * (freeTurn(lanes.hands, 1 - limb, time, .08, .13) - freeTurn(lanes.hands, 1 - limb, time, .18, .25)) : 0;
    const lowPass = wait ? MathUtils.lerp(passRoom, .15 + .1 * Math.tanh((passRoom - .15) / .1), wait) : passRoom;
    // On a shared head, yaw alone preserves the planned strike pitch.
    const tilt = (-.2 + .4 * lowPass) * (1 - Math.max(alternating, lowHead));
    const axis = new Vector3(0, 1, 0).addScaledVector(front, tilt * (1 - Math.abs(pass)))
      .addScaledVector(right, side * 1.3 * Math.max(0, -pass)).normalize();
    const swing = new Quaternion().setFromAxisAngle(axis, angle);
    tool.premultiply(swing);
    offset.applyQuaternion(swing);
  }
  // During a paired return, a tip passing under the other shaft can
  // drop and rise while the wrist stays well in front of the chest.
  // Share that vertical turn with the stick about the fixed tip.
  if (transfer && depth > .10) {
    const weight = MathUtils.smoothstep(depth, .10, .24) * transfer * .60;
    const axis = offset.clone().cross(new Vector3(0, 1, 0));
    if (axis.lengthSq() > 1e-12) {
      const pitch = .18 * Math.tanh((target.y - offset.y) * weight / (.18 * offset.length()));
      const swing = new Quaternion().setFromAxisAngle(axis.normalize(), pitch);
      tool.premultiply(swing);
      offset.applyQuaternion(swing);
    }
  }
  // A low outside wrist can still graze the ribcage when the tips play
  // close together. Check the cuff after the crossing turn. Diverging
  // shafts leave room to swing it out without changing the strike pitch.
  if (lanes && diverging && lower > .04 && overhang > .075) {
    const wrist = target.clone().sub(offset);
    const lateral = side * wrist.dot(right);
    const depth = wrist.dot(front) - advance;
    const currentLever = -side * offset.dot(right);
    // Hold the opening as a flared cuff passes the shoulder. A small
    // change in reach can otherwise release and reapply the turn. Retain
    // the reach reserve for large overhangs and longer yaw levers.
    const hold = MathUtils.smoothstep(lower - upper, 0, .014)
      * (1 - MathUtils.smoothstep(overhang, .11, .14)) * (1 - MathUtils.smoothstep(currentLever, .20, .24));
    const yaw = .21 * diverging * MathUtils.smoothstep(lower, .04, .06) * MathUtils.smoothstep(overhang, .075, .10)
      * MathUtils.smoothstep(-wrist.y / reach, .28, .55)
      * (1 - MathUtils.smoothstep(wrist.length() / reach, .76 + .08 * hold, .96 + .04 * hold))
      * (1 - MathUtils.smoothstep(lateral - overhang, -.05, .15)) * MathUtils.smoothstep(lateral + .025 * hold, -.025, .065)
      * (1 - MathUtils.smoothstep(depth, .10, .22)) * MathUtils.smoothstep(currentLever, .04, .22)
      * freeTurn(lanes.hands, limb, time, .02, .11, span)
      * (1 - freeTurn(lanes.hands, 1 - limb, time, .16, .24));
    if (yaw) {
      const swing = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -side * yaw);
      tool.premultiply(swing);
      offset.applyQuaternion(swing);
    }
  }
  const near = 1 - MathUtils.smoothstep((target.dot(front) - offset.dot(front)) / reach, .44, .98);
  // Carry the elbow forward with the crossing wrist, fading both over
  // the same range so the forearm does not sweep through the torso.
  const room = (.42 + .20 * MathUtils.smoothstep(upper - lower, 0, .016))
    * elbow * MathUtils.smoothstep(geometry.torso.halfExtents[2], .12, .14)
    * MathUtils.smoothstep(overhang, .065, .11);
  const openingBias = room + .45 * leadArm;
  const bias = right.multiplyScalar(side * (.3 + .65 * sleeve + openingBias))
    .addScaledVector(front, (.3 + .75 * weight) * near + openingBias);
  return { bias, outward };
}

/** Transport the native elbow/knee bend instead of choosing a new plane from
 * the avatar's rest pose. The answer has no preceding-frame dependency. */
function bendPole(pose: Float32Array, limb: number, direction: Vector3, source: RigProfile) {
  const i = limb * 12;
  const origin = new Vector3().fromArray(pose, i);
  const axis = new Vector3().fromArray(pose, i + 6).sub(origin).normalize();
  const bend = new Vector3().fromArray(pose, i + 3).sub(origin);
  bend.addScaledVector(axis, -axis.dot(bend));
  if (bend.lengthSq() < 1e-10 || direction.lengthSq() < 1e-10) return new Vector3(...source.bendPoles[limb]);
  return bend.applyQuaternion(new Quaternion().setFromUnitVectors(axis, direction.normalize()));
}

/** Roll a natural grip around the fixed shaft. The signed derivative of
 * hand/forearm alignment is shaft · (hand × forearm). Use one bounded step,
 * then transport the elbow along the new shoulder-to-wrist direction. */
function relaxGrip(body: RigProfile, limb: number, root: Vector3, middle: Vector3, end: Vector3,
  offset: Vector3, tool: Quaternion, forward: Vector3, pass: number, room: number, free: number, transfer: number) {
  const frame = body.handFrames?.[limb];
  if (frame?.palmReference !== 'shaftHeading' || !frame.palmRollRange) return;
  const [a, b] = body.lengths[limb], reach = a + b;
  const arm = end.clone().sub(root), distance = arm.length();
  if (distance >= .99 * reach || distance <= Math.abs(a - b) + 1e-6) return;
  const forearm = end.clone().sub(middle).normalize();
  // A deliberately lowered wrist needs less axial roll while passing
  // underneath. Full roll can snap back as the elbow reaches extension.
  const weight = MathUtils.smoothstep(forward.angleTo(forearm), .30, .98) * (1 - .46 * Math.max(0, -pass));
  if (!weight) return;
  const shaft = new Vector3(...body.tipOffsets[limb]).applyQuaternion(tool).normalize();
  const side = new Vector3(shaft.z, 0, -shaft.x).multiplyScalar(frame.desiredPalm[0]);
  const palm = new Vector3(...frame.palm).applyQuaternion(new Quaternion(...body.contactRotations[limb]).invert()).applyQuaternion(tool);
  const current = Math.atan2(shaft.dot(side.clone().cross(palm)), side.dot(palm));
  const [low, high] = frame.palmRollRange;
  const slope = shaft.dot(forward.clone().cross(forearm));
  // Ease into roll across the full slope range in mid-stroke. A folded
  // arm amplifies small rolls at the elbow, and an extended arm has
  // little room left for the wrist to turn around the shaft.
  const extension = distance / reach;
  const onset = .08 * (1 - MathUtils.smoothstep(extension, .56, .66))
    + .05 * MathUtils.smoothstep(extension, .70, .92);
  // With little load on the grip, avoid a late axial kick as the
  // shafts separate. Release the roll on long, unobstructed returns.
  const light = transfer * MathUtils.smoothstep(room, .10, .20) * (1 - MathUtils.smoothstep(room, .30, .45))
    * (1 - MathUtils.smoothstep(weight, .15, .30));
  const release = transfer * free * MathUtils.smoothstep(room, .40, .55) * MathUtils.smoothstep(extension, .60, .75);
  const confidence = MathUtils.smoothstep(side.length(), .06, .24)
    * MathUtils.smoothstep(Math.abs(slope), MathUtils.lerp(onset, .08, light), .18) * (1 - .8 * release)
    * (1 - MathUtils.smoothstep(extension, .985, .99));
  const step = MathUtils.clamp(2 * slope, -.68, .68) * weight * confidence;
  let roll = MathUtils.clamp(step, Math.min(0, low - current), Math.max(0, high - current));
  // Avoid folding an already short arm. A conservative bound on the increase
  // in squared reach follows from 1 - cos(x) <= x²/2 and |sin(x)| <= |x|.
  const tangent = shaft.clone().cross(offset), opening = -arm.dot(tangent);
  roll *= Math.max(MathUtils.smoothstep(distance / reach, .60, .76),
    MathUtils.smoothstep(opening * roll / (reach * reach), -.003, .004));
  const radial = tangent.cross(shaft);
  const growth = Math.max(0, arm.clone().add(offset).dot(radial)) * roll * roll + Math.max(0, 2 * opening * roll);
  if (growth > 0) roll *= Math.min(1, ((.99 * reach) ** 2 - distance ** 2) / growth);
  if (!roll) return;
  const swing = new Quaternion().setFromAxisAngle(shaft, roll);
  const wrist = end.clone().add(offset).sub(offset.applyQuaternion(swing));
  if (wrist.distanceTo(root) <= Math.abs(a - b) + 1e-6) return;
  tool.premultiply(swing);
  forward.applyQuaternion(swing);
  end.copy(wrist);
  const axis = end.clone().sub(root).normalize();
  const pole = middle.clone().sub(root).applyQuaternion(new Quaternion().setFromUnitVectors(arm.normalize(), axis));
  const elbow = solveBentChain(root, end, [a, b], pole).sub(root);
  // Dampen upward drift using the vertical component of elbow motion per
  // radian of swivel. The denominator stays finite at a vertical arm.
  const lift = axis.clone().cross(elbow).y / a;
  const elevation = Math.acos(MathUtils.clamp((root.y - middle.y) / a, -1, 1));
  const rise = (root.y + elbow.y - middle.y) / a + .10 * Math.abs(roll) * MathUtils.smoothstep(elevation, .78, 1.39);
  const swivel = -lift * Math.max(0, rise) / (.06 + lift * lift);
  middle.copy(elbow.applyAxisAngle(axis, MathUtils.clamp(swivel, -.22, .22))).add(root);
}

/** Let a high elbow settle around the shoulder-to-wrist axis. The vertical
 * derivative vanishes for straight reaches and vertical axes. Leave a low
 * wrist or a large existing wrist bend alone. */
function settleElbow(root: Vector3, middle: Vector3, end: Vector3, forward: Vector3, upper: number, lower: number) {
  const high = MathUtils.smoothstep((middle.y - root.y) / upper, -.20, .35)
    * MathUtils.smoothstep((end.y - root.y) / (upper + lower), -.22, .12);
  if (!high) return;
  const bend = end.clone().sub(middle).angleTo(forward);
  const room = 1 - MathUtils.smoothstep(bend, .60, .90);
  if (!room) return;
  const arm = middle.clone().sub(root), axis = end.clone().sub(root).normalize();
  const slope = axis.clone().cross(arm).y / upper;
  const angle = -MathUtils.clamp(slope, -.40, .40) * high * room;
  middle.copy(arm.applyAxisAngle(axis, angle)).add(root);
}

const surfaceHits = new WeakMap<PerformancePlan, ContactEvent[][]>();

// Coordinate both grips on a paired return before solving the arms.
// Keep the tip fixed. The upper stick and the passing forearm leave
// room for each other, then the shoulder follows into the chord.
function passSticks(shoulders: ReturnType<typeof shoulderReach>, limb: number,
  pose: Float32Array, tool: Quaternion, freedom: number, delta: Vector3, lever: Vector3, arm: number) {
  const { under, waiting, open, liftOver } = shoulders, other = 1 - limb;
  const up = new Vector3(0, 1, 0), side = limb ? -1 : 1;
  let yaw = .07 * under[other] + .16 * liftOver[other];
  if (open[limb]) {
    const keep = .45 * under[limb] + .05 * waiting[limb];
    if (keep) tool.slerp(new Quaternion().fromArray(pose, 57 + limb * 4), freedom * keep);
    // Allow less outward rotation when the lower arm is already extended.
    const extension = delta.distanceTo(lever.clone().applyQuaternion(tool)) / arm;
    yaw += (.15 + .03 * liftOver[limb]) * open[limb] * (1 - MathUtils.smoothstep(extension, .66, .84));
  }
  if (yaw) tool.premultiply(new Quaternion().setFromAxisAngle(up, side * yaw * freedom));
  const pitch = .17 * waiting[other] + .10 * liftOver[other] + .06 * liftOver[limb];
  if (pitch) {
    const axis = new Vector3(0, 0, 1).applyQuaternion(tool).cross(up);
    if (axis.lengthSq() > 1e-12) {
      tool.premultiply(new Quaternion().setFromAxisAngle(axis.normalize(), pitch * freedom));
    }
  }
}

/** Before/after a lip or bead strike the shared rig may adjust its grip for reach.
 * Transfer the fixed point on the shaft across that swing, fading to the
 * ordinary tip anchor outside the contact. No per-avatar plan or IK search. */
function surfaceAnchor(plan: PerformancePlan, limb: number, time: number) {
  let lanes = surfaceHits.get(plan);
  if (!lanes) {
    lanes = [0, 1].map(hand => (plan.contactEvents ?? []).filter(event =>
      event.limb === hand && event.status === 'planned' && (event.toolPart === 'stickShoulder' || event.toolPart === 'stickBead')
    ).sort((a, b) => a.time - b.time));
    surfaceHits.set(plan, lanes);
  }
  const events = lanes[limb];
  let low = 0, high = events.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (events[mid].time < time) low = mid + 1;
    else high = mid;
  }
  const prev = events[low - 1], next = events[low];
  const event = prev && (!next || time - prev.time <= next.time - time) ? prev : next;
  if (!event?.localNormal || Math.abs(event.time - time) >= .045) return;
  const part = event.toolPart, normal = event.localNormal;
  if (part !== 'stickBead' && part !== 'stickShoulder') return;
  const window = prev && next ? Math.min(.045, .5 * (next.time - prev.time)) : .045;
  const weight = 1 - MathUtils.smoothstep(Math.abs(time - event.time), 0, window);
  const offset = (tool: Quaternion) => stickSurfaceOffset(new Vector3(0, 0, 1).applyQuaternion(tool).toArray(), normal, part);
  return { weight, offset, bead: part === 'stickBead' ? event : undefined };
}

// During a catch, aim the performer's hand at the rim. The stick stays
// in its calibrated socket as the wrist moves.
function catchTarget(pose: Float32Array, body: RigProfile, { grab, reach }: ActiveGrab) {
  const limbId = grab.limb, frame = body.handFrames?.[limbId];
  if (!frame || !reach) return;
  const forward = new Vector3(...frame.forearm).applyQuaternion(new Quaternion(...body.contactRotations[limbId]).invert());
  const offset = new Vector3(...body.gripOffsets[limbId]).addScaledVector(forward, .016)
    .applyQuaternion(new Quaternion().fromArray(pose, 57 + limbId * 4));
  return { limbId, reach, catchWrist: new Vector3(...grab.edge).sub(offset) };
}

/** Adapt the presentation only. Physical anchors remain fixed even if
 * the chain saturates, so attached-marker inspection reports the residual. */
function attachPose(pose: Float32Array, source: RigProfile, body: RigProfile, leans: Vector3[], cross?: Vector3,
  plan?: PerformancePlan | null, time = 0, clavicles?: readonly (Vec3 | null)[], grab?: ActiveGrab,
  cuffExtensions?: readonly [number, number]) {
  if (![73, RIG_POSE_FLOATS].includes(pose.length) || !pose.every(Number.isFinite)) throw new Error('Humanoid pose requires 73 or 77 finite floats.');
  const result = pose.slice();
  const torso = pose.length === 77 ? new Quaternion().fromArray(pose, 73) : new Quaternion();
  const lanes = plan && pose.length === 77 && body.torsoPivot && clavicles ? gripHits(plan) : undefined;
  const roll = lanes && snareRollAt(lanes.rolls, time);
  const rest = lanes && clavicles?.[0] && clavicles[1] ? restMotion(lanes.breaks, time, pose, body) : undefined;
  const shoulders = lanes && clavicles && shoulderReach(body, clavicles, lanes.hands, time, rest?.weight);
  const translation = new Vector3().fromArray(pose, 48).sub(new Vector3(...source.pelvis));
  const catchPose = pose.length === 77 && body.torsoPivot && grab ? catchTarget(pose, body, grab) : undefined;
  let support: ReturnType<typeof bellReach>, carry: number[] | undefined;
  if (pose.length === 77) {
    const facing = new Vector3(0, 0, 1).applyQuaternion(torso);
    const yaw = Math.atan2(facing.x, facing.z), lean = leans[yaw < 0 ? 0 : 1];
    // Spread the added tilt over a wider turn. A short torso should not
    // throw the shoulders to full extension on a small change in facing.
    const turn = lean.clone().multiplyScalar(MathUtils.smoothstep(Math.abs(yaw), 0, .16));
    if (cross) turn.add(cross);
    if (shoulders) {
      turn.y += shoulders.yaw;
      turn.x += shoulders.lean;
    }
    const reach = lanes && shoulders && clavicles && plan
      ? followPhrase(body, clavicles, plan, lanes.hands, time, turn, shoulders.offsets, rest?.weight) : undefined;
    if (rest) turn.x += rest.tilt;
    const angle = Math.min(.4, turn.length());
    if (angle > 0) torso.premultiply(new Quaternion().setFromAxisAngle(turn.normalize(), angle));
    if (reach) {
      torso.slerp(reach.goal, reach.blend);
      carry = reach.carry;
    }
    if (lanes?.bells && shoulders && clavicles) {
      support = bellReach(body, lanes.hands, time, torso, shoulders, clavicles);
      if (support?.shift) {
        const shift = seatedShift(body, pose, translation, support.direction, support.shift);
        if (shift) {
          translation.add(shift);
          for (const j of [48, 51, 54]) new Vector3().fromArray(result, j).add(shift).toArray(result, j);
        }
      }
    }
    if (catchPose && body.torsoPivot) {
      const { limbId, reach, catchWrist } = catchPose;
      const pivot = new Vector3(...body.torsoPivot);
      const shoulder = new Vector3(...body.roots[limbId]).sub(pivot);
      if (shoulders) shoulder.add(shoulders.offsets[limbId]);
      const [upper, lower] = body.lengths[limbId];
      const swing = reachSwing(catchWrist.clone().sub(translation).sub(pivot),
        shoulder.applyQuaternion(torso), .97 * (upper + lower), .32);
      const angle = swing.length() * reach;
      if (angle) torso.premultiply(new Quaternion().setFromAxisAngle(swing.normalize(), angle));
    }
    torso.toArray(result, 73);
  }
  for (const [i, key] of (['pelvis', 'chest', 'head'] as const).entries()) {
    for (let j = 0; j < 3; j++) result[48 + i * 3 + j] += body[key][j] - source[key][j];
  }
  // Leave the planned shaft approach alone when the tips come together.
  // Both arms use the same unmodified pose, independent of evaluation order.
  const left = new Vector3().fromArray(pose, 9), right = new Vector3().fromArray(pose, 21);
  const gap = left.distanceTo(right);
  const spread = MathUtils.smoothstep(gap, .18, .54);
  // Count-in contacts use the middle of each shaft. Widely separated
  // tips can still be touching there, so fade yaw about the tip as well.
  const midpoint = (point: Vector3, limb: number) => {
    const back = .5 * (source.tipOffsets[limb][2] + STICK_PROFILE.buttLength);
    return point.add(new Vector3(0, 0, -back).applyQuaternion(new Quaternion().fromArray(pose, 57 + 4 * limb)));
  };
  const shaftGap = midpoint(left, 0).distanceTo(midpoint(right, 1));
  const diameter = 2 * STICK_PROFILE.terminal.at(-1)![1];
  const shaftRoom = MathUtils.smoothstep(shaftGap, diameter, .08);
  // On a wide crossing the tips stay apart while the shaft midpoints
  // briefly converge at impact. Hold the wrist open through that dip.
  // A shaft contact still suppresses the correction completely.
  const clearance = MathUtils.lerp(.08, .04, MathUtils.smoothstep(gap, .24, .35));
  // Spread yaw over more of the approach and rebound to soften elbow
  // reversals while the tips are moving quickly past one another.
  const clear = MathUtils.smoothstep(shaftGap, diameter, clearance);
  const opening = MathUtils.smoothstep(gap, .11, .44) * clear;
  const separated = MathUtils.smoothstep(gap, .14, .42) * clear;
  const room = Math.min(gap, shaftGap);
  const diverging = (1 - opening) * MathUtils.smoothstep(shaftGap, .14, .24);
  let sliding = 0;
  for (let limb = 0; limb < 4; limb++) {
    const i = limb * 12, q = 57 + limb * 4;
    const root = new Vector3(...body.roots[limb]);
    if (limb < 2 && body.torsoPivot) {
      if (shoulders) root.add(shoulders.offsets[limb]);
      const pivot = new Vector3(...body.torsoPivot);
      root.sub(pivot).applyQuaternion(torso).add(pivot);
    }
    root.add(translation);
    const target = new Vector3().fromArray(pose, i + 9);
    const tool = new Quaternion().fromArray(pose, q);
    const slide = limb < 2 ? stickGripSlide(pose, source, limb) : 0;
    const lever = new Vector3(...body.gripOffsets[limb]).add(new Vector3(...body.tipOffsets[limb]));
    lever.z -= slide;
    const offset = lever.clone().applyQuaternion(tool);
    const lengths = body.lengths[limb];
    const frame = limb < 2 ? body.handFrames?.[limb] : undefined;
    // An isolated strike has no return to blend into.
    const span = lanes?.spans[limb];
    const transfer = span && span[0] < span[1] ? 1 - (roll?.hold ?? 0) : 0;
    const pass = (limb ? 1 : -1) * (shoulders?.pass ?? 0);
    let supportArm: ReturnType<typeof clearTorso>, fold = 0;
    if (limb < 2) {
      if (support?.side === limb && lanes && !slide) {
        bellRebound(target, root, lanes.hands, time, support);
        target.toArray(result, i + 9);
      }
      const natural = frame?.palmReference === 'shaftHeading', clavicle = clavicles?.[limb];
      if (natural && lanes && shoulders && clavicle && !slide) {
        reserveReach(root, target, offset, torso, clavicle, shoulders.offsets[limb], lengths[0] + lengths[1],
          room, lanes.hands, limb, time, carry?.[limb]);
      }
      const delta = target.clone().sub(root);
      const anchor = plan && surfaceAnchor(plan, limb, time);
      const before = anchor?.offset(tool);
      // A free bead can complete the yaw earlier than an anchored shoulder.
      const lead = .8 * transfer * MathUtils.smoothstep(gap, .25, .36) * (1 - MathUtils.smoothstep(anchor?.weight ?? 0, 0, .4));
      const yaw = MathUtils.lerp(opening, separated, lead);
      if (natural) supportArm = clearTorso(body, limb, pose, torso, delta, offset, tool, yaw, gap, shaftRoom, diverging,
        plan, time, pass, shoulders);
      if (rest) restGrip(body, limb, target, offset, tool, rest.grip);
      if (natural && plan && body.bodyGeometry?.source === 'mesh-estimate') {
        carryRimPitch(gripHits(plan).hands, plan.kit, limb, time, pose, tool, offset);
      }
      const current = anchor?.offset(tool);
      if (anchor && before && current) {
        // Swing about the supported section, using its shorter wrist lever.
        // Rotating about the bead first could leave a short arm overextended.
        const pivot = new Vector3(...before).multiplyScalar(anchor.weight);
        const link = offset.clone().addScaledVector(new Vector3(...current), -anchor.weight);
        accommodateGrip(delta.sub(pivot), link, tool, lengths[0] + lengths[1], natural, spread, shaftGap);
        const bead = anchor.bead;
        if (plan && bead) {
          const piece = plan.kit.find(p => p.id === bead.pieceId);
          const head = resolveContactEvent(bead, plan.kit);
          if (piece && head) carryBeadPitch(piece, head.position, new Quaternion().fromArray(pose, q), tool, anchor.weight);
        }
        offset.copy(lever).applyQuaternion(tool);
        const after = anchor.offset(tool);
        if (after) {
          target.sub(pivot).addScaledVector(new Vector3(...after), anchor.weight);
          target.toArray(result, i + 9);
        }
      } else accommodateGrip(delta, offset, tool, lengths[0] + lengths[1], natural, spread, shaftGap,
        natural && lanes && !slide ? nearestStrike(lanes.hands, limb, time, .080) : 0, slide ? 0 : carry?.[limb]);
      if (natural && frame && plan && !slide) {
        const heading = new Vector3(...frame.forearm)
          .applyQuaternion(new Quaternion(...body.contactRotations[limb]).invert()).applyQuaternion(tool);
        const grips = gripHits(plan);
        fold = easeWrist(target.clone().sub(root), offset, tool, heading, lengths, grips.hands,
          limb, time, gap, shaftGap, crossingAt(grips.crossings[limb], time));
        if (shoulders && (shoulders.open[limb] || shoulders.under[1 - limb])) {
          passSticks(shoulders, limb, pose, tool, 1 - (anchor?.weight ?? 0),
            target.clone().sub(root), lever, lengths[0] + lengths[1]);
          offset.copy(lever).applyQuaternion(tool);
        }
      }
      if (natural && plan && !slide && !anchor) {
        openTightFold(target.clone().sub(root), offset, tool, lengths, gripHits(plan).hands, limb, time, room);
      }
      if (slide > 0) {
        sliding |= 1 << limb;
        // Fade ordinary yaw accommodation during a regrip. Keep the
        // planned hinge and shaft heading through the entire supported run.
        const weight = MathUtils.smoothstep(slide, 0, CROSS_STICK_SLIDE);
        tool.slerp(new Quaternion().fromArray(pose, q), weight);
        target.lerp(new Vector3().fromArray(pose, i + 9), weight).toArray(result, i + 9);
        offset.copy(lever).applyQuaternion(tool);
      }
    }
    const end = target.sub(offset);
    const pole = bendPole(pose, limb, end.clone().sub(root), source);
    const forward = frame && new Vector3(...frame.forearm).applyQuaternion(new Quaternion(...body.contactRotations[limb]).invert()).applyQuaternion(tool);
    if (forward) {
      pole.normalize();
      if (supportArm) {
        const { bias, outward } = supportArm;
        // For close alternating strokes the avatar's straight-wrist plane
        // should carry more of the turn while the reference pole changes.
        const close = lanes ? transfer * freeTurn(lanes.hands, limb, time, .012, .035)
          * MathUtils.smoothstep(end.distanceTo(root) / (lengths[0] + lengths[1]), .50, .72)
          * MathUtils.smoothstep(shaftGap, .15, .24) * (1 - MathUtils.smoothstep(shaftGap, .30, .35))
          * MathUtils.smoothstep(gap, .012, .05) * (1 - MathUtils.smoothstep(gap, .16, .21)) : 0;
        bias.addScaledVector(forward, -.8 - .18 * close).clampLength(0, .85).multiplyScalar(1 + .25 * close);
        // Bound opposition along the unit pole to preserve its hemisphere.
        bias.addScaledVector(pole, Math.max(0, -.85 - pole.dot(bias)));
        pole.add(bias);
        if (outward && !slide) guideSideStroke(pole, root, end, torso, limb, outward * shaftRoom);
      } else pole.addScaledVector(forward, -.8);
    }
    const middle = solveBentChain(root, end, lengths, pole);
    if (forward) {
      const free = lanes && span && time > span[0] && time < span[1]
        ? freeTurn(lanes.hands, limb, time, .12, .22) : 0;
      relaxGrip(body, limb, root, middle, end, offset, tool, forward, pass, room, free, transfer);
    }
    if (forward && frame?.palmReference === 'shaftHeading') settleElbow(root, middle, end, forward, lengths[0], lengths[1]);
    if (fold) settleFold(root, middle, end, new Vector3().fromArray(result, i + 9), tool, lengths[0], fold);
    root.toArray(result, i); middle.toArray(result, i + 3); end.toArray(result, i + 6);
    tool.toArray(result, q);
  }
  const freedom = lanes && plan && clavicles && !sliding && !catchPose
    ? armFreedom(body, clavicles, plan, lanes.hands, time) : 0;
  if (lanes && freedom) guidePassage(result, body, lanes.passages, time, freedom, cuffExtensions);
  lowerElbows(result, body, torso, shoulders?.offsets, rest?.weight, roll?.weight ? roll : undefined, lanes?.hands, time);
  if (lanes) for (let limb = 0; limb < 2; limb++) {
    if (!(sliding & (1 << limb))) freeCuff(result, body, limb, torso, lanes.hands, time, gap, shaftGap);
  }
  if (lanes && freedom) easeSleeves(result, body, torso, lanes.hands, lanes.spans, time, freedom, cuffExtensions);
  if (catchPose) {
    const { limbId, reach, catchWrist } = catchPose;
    const i = limbId * 12, q = 57 + limbId * 4;
    const root = new Vector3().fromArray(result, i);
    const wrist = new Vector3().fromArray(result, i + 6).lerp(catchWrist, reach);
    const pole = new Vector3().fromArray(result, i + 3).sub(root);
    const clavicle = clavicles?.[limbId];
    if (clavicle && shoulders) {
      const link = new Vector3(...clavicle).add(shoulders.offsets[limbId]).applyQuaternion(torso);
      const origin = root.clone().sub(link);
      const [upper, lower] = body.lengths[limbId];
      const swing = reachSwing(catchWrist.clone().sub(origin), link, .98 * (upper + lower), .85);
      const angle = swing.length() * reach;
      if (angle) root.copy(origin).add(link.applyAxisAngle(swing.normalize(), angle)).toArray(result, i);
    }
    const middle = solveBentChain(root, wrist, body.lengths[limbId], pole);
    const tool = new Quaternion().fromArray(result, q).slerp(new Quaternion().fromArray(pose, q), reach);
    middle.toArray(result, i + 3);
    wrist.toArray(result, i + 6);
    tool.toArray(result, q);
    new Vector3(...body.gripOffsets[limbId]).add(new Vector3(...body.tipOffsets[limbId]))
      .applyQuaternion(tool).add(wrist).toArray(result, i + 9);
  }
  return result;
}

/** The reference owns the planning profile only. The imported model owns the
 * single visible hierarchy, including its hand-local sticks and sole sockets. */
export class SharedHumanoidRigAdapter implements HumanoidRigAdapter {
  private readonly reference = new NativeHumanoidRigAdapter();
  private body?: RigProfile;
  private flightPlan?: {
    plan: PerformancePlan | null;
    flights: Flight[];
    unresolved: number;
    saved?: { source: PerformancePlan; settings: string; fit: StickFit };
  };
  private leans: Vector3[] = [];
  private detached = false;
  readonly model: HumanoidRigAdapter;

  constructor(model: HumanoidRigAdapter) {
    this.model = model;
  }
  get root() { return this.model.root; }
  describeRig() { return this.reference.describeRig(); }
  calibrate(kit: readonly KitPiece[]) { return this.reference.calibrate(kit); }
  getProfile() { return this.reference.getProfile(); }
  getCalibration() { return this.reference.getCalibration(); }
  getAutomaticCalibration(kit?: readonly KitPiece[]) { return this.reference.getAutomaticCalibration(kit); }
  measureCalibration(value: HumanoidCalibration, kit: readonly KitPiece[]) {
    return this.reference.measureCalibration(value, kit);
  }
  setCalibration(value: HumanoidCalibration, kit?: readonly KitPiece[]) {
    const profile = this.reference.setCalibration(value, kit);
    const seat = sharedModelSeat(this.reference.getCalibration(), profile, this.model.getProfile(), kit, this.model.sharedSoleDepths);
    const body = this.model.setCalibration(seat, kit);
    this.model.sharedSoleDepths?.forEach((depth, i) => { body.gripOffsets[i + 2][1] = -depth; });
    this.body = body;
    this.flightPlan = undefined;
    this.leans = sideLeans(body, kit ?? []);
    return profile;
  }
  applyPose(pose: Float32Array) {
    this.applyAt(pose, null, 0);
  }
  private attach(pose: Float32Array, plan: PerformancePlan | null, time: number, grab?: ActiveGrab) {
    if (!this.body) this.setCalibration(this.getCalibration());
    const reach = plan ? handReach(this.body!, plan, time) : undefined;
    return attachPose(pose, this.reference.profile, this.body!, this.leans, reach, plan, time,
      this.model.sharedClavicles, grab, this.model.sharedCuffExtensions);
  }
  /** Optional preparation for a fixed cast, kit and presentation. No scene state
   * or previous frame goes into the result. Protect special grips on both hands. */
  fitFreeStrokes(plan: PerformancePlan, kit: KitGeometry, evaluate: (time: number) => Float32Array,
    present: (pose: Float32Array, time: number) => Float32Array) {
    const body = this.body, levers = this.model.sharedClavicles;
    this.flightPlan = undefined;
    if (!body || !levers) return;
    const { hands } = gripHits(plan);
    const freedom = (t: number) => armFreedom(body, levers, plan, hands, t);
    const { flights, unresolved } = planFlights(body, plan, kit,
      t => present(this.attach(evaluate(t), plan, t, activeGrab(plan, t)), t),
      t => freedom(t) === 1, t => freedom(t) >= .95,
      t => bellTransfer(body, levers, plan, hands, t));
    this.flightPlan = { plan, flights, unresolved };
    return { turns: flights.length, unresolved };
  }
  clearFlights() {
    this.flightPlan = undefined;
  }
  async confirmFlights(source: PerformancePlan, settings: string, expected?: StickFit) {
    const fit = this.flightPlan!;
    const result = await verifyStickFit(this.model.getProfile().id, fit.flights, fit.unresolved, expected);
    if (this.flightPlan !== fit) throw new DOMException('Fit cancelled', 'AbortError');
    fit.saved = { source, settings, fit: result };
  }
  savedFlights(plan: PerformancePlan | null) {
    if (plan && this.flightPlan?.plan === plan) return this.flightPlan.saved?.fit;
  }
  /** A preview may temporarily replace the display plan. Returning to the
   * same approved edits reattaches it. A new source must be fitted anew. */
  syncFlights(source: PerformancePlan | undefined, display: PerformancePlan | null, settings: string) {
    const current = this.flightPlan;
    if (!current?.saved) return;
    if (source !== current.saved.source) this.clearFlights();
    else current.plan = current.saved.settings === settings ? display : null;
  }
  applyAt(pose: Float32Array, plan: PerformancePlan | null, songTime: number,
    present?: (attached: Float32Array) => Float32Array, gesture?: PerformerGesture) {
    const grab = activeGrab(plan, songTime);
    const attached = this.attach(pose, plan, songTime, grab);
    const displayed = present ? present(attached) : attached;
    if (plan && this.flightPlan?.plan === plan && !grab) applyFlights(displayed, this.flightPlan.flights, songTime, this.body!);
    this.model.applyPose(displayed, true, gesture, grab);
  }
  getContactSamples() { return this.model.getContactSamples(); }
  getPlayerPosition() { return this.model.getPlayerPosition(); }
  setVisualOptions(options: { bodyColor?: string; studio?: boolean }) { this.model.setVisualOptions(options); }
  setFirstPerson(enabled: boolean) { this.model.setFirstPerson?.(enabled); }
  setSkeletonVisible(visible: boolean) { this.model.setSkeletonVisible(visible); }
  setModelVisible(visible: boolean) { this.model.setModelVisible(visible); }

  /** Transfer the same live root to fitted mode without releasing its assets. */
  detachModel() {
    this.detached = true;
    this.reference.dispose();
    return this.model;
  }
  dispose() {
    if (!this.detached) this.detachModel().dispose();
  }
}
