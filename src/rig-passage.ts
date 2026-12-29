import { MathUtils, Quaternion, Vector3 } from 'three';
import { solveBentChain } from './rig-humanoid';
import { cuffWeight } from './rig-sleeve';
import type { Hit, RigProfile } from './types';

const smooth = MathUtils.smoothstep;
interface Passage {
  hat: Hit; high: Hit; low: Hit; neighbour: Hit;
  start: number; end: number; strength: number; returning: boolean;
}

/** Identify a crossing and its two free intervals from consecutive hits
 * on each hand. The hand at the snare can be either left or right.
 * Never infer which stick goes over from their instantaneous heights. */
export function stickPassages(hands: readonly Hit[]) {
  const arcs: Passage[] = [];
  const lanes = [0, 1].map(limb => hands.filter(hit => hit.limb === limb));
  for (const [limb, inner] of lanes.entries()) {
    const outer = lanes[1 - limb];
    let j = 0;
    for (const [i, hat] of outer.entries()) {
      if (hat.instrument !== 'hihat' && hat.instrument !== 'openHat') continue;
      while (j < inner.length && inner[j].time < hat.time) j++;
      const a = inner[j - 1], b = inner[j];
      if (!a || !b) continue;
      const before = hat.time - a.time, after = b.time - hat.time;
      const returning = after === 0;
      const low = returning ? b : a, high = returning ? a : b;
      if (low.instrument !== 'snare' || low.articulation === 'sideStick') continue;
      const neighbour = outer[returning ? i - 1 : i + 1];
      if (!neighbour || neighbour.articulation === 'sideStick' || neighbour.articulation === 'bell') continue;
      let start: number, end: number, strength: number;
      if (returning) {
        // An outside cymbal comes down onto a simultaneous snare and hat.
        if (high.instrument !== 'crash' || neighbour.time >= high.time) continue;
        start = Math.max(neighbour.time, hat.time - .72);
        end = hat.time;
        strength = smooth(before, .23, .31) * (1 - smooth(before, .39, .54));
      } else {
        // A hat rebound must vacate the path to a raised rack tom.
        if ((high.instrument !== 'tomHigh' && high.instrument !== 'tomMid') || neighbour.time <= high.time) continue;
        start = low.time;
        end = neighbour.time;
        strength = smooth(before, .10, .15) * (1 - smooth(before, .36, .48))
          * smooth(after, .10, .15) * (1 - smooth(after, .20, .30))
          * smooth((end - hat.time) / after, 1.10, 1.38);
      }
      if (!strength) continue;
      arcs.push({ hat, high, low, neighbour, start, end, strength, returning });
    }
  }
  return arcs.sort((a, b) => a.hat.time - b.hat.time);
}

/** The guides define a direction, never a new stick length. Carry the
 * measured grip with that turn, preserving the existing roll about it. */
function steer(pose: Float32Array, body: RigProfile, limb: number, weight: number,
  aim: Vector3, goal: Vector3, pole: Vector3) {
  if (!weight) return;
  const i = 12 * limb, q = 57 + 4 * limb;
  const root = new Vector3().fromArray(pose, i), elbow = new Vector3().fromArray(pose, i + 3);
  const wrist = new Vector3().fromArray(pose, i + 6), grip = new Quaternion().fromArray(pose, q);
  const offset = new Vector3().fromArray(pose, i + 9).sub(wrist);
  const from = offset.clone().normalize(), to = aim.sub(goal).normalize();
  weight *= smooth(from.dot(to), -.95, -.45);
  if (!weight) return;
  const swing = new Quaternion().slerp(new Quaternion().setFromUnitVectors(from, to), weight);
  const bend = elbow.lerp(pole, weight).sub(root);
  wrist.lerp(goal, weight);
  solveBentChain(root, wrist, body.lengths[limb], bend).toArray(pose, i + 3);
  wrist.toArray(pose, i + 6);
  wrist.add(offset.applyQuaternion(swing)).toArray(pose, i + 9);
  grip.premultiply(swing).toArray(pose, q);
}

function pass(pose: Float32Array, body: RigProfile, arc: Passage, time: number, freedom: number,
  cuffExtensions?: readonly [number, number]) {
  const { hat, high, low, neighbour, returning } = arc;
  const limb = low.limb!, other = 1 - limb, side = limb ? -1 : 1;
  // A snare-centred frame in wrist-to-tip lengths. Positive across points
  // away from the hat. Let close, level and open-handed strokes pass through.
  const unit = new Vector3(...body.gripOffsets[limb]).add(new Vector3(...body.tipOffsets[limb])).length();
  if (unit < .08) return;
  const [x, y, z] = low.target;
  const across = side * (x - hat.target[0]) / unit;
  const rise = (high.target[1] - y) / unit;
  const travel = returning ? side * (x - high.target[0]) / unit : (high.target[2] - z) / unit;
  const weight = freedom * arc.strength * smooth(across, .50, .85) * smooth(rise, .32, .65) * smooth(travel, .32, .65)
    * smooth(side * (body.roots[other][0] - hat.target[0]) / unit, .65, 1.1);
  if (!weight) return;
  const point = (lateral: number, height: number, depth: number) =>
    new Vector3(x + side * unit * lateral, y + unit * height, z + unit * depth);
  const dt = time - hat.time;
  if (returning) {
    // Settle the cymbal arm on the near side first. Arrive at the hat
    // from in front of the descending cuff, then release into the chord.
    const u = dt / (low.time - high.time);
    const close = smooth(u, -.60, -.23), down = smooth(u, -.435, -.074);
    const settle = smooth(u, -.92, -.56) * (1 - smooth(u, -.255, -.07));
    steer(pose, body, limb, weight * settle,
      point(-.33 * smooth(u, -.58, -.26), 1.19 - .46 * close - .595 * down, .03),
      point(-.45 - .022 * close, .815 - .39 * close - .28 * down, -.82 - .09 * close),
      point(-.49, .56, -1.28));

    const lead = hat.time - arc.start, reach = smooth(u, -1.11, -.215);
    const wide = smooth(side * (neighbour.target[0] - x) / unit, 0, 1.45);
    const cross = smooth(dt, -lead + .018, -Math.min(.44, lead * .46)) * (1 - smooth(u, -.33, -.03));
    steer(pose, body, other, weight * cross,
      point(.17 + .46 * wide, .38, .08).lerp(point(-.20, .675, .015), reach),
      point(.80 + .17 * wide, .405, -.76 - .14 * wide).lerp(point(.60, .57, -.51), reach),
      point(.915, .40, -.92));
  } else {
    // Keep the low rebound beside the snare until the crossing stick
    // lifts. Release both guides before their respective next strikes.
    const interval = high.time - hat.time, u = dt / interval;
    const before = hat.time - low.time;
    const wait = smooth(dt + before, .012, .44 * before) * (1 - smooth(u, .48, .95));
    // A long cuff carries on past the hat hand. Keep the low tip beside
    // the snare until it passes, then lift clear of the tom rim.
    const cuff = cuffWeight(body, other, cuffExtensions);
    const rise = 1 - cuff * (1 - smooth(u, .22, .50));
    const early = smooth(u, -.97, .27), lift = smooth(u, .14 + .09 * cuff, .92);
    const out = smooth(u, -.15, .41) * (1 - smooth(u, .41, .92));
    const advance = .22 * early * (1 - cuff) + (.71 + .22 * cuff) * lift;
    const tip = point(0, 0, 0).lerp(new Vector3(...high.target), advance);
    tip.y += unit * (.047 + .085 * early * rise + .125 * out * rise + .185 * lift);
    tip.x -= side * unit * .095 * out;
    steer(pose, body, limb, weight * wait, tip,
      point(-.475 + .08 * out, .165 + .022 * early, -.9 + (.05 - .02 * cuff) * early).lerp(point(-.365, .80, -.20), lift),
      point(-.48, .49, -1.23).lerp(point(-.515, .57, -.675), lift));

    const release = Math.min(1.18, (arc.end - hat.time - .012) / interval);
    const clear = smooth(u, .015, .64) * (1 - smooth(u, .61, release));
    const up = smooth((neighbour.target[1] - y) / unit, .11, .62), leave = smooth(u, .28, 1.08);
    steer(pose, body, other, weight * clear,
      point(-.13, .80, -.245).lerp(point(.12 + .235 * up, .72 + .12 * up, .05 + .335 * up), leave),
      point(.70, .525, -.6).lerp(point(.78 + .075 * up, .51 + .04 * up, -.54 + .022 * up), leave),
      point(.91, .43, -.98));
  }
}

export function guidePassage(pose: Float32Array, body: RigProfile, arcs: readonly Passage[], time: number, freedom: number,
  cuffExtensions?: readonly [number, number]) {
  let lo = 0, hi = arcs.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (arcs[mid].hat.time < time - .36) lo = mid + 1;
    else hi = mid;
  }
  for (let i = lo; i < arcs.length && arcs[i].hat.time <= time + .72; i++) {
    if (time > arcs[i].start && time < arcs[i].end) pass(pose, body, arcs[i], time, freedom, cuffExtensions);
  }
}
