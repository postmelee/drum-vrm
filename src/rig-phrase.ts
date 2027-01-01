import { MathUtils, Quaternion, Vector3 } from 'three';
import type { Hit, PerformancePlan, RigProfile, Vec3 } from './types';

/** Smallest rotation of a link around its root to put its end within the
 * given distance of the target. The returned vector encodes axis × radians. */
export function reachSwing(target: Vector3, link: Vector3, radius: number, limit: number) {
  if (target.distanceToSquared(link) <= radius * radius) return new Vector3();
  const axis = link.clone().cross(target);
  if (axis.lengthSq() < 1e-14) return new Vector3();
  const cosine = (target.lengthSq() + link.lengthSq() - radius * radius) / (2 * target.length() * link.length());
  const angle = link.angleTo(target) - Math.acos(MathUtils.clamp(cosine, -1, 1));
  return axis.normalize().multiplyScalar(MathUtils.clamp(angle, 0, limit));
}

const LEAD = .46;
const RELEASE = .31;
const MAX_HOLD = .99;
type Levers = readonly (Vec3 | null)[];

interface Support {
  time: number;
  side: number;
  hold: number;
  weight: number;
  turn: Quaternion;
  link: Vector3;
}

interface Cue {
  context: number;
  time: number;
  hand: number;
  effort: number;
  bearing: number;
  low: number;
  sweep: number;
  delay: number;
}

interface Phrase {
  plan: PerformancePlan;
  levers: Levers;
  hands: readonly Hit[];
  cues: Cue[];
  reaches: Support[];
  protectedTimes: { time: number; bell?: boolean }[];
}

const phrases = new WeakMap<RigProfile, Phrase>();

function lowerBound(hits: readonly { time: number }[], start: number) {
  let lo = 0, hi = hits.length;
  while (lo < hi) {
    const i = (lo + hi) >>> 1;
    if (hits[i].time < start) lo = i + 1;
    else hi = i;
  }
  return lo;
}

function aboveShoulder(body: RigProfile, pivot: Vector3, rest: Vec3, hit: Hit, gap: number): Support | undefined {
  const side = hit.limb!;
  const target = new Vector3(...hit.target).sub(pivot);
  const shoulder = new Vector3(...body.roots[side]).sub(pivot);
  const [a, b] = body.lengths[side];
  const reach = a + b + new Vector3(...body.gripOffsets[side]).add(new Vector3(...body.tipOffsets[side])).length();
  const weight = MathUtils.smoothstep(target.distanceTo(shoulder) / reach, .97, 1.01)
    * MathUtils.smoothstep((target.y - shoulder.y) / (a + b), .05, .28)
    * MathUtils.smoothstep((side ? 1 : -1) * (target.x - shoulder.x) / (a + b), 0, .20);
  if (!weight) return;

  // Share a distant attack between the trunk and the shoulder girdle.
  // Let the clavicle take some of the twist to keep facing the kit.
  const sweep = reachSwing(target, shoulder, .975 * reach, .40);
  sweep.y *= .45;
  const turn = new Quaternion().setFromAxisAngle(sweep.clone().normalize(), sweep.length());
  const link = new Vector3(...rest);
  const local = target.applyQuaternion(turn.clone().invert()).sub(shoulder).add(link);
  const advance = reachSwing(local, link, .946 * reach, .85);
  link.applyAxisAngle(advance.clone().normalize(), advance.length());
  const hold = Number.isFinite(gap) ? MathUtils.clamp(gap - .245, .055, MAX_HOLD) : .055;
  return { time: hit.time, side, hold, weight, turn, link };
}

// Look up the previous and following strike by this hand once, regardless
// of intervening pedals or the other hand's sticking.
function prepare(body: RigProfile, levers: Levers, plan: PerformancePlan, hands: readonly Hit[]): Phrase {
  const cached = phrases.get(body);
  if (cached?.hands === hands && cached.plan === plan && cached.levers === levers) return cached;
  const pivot = new Vector3(...body.torsoPivot!);
  const cues: Cue[] = [], reaches: Support[] = [];
  const protectedTimes: Phrase['protectedTimes'] = (plan.contactEvents ?? []).filter(e => e.role === 'pairedTool').map(e => ({ time: e.time }));
  for (const grab of plan.chokeGrabs ?? []) protectedTimes.push({ time: grab.time });
  const previous: (Hit | undefined)[] = [], following: (Hit | undefined)[] = [];
  const next: (Hit | undefined)[] = [];
  for (let i = hands.length - 1; i >= 0; i--) {
    const h = hands[i], l = h.limb!;
    next[i] = following[l];
    following[l] = h;
  }
  for (const [i, hit] of hands.entries()) {
    const hand = hit.limb!, root = body.roots[hand], sign = hand ? 1 : -1;
    const [a, b] = body.lengths[hand], arm = a + b;
    const start = previous[hand], end = next[i];
    previous[hand] = hit;
    // Leave the paired tools, regrips, bell support and cymbal catch
    // to their dedicated solvers, including entry and exit.
    if (hit.articulation === 'bell' || hit.articulation === 'sideStick') {
      protectedTimes.push({ time: hit.time, bell: hit.articulation === 'bell' });
      continue;
    }
    const point = aboveShoulder(body, pivot, levers[hand]!, hit, end ? end.time - hit.time : Infinity);
    if (point) reaches.push(point);
    // The isolated stroke and a lone exchange already have dedicated
    // shoulder curves. Carry a phrase only while this arm is playing on.
    const nearest = Math.min(hit.time - (start?.time ?? -Infinity), (end?.time ?? Infinity) - hit.time);
    const context = 1 - MathUtils.smoothstep(nearest, .70, 1.05);
    if (!context) continue;
    const effort = (hit.velocity / 127) ** 2 * context;
    const bearing = Math.tanh((hit.target[0] - pivot.x) / arm);
    let low = 0, sweep = 0, delay = 0;
    if (start && end) {
      const inward = (h: Hit) => sign * (root[0] - h.target[0]) / arm;
      const space = Math.min(hit.time - start.time, end.time - hit.time);
      low = MathUtils.smoothstep((root[1] - hit.target[1]) / arm, .70, .83)
        * MathUtils.smoothstep(inward(hit), .22, .43) * MathUtils.smoothstep(space, .18, .31);
      // Keep the elbow out a little longer when the same arm sweeps
      // through a middle target to the opposite side of the kit.
      sweep = MathUtils.smoothstep(inward(end) - inward(start), 1.30, 2.25)
        * MathUtils.smoothstep(inward(end), .60, 1.10)
        * MathUtils.smoothstep(inward(hit) - inward(start), .22, .75)
        * MathUtils.smoothstep(inward(end) - inward(hit), .22, .70)
        * (1 - MathUtils.smoothstep(end.time - start.time, .36, .60));
      delay = Math.min(.08, .42 * (end.time - hit.time));
    }
    cues.push({ context, time: hit.time, hand, effort, bearing, low, sweep, delay });
  }
  protectedTimes.sort((a, b) => a.time - b.time);
  const result = { plan, levers, hands, cues, reaches, protectedTimes };
  phrases.set(body, result);
  return result;
}

// Both velocity and acceleration vanish at the edges of the window.
function wave(time: number, span: number) {
  const x = time / span;
  return Math.max(0, 1 - x * x) ** 3;
}

function canGuideArms(body: RigProfile, levers: Levers) {
  return body.torsoPivot && levers[0] && levers[1] && body.bodyGeometry?.source === 'mesh-estimate'
    && body.handFrames?.every(frame => frame.palmReference === 'shaftHeading');
}

/** Share the same contact protection between phrase motion and the
 * displayed arm corrections, including both sides of a regrip. */
export function armFreedom(body: RigProfile, levers: Levers, plan: PerformancePlan,
  hands: readonly Hit[], time: number) {
  if (!canGuideArms(body, levers)) return 0;
  const { protectedTimes } = prepare(body, levers, plan, hands);
  const index = lowerBound(protectedTimes, time);
  const distance = Math.min(time - (protectedTimes[index - 1]?.time ?? -Infinity),
    (protectedTimes[index]?.time ?? Infinity) - time);
  return MathUtils.smoothstep(distance, .22, .48);
}

/** A last-resort path may borrow the outer part of one bell rebound.
 * Preserve both hands throughout a run, the loaded reach and 50 ms of
 * its taper. All regrips, paired contacts and grabs keep the full guard. */
export function bellTransfer(body: RigProfile, levers: Levers, plan: PerformancePlan,
  hands: readonly Hit[], time: number) {
  if (!canGuideArms(body, levers)) return false;
  const { protectedTimes } = prepare(body, levers, plan, hands);
  let before = false, after = false;
  for (let i = lowerBound(protectedTimes, time - .48); i < protectedTimes.length; i++) {
    const event = protectedTimes[i], delta = event.time - time;
    if (delta >= .48) break;
    if (!event.bell || Math.abs(delta) < .16) return false;
    if (delta < 0) before = true;
    else after = true;
  }
  return !(before && after);
}

/** Look across the next group of strokes, then let the weight settle
 * after the turn. Return any longer reach to blend after the common
 * inclination limit. Every sample is a function of score time alone. */
export function followPhrase(body: RigProfile, levers: Levers, plan: PerformancePlan, hands: readonly Hit[],
  time: number, turn: Vector3, offsets: Vector3[], rest = 0) {
  const mix = (1 - rest) * armFreedom(body, levers, plan, hands, time);
  if (!mix || !body.torsoPivot) return;
  const { cues, reaches } = prepare(body, levers, plan, hands);
  const lift = [0, 0], push = [0, 0], dip = [0, 0], sweep = [0, 0];
  let heading = 0, mass = 0, side = 0, support = 0, lean = 0, twist = 0;
  for (let i = lowerBound(cues, time - .74); i < cues.length && cues[i].time <= time + .74; i++) {
    const cue = cues[i], { hand, effort, bearing } = cue, dt = time - cue.time;
    dip[hand] += cue.context * cue.low * wave(dt - .012, .29);
    sweep[hand] += cue.sweep * wave(dt - cue.delay, .34);
    const early = wave(dt + .10, .64) * (.25 * cue.context + effort);
    heading += bearing * early;
    mass += early;
    const late = wave(dt - .09, .65) * (.25 * cue.context + effort);
    side += bearing * late;
    support += late;

    // Open before an accent. Let its weight arrive after the stick.
    // Equal fast subdivisions largely cancel in this difference.
    const drive = effort * (wave(dt - .065, .315) - wave(dt + .17, .315));
    lean += drive;
    twist += bearing * drive;
    push[hand] += effort * (wave(dt + .025, .26) - wave(dt - .16, .26));
    lift[hand] += effort * (wave(dt + .10, .265) - wave(dt - .085, .265));
  }
  const height = .5 * (body.roots[0][1] + body.roots[1][1]) - body.torsoPivot[1];
  const shift = Math.min(.19, .026 / Math.max(.10, height));
  turn.x += mix * (.056 * Math.tanh(1.5 * (dip[0] + dip[1])) + .061 * Math.tanh(lean));
  turn.y += mix * (.18 * heading / Math.hypot(1, mass) + .039 * Math.tanh(twist));
  turn.z -= mix * (.058 * Math.tanh(1.5 * (dip[1] - dip[0])) + shift * Math.tanh(2 * (sweep[1] - sweep[0]))
    + .065 * side / Math.hypot(1, support) + .028 * Math.tanh(twist));
  for (let l = 0; l < 2; l++) {
    const side = l ? 1 : -1, clear = Math.min(1, sweep[l]);
    const axis = new Vector3(0, -.08 * Math.tanh(push[l]) + .085 * clear, .085 * Math.tanh(lift[l]) + .26 * clear);
    const angle = axis.length() * side * mix;
    if (!angle) continue;
    const bone = new Vector3(...levers[l]!);
    offsets[l].add(bone).applyAxisAngle(axis.normalize(), angle).sub(bone);
  }
  return leadShoulders(reaches, levers, time, offsets, mix);
}

/** Start the trunk first. Keep the reaching shoulder through the rebound
 * until that hand is ready to leave, even if the other hand plays on. */
function leadShoulders(arms: Support[], levers: Levers, time: number, offsets: Vector3[], mix: number) {
  const start = lowerBound(arms, time - MAX_HOLD - RELEASE);
  if (start >= arms.length || arms[start].time > time + LEAD) return;
  const goal = new Quaternion();
  const links = [new Vector3(), new Vector3()], totals = [0, 0], carry = [0, 0];
  let sum = 0, blend = 0;
  for (let i = start; i < arms.length && arms[i].time <= time + LEAD; i++) {
    const { time: at, side, weight, turn, link, hold } = arms[i];
    const dt = time - at;
    const tail = weight * (1 - MathUtils.smoothstep(dt, hold, hold + RELEASE));
    const w = tail * MathUtils.smoothstep(dt, -LEAD, 0);
    if (!w) continue;
    sum += w;
    blend += (1 - blend) * w;
    const after = MathUtils.smoothstep(dt, -.10, .16) * (1 - MathUtils.smoothstep(dt, .16, .90));
    const settle = new Vector3(.025, .015 * (side ? -1 : 1), .035 * (side ? -1 : 1));
    const swing = new Quaternion().setFromAxisAngle(settle.clone().normalize(), settle.length() * after);
    goal.slerp(swing.multiply(turn), w / sum);
    const phase = tail * MathUtils.smoothstep(dt, -.30, -.018);
    totals[side] += phase;
    carry[side] += (1 - carry[side]) * phase;
    links[side].addScaledVector(link, phase);
  }
  if (!sum) return;
  for (const limb of [0, 1]) {
    if (!totals[limb]) continue;
    const rest = new Vector3(...levers[limb]!);
    carry[limb] *= mix;
    const target = links[limb].divideScalar(totals[limb]);
    offsets[limb].add(rest).lerp(target, carry[limb]).setLength(rest.length()).sub(rest);
  }
  return { goal, blend: blend * mix, carry };
}
