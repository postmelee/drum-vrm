import { MathUtils, Quaternion, Vector3 } from 'three';
import { beadTurns, turnAroundBead } from './rig-flight-tip';
import { stickGripSlide } from './rig-humanoid';
import { hand, separation, shaft, type Capsule } from './rig-sleeve';
import { STICK_PROFILE } from './stick-geometry';
import type { KitGeometry, PerformancePlan, RigProfile } from './types';

// The native plan fits a different body. After retargeting, a long
// cuff or a changed forearm angle can cross an otherwise safe path.
// Search in free time only, once per cast. Playback evaluates the same
// absolute-time envelope for a frame, a seek and a still photograph.
export type Flight = {
  hand: number;
  pivot: number;
  // A small shoulder swivel can leave the tip on its exact incoming path.
  pinTip?: boolean;
  axis: Vector3;
  angle: number;
  start: number;
  enter: number;
  exit: number;
  end: number;
};
type Pose = Float32Array;
const smooth = MathUtils.smoothstep;
const radians = Math.PI / 180;
const point = (pose: Pose, k: number) => new Vector3().fromArray(pose, k);
const delta = (a: Capsule, b: Capsule) => separation(a, b).length() - a.radius - b.radius;

/** The arm solver clamps a distant wrist to its measured reach. In flight
 * the planned target may still be centimetres beyond the tool. Evaluate
 * the stick rigidly attached to the hand, including any grip slide. */
function heldTip(body: RigProfile, pose: Pose, id: number, rotation: Quaternion) {
  const local = new Vector3(...body.gripOffsets[id]).add(new Vector3(...body.tipOffsets[id]));
  local.z -= stickGripSlide(pose, body, id);
  return local.applyQuaternion(rotation).add(point(pose, id * 12 + 6));
}

function arm(body: RigProfile, pose: Pose, id: number) {
  const i = id * 12,
    q = new Quaternion().fromArray(pose, 57 + 4 * id);
  const root = point(pose, i),
    elbow = point(pose, i + 3),
    wrist = point(pose, i + 6);
  const geo = body.bodyGeometry!;
  const [a, b] = geo.armRadii[id];
  return {
    rod: shaft(body, id, heldTip(body, pose, id, q), q),
    upper: { start: root, line: elbow.clone().sub(root), radius: a },
    lower: { start: elbow, line: wrist.clone().sub(elbow), radius: b },
    fist: hand(geo, id, wrist, q),
  };
}

type Arm = ReturnType<typeof arm>;
// Scale the face and collar guard with the measured chest-to-head
// span. The torso core uses the front-to-back half depth of the jacket.
// Both are conservative routing guides, not a mesh collision test.
function obstacles(body: RigProfile, pose: Pose) {
  const {
    center,
    halfExtents: [x, y, z],
  } = body.bodyGeometry!.torso;
  const q = new Quaternion().fromArray(pose, 73);
  const neck = MathUtils.clamp(new Vector3(...body.head).distanceTo(new Vector3(...body.chest)), 0.105, 0.19);
  const face = {
    start: point(pose, 54).add(new Vector3(0, 0.18 * neck, 0.28 * neck).applyQuaternion(q)),
    line: new Vector3(0, neck, 0).applyQuaternion(q),
    radius: neck,
  };
  const torso = {
    start: point(pose, 51).add(
      new Vector3(...center)
        .sub(new Vector3(...body.chest))
        .add(new Vector3(0, -0.64 * y, 0))
        .applyQuaternion(q),
    ),
    line: new Vector3(0, 1.28 * y, 0).applyQuaternion(q),
    radius: 0.96 * z,
  };
  const waist = {
    center: torso.start.clone().addScaledVector(torso.line, 0.5),
    inverse: q.clone().invert(),
    x,
    y,
    z,
  };
  return { face, torso, waist };
}
// The butt can graze the *side* of a wider jacket while clearing the
// central capsule. Use the full horizontal ellipse near the belt.
function buttGap(a: Arm, c: ReturnType<typeof obstacles>) {
  const { center, inverse, x, y, z } = c.waist;
  if (x <= 0 || z <= 0) return Infinity;
  const p = a.rod.start.clone().add(a.rod.line).sub(center).applyQuaternion(inverse);
  const radial = (Math.hypot(p.x / x, p.z / z) - 1) * Math.min(x, z);
  return Math.max(radial, Math.abs(p.y + 0.68 * y) - 0.34 * y) - a.rod.radius - 0.0015;
}
function coreGap(a: Arm, c: ReturnType<typeof obstacles>) {
  return Math.min(delta(a.rod, c.face), delta(a.rod, c.torso), buttGap(a, c));
}
function gap(a: Arm, b: Arm) {
  return Math.min(
    delta(a.rod, b.rod),
    delta(a.rod, b.fist),
    delta(b.rod, a.fist),
    delta(a.rod, b.lower),
    delta(b.rod, a.lower),
    delta(a.rod, b.upper),
    delta(b.rod, a.upper),
  );
}

export function flightClearance(body: RigProfile, pose: Pose) {
  const a = arm(body, pose, 0),
    b = arm(body, pose, 1),
    c = obstacles(body, pose);
  return Math.min(gap(a, b), coreGap(a, c), coreGap(b, c));
}

function gain(f: Flight, t: number) {
  return smooth(t, f.start, f.enter) * (1 - smooth(t, f.exit, f.end));
}

// A rigid rotation of the distal chain leaves the offset to the grip,
// the tool roll relative to the fingers and every bone length intact.
function turnFlight(pose: Pose, flight: Flight, time: number, body: RigProfile) {
  const { hand, pivot, axis, angle } = flight;
  const amount = gain(flight, time) * angle;
  if (!amount) return true;
  const q = 57 + hand * 4;
  if (pivot === 3) {
    const bead = heldTip(body, pose, hand, new Quaternion().fromArray(pose, q));
    return turnAroundBead(pose, body, hand, bead, new Quaternion().setFromAxisAngle(axis, amount));
  }
  const start = 12 * hand + 3 * pivot;
  const center = point(pose, start);
  const end = 12 * hand + 9;
  // Follow the moving line, even during rebound. Leave the exact tip
  // sample untouched, including at subframe attack times.
  const direction = flight.pinTip
    ? heldTip(body, pose, hand, new Quaternion().fromArray(pose, q)).sub(center).normalize() : axis;
  const turn = new Quaternion().setFromAxisAngle(direction, amount);
  for (let k = start + 3; k <= end - (flight.pinTip ? 3 : 0); k += 3)
    point(pose, k).sub(center).applyQuaternion(turn).add(center).toArray(pose, k);
  new Quaternion().fromArray(pose, q).premultiply(turn).normalize().toArray(pose, q);
  return true;
}

export function applyFlights(pose: Pose, flights: readonly Flight[], time: number, body: RigProfile) {
  for (const f of flights) if (time > f.start && time < f.end) turnFlight(pose, f, time, body);
}

function kitTest(kit: KitGeometry) {
  const boxes = kit.bodies.map(b => ({
    c: new Vector3(...b.center),
    r: new Vector3(...b.halfExtents).addScalar(STICK_PROFILE.terminal.at(-1)![1]),
    q: b.rotation ? new Quaternion(...b.rotation).invert() : new Quaternion(),
  }));
  const posts = kit.supports.map(p => ({
    start: new Vector3(...p.start),
    line: new Vector3(...p.end).sub(new Vector3(...p.start)),
    radius: p.radius,
  }));
  const origin = new Vector3(),
    direction = new Vector3();
  function depth(tool: Capsule, { c, r, q }: (typeof boxes)[number]) {
    origin.copy(tool.start).sub(c).applyQuaternion(q);
    direction.copy(tool.line).applyQuaternion(q);
    let enter = 0,
      leave = 1;
    for (let k = 0; k < 3; k++) {
      const u = origin.getComponent(k),
        v = direction.getComponent(k),
        h = r.getComponent(k);
      if (Math.abs(v) < 1e-9) {
        if (Math.abs(u) > h) leave = -1;
      } else {
        const a = (-h - u) / v,
          b = (h - u) / v;
        enter = Math.max(enter, Math.min(a, b));
        leave = Math.min(leave, Math.max(a, b));
      }
      if (enter > leave) break;
    }
    return enter > leave ? 0 : enter === 0 ? leave : Infinity;
  }
  return (tool: Capsule, original?: Capsule) => {
    for (const box of boxes) {
      const d = depth(tool, box);
      // Only a tip-pinned swivel may inherit a tip already inside a
      // head's conservative box. Never deepen or add an intersection.
      if (!d) continue;
      if (!original || !Number.isFinite(d)) return true;
      const previous = depth(original, box);
      if (!Number.isFinite(previous) || d > previous + 1e-7) return true;
    }
    return posts.some(post => delta(post, tool) < 0);
  };
}
type Witness = { time: number; pose: Pose; arms: Arm[]; core: ReturnType<typeof obstacles>; gap: number };
function witness(body: RigProfile, time: number, pose: Pose) {
  const arms = [arm(body, pose, 0), arm(body, pose, 1)];
  const core = obstacles(body, pose);
  return {
    time,
    pose,
    arms,
    core,
    gap: Math.min(gap(arms[0], arms[1]), coreGap(arms[0], core), coreGap(arms[1], core)),
  };
}
const shoulder = (a: Arm) => a.upper.line.angleTo(new Vector3(0, -1, 0));
const elbow = (a: Arm) => Math.PI - a.upper.line.angleTo(a.lower.line);
function wrist(body: RigProfile, id: number, p: Pose, a: Arm) {
  const local = new Vector3(...body.handFrames![id].forearm).applyQuaternion(
    new Quaternion(...body.contactRotations[id]).invert(),
  );
  return local.applyQuaternion(new Quaternion().fromArray(p, 57 + 4 * id)).angleTo(a.lower.line);
}

const axisCount = 610;
let axes: Vector3[] | undefined;
function sphereAxes() {
  // Fibonacci sphere. Construct only if the small planar search fails.
  const angle = Math.PI * (3 - Math.sqrt(5));
  return (axes ??= Array.from({ length: axisCount }, (_, j) =>
    new Vector3().setFromSphericalCoords(1, Math.acos((2 * j + 1) / axisCount - 1), j * angle),
  ));
}

function search(
  body: RigProfile,
  id: number,
  check: (tool: Capsule) => boolean,
  samples: Witness[],
  bounds: Pick<Flight, 'start' | 'enter' | 'exit' | 'end'>,
  limit: number,
  small = false,
) {
  const { start, enter, exit, end } = bounds;
  // Start the recovery within 46 ms. The test still covers every
  // crossing witness and both tails of the entire motion.
  const crest = { ...bounds, exit: Math.min(enter + 0.046, exit) };
  const ramp = Math.min(enter - start, end - crest.exit);
  if (ramp < 0.018 || !samples.length) return;
  const test = samples.map(s => {
    const a = s.arms[id];
    return {
      ...s,
      headroom: Math.max(88 * radians, shoulder(a) + 0.001),
      wristLimit: Math.max(56 * radians, wrist(body, id, s.pose, a) + 0.001),
      flexMin: Math.min(39 * radians, elbow(a) - 0.001),
      flexMax: Math.max(161 * radians, elbow(a) + 0.001),
      needed: s.time >= enter - 0.027 && s.time <= exit + 0.027 ? 0.006 : Math.min(0.004, s.gap - 0.000001),
    };
  });
  if (test.some(s => coreGap(s.arms[1 - id], s.core) < s.needed)) return;
  const base = test[0].pose;
  function valid(f: Flight) {
    for (const s of test) {
      const p = s.pose.slice();
      turnFlight(p, f, s.time, body);
      const a = arm(body, p, id);
      if (Math.min(gap(a, s.arms[1 - id]), coreGap(a, s.core)) < s.needed) return false;
      if (f.pivot === 2 && wrist(body, id, p, a) > s.wristLimit) return false;
      if (f.pivot === 1 && (elbow(a) < s.flexMin || elbow(a) > s.flexMax)) return false;
      if (f.pivot === 0 && shoulder(a) > s.headroom) return false;
      if (check(a.rod)) return false;
    }
    return true;
  }
  let choice: Flight | undefined;
  // First swing around axes perpendicular to the line from joint to tip.
  // Only a constrained passage needs the extra freedom to roll the arm.
  for (const full of [false, true]) {
    if (choice) break;
    for (const pivot of [2, 1, 0]) {
      const i = 12 * id;
      const toward = test[0].arms[id].rod.start.clone()
        .sub(point(base, i + pivot * 3))
        .normalize();
      const across = new Vector3(0, 1, 0).cross(toward);
      if (across.lengthSq() < 1e-9) across.set(1, 0, 0);
      const normal = toward.clone().cross(across.normalize()).normalize();
      const price = [1.55, 1.23, 1][pivot] * (1 + 0.045 / ramp);
      // Prefer a smaller turn and a longer lead. Bound extra angular speed.
      for (let steps = 1; steps <= (small ? 1 : full ? 29 : 21); steps++) {
        const angle = 2 * steps * radians,
          cost = price * angle;
        if (angle * 1.5 > 8 * ramp || cost >= limit) break;
        for (let j = 0; j < (full ? axisCount : 24); j++) {
          const v = (j * Math.PI) / 12;
          const axis = full
            ? sphereAxes()[j]
            : across.clone().multiplyScalar(Math.cos(v)).addScaledVector(normal, Math.sin(v));
          const arc = { hand: id, pivot, axis, angle, ...crest };
          if (!valid(arc)) continue;
          choice = arc;
          limit = cost;
          break;
        }
      }
    }
  }
  return choice ? { flight: choice, cost: limit } : undefined;
}
// A waist graze in the protected contact window cannot be solved by
// moving the bead. Swivel just the holding arm around shoulder-to-tip.
// This keeps the initial bend, grip, shaft length and hit point intact.
function swivel(
  body: RigProfile,
  samples: Witness[],
  enter: number,
  exit: number,
  check: ReturnType<typeof kitTest>,
  free: (t: number) => boolean,
  torso = false,
) {
  for (const id of [0, 1]) {
    // A near pass of two beads and a torso contact may form one group.
    // Centre a torso recovery on the deepest contact, not the earlier
    // approach. Both beads still follow the original path throughout.
    const peak = torso ? samples.find(s => s.time >= enter - 1e-8 && s.time <= exit + 1e-8 &&
      delta(s.arms[id].rod, s.core.torso) < 0.001) : undefined;
    if (torso && !peak) continue;
    const first = peak?.time ?? enter, last = peak?.time ?? exit;
    for (const ramp of torso ? [0.12, 0.086, 0.064, 0.05] : [0.086]) {
      const start = first - ramp, end = last + ramp;
      const test = samples.filter(s => s.time > start && s.time < end);
      if (!test.length || !test.every(s => free(s.time))) continue;
      if (!torso && !test.some(s => buttGap(s.arms[id], s.core) < 0.001)) continue;
      // 15° in 50 ms with smoothstep adds at most 7.86 radians/s.
      for (let degrees = 1; degrees <= (torso ? 15 : 6); degrees++)
        for (const sign of [-1, 1]) {
          const candidate: Flight = {
            hand: id,
            pivot: 0,
            pinTip: true,
            axis: new Vector3(),
            angle: sign * degrees * radians,
            start,
            enter: first,
            exit: last,
            end,
          };
          if (
            test.every(s => {
              const p = s.pose.slice();
              turnFlight(p, candidate, s.time, body);
              const a = arm(body, p, id),
                other = s.arms[1 - id];
              const aim = s.time >= first - 0.01 && s.time <= last + 0.01 ? 0.005 : Math.min(0.003, s.gap);
              return (
                Math.min(gap(a, other), coreGap(a, s.core), coreGap(other, s.core)) >= aim &&
                shoulder(a) <= Math.max(88 * radians, shoulder(s.arms[id]) + 0.001) &&
                !check(a.rod, s.arms[id].rod)
              );
            })
          )
            return candidate;
        }
    }
  }
}

// A stroke at the bottom of a deep return can leave too little room
// for a rigid swivel. Move the grip, keeping the actual tip fixed. The
// other stick may need a small lift while these two paths cross.
function pinnedRelief(
  body: RigProfile, local: Witness[], enter: number, exit: number,
  check: ReturnType<typeof kitTest>, allowed: (t: number) => boolean, lanes: number[][],
) {
  for (const id of [0, 1]) {
    const peak = local.find(s => s.time >= enter - 1e-8 && s.time <= exit + 1e-8 &&
      coreGap(s.arms[id], s.core) < 0);
    if (!peak) continue;
    const other = 1 - id;
    for (const f of beadTurns(id, peak.arms[id].rod.line, peak.time, enter, exit)) {
      const lifted: Witness[] = [];
      let from = Infinity, to = -Infinity;
      const valid = local.every(s => {
        const within = s.time > f.start && s.time < f.end;
        const aim = s.time >= enter - 0.01 && s.time <= exit + 0.01 ? 0.005 : Math.min(0.003, s.gap);
        if (!within) {
          if (s.gap < aim) return false;
          lifted.push(s);
          return true;
        }
        if (!allowed(s.time)) return false;
        const p = s.pose.slice();
        if (!turnFlight(p, f, s.time, body)) return false;
        const a = arm(body, p, id), old = s.arms[id], b = s.arms[other];
        if (Math.min(coreGap(a, s.core), coreGap(b, s.core)) < aim ||
          shoulder(a) > Math.max(88 * radians, shoulder(old) + 0.001) ||
          elbow(a) < Math.min(39 * radians, elbow(old) - 0.001) ||
          elbow(a) > Math.max(161 * radians, elbow(old) + 0.001) ||
          wrist(body, id, p, a) > Math.max(56 * radians, wrist(body, id, s.pose, old) + 0.001) ||
          check(a.rod, old.rod)) return false;
        const g = gap(a, b);
        if (g < aim) {
          from = Math.min(from, s.time);
          to = Math.max(to, s.time);
        }
        lifted.push({ ...s, pose: p, arms: id ? [b, a] : [a, b],
          gap: Math.min(g, coreGap(a, s.core), coreGap(b, s.core)) });
        return true;
      });
      if (!valid) continue;
      if (to < from) return [f];
      const start = from - 0.14, end = to + 0.14;
      if (lanes[other].some(t => t > start - 0.019 && t < end + 0.019)) continue;
      const tail = lifted.filter(s => s.time > start && s.time < end).sort((a, b) => a.gap - b.gap);
      if (!tail.every(s => allowed(s.time))) continue;
      const help = search(body, other, check, tail, { start, end, enter: from, exit: to }, Infinity, true);
      if (help) return [f, help.flight];
    }
  }
}

// A contact-free transfer may start while bell reach is settling.
// Limit the search to the outer tails allowed by the shared performer.
function transferArc(
  body: RigProfile, local: Witness[], enter: number, exit: number, check: ReturnType<typeof kitTest>,
  allowed: (t: number) => boolean, lanes: number[][],
) {
  for (const id of [0, 1]) {
    if (!local.some(s => s.time >= enter && s.time <= exit && coreGap(s.arms[id], s.core) < 0)) continue;
    let start = enter - 0.2, end = exit + 0.14;
    for (const time of lanes[id]) {
      if (time < enter) start = Math.max(start, time + 0.019);
      else end = Math.min(end, time - 0.019);
    }
    for (const s of local) {
      if (s.time <= start || s.time >= end || (allowed(s.time) && !check(s.arms[id].rod))) continue;
      if (s.time < enter) start = s.time + 1 / 480;
      else end = s.time - 1 / 480;
    }
    if (start >= enter || end <= exit) continue;
    const samples = local.filter(s => s.time > start && s.time < end);
    const result = search(body, id, check, samples, { start, end, enter, exit }, 0.75);
    if (result) return result.flight;
  }
}

// Plan in score seconds. The coarse screen uses a full-radius tool,
// including the bead, to reserve clearance around visible crossings.
export function planFlights(
  body: RigProfile,
  plan: PerformancePlan,
  kit: KitGeometry,
  at: (t: number) => Pose,
  free: (t: number) => boolean,
  nearFree?: (t: number) => boolean,
  bell?: (t: number) => boolean,
) {
  const flights: Flight[] = [];
  let unresolved = 0;
  if (!body.handFrames || body.bodyGeometry?.source !== 'mesh-estimate') return { flights, unresolved };
  const check = kitTest(kit);
  const lanes = [0, 1].map(i =>
    plan.hits
      .filter(h => h.limb === i)
      .map(h => h.time)
      .sort((a, b) => a - b),
  );
  if (lanes.every(x => !x.length)) return { flights, unresolved };
  const groups: { enter: number; exit: number; worst: number }[] = [];
  const note = (t: number, g: number) => {
    if (g >= 0.003) return;
    const old = groups.at(-1);
    if (old && t - old.exit < 0.065) {
      old.exit = t;
      old.worst = Math.min(old.worst, g);
    } else groups.push({ enter: t, exit: t, worst: g });
  };
  const rate = 120;
  for (let i = 0; i <= Math.ceil(plan.duration * rate); i++) {
    const t = Math.min(i / rate, plan.duration);
    const g = flightClearance(body, at(t));
    note(t, g);
    if (g < 0.065)
      for (let j = 1; j < 4; j++) {
        const time = t + j / (rate * 4);
        if (time < plan.duration) note(time, flightClearance(body, at(time)));
      }
  }
  for (const { enter, exit, worst } of groups) {
    if (worst >= 0.001) continue;
    if (exit - enter > 0.36 || flights.length + unresolved >= 96) {
      unresolved++;
      continue;
    }
    const local: Witness[] = [];
    for (let i = Math.floor((enter - 0.43) * 480); i <= Math.ceil((exit + 0.43) * 480); i++) {
      const t = i / 480;
      if (t < 0 || t > plan.duration) continue;
      const pose = at(t).slice();
      applyFlights(pose, flights, t, body);
      local.push(witness(body, t, pose));
    }
    local.sort((a, b) => a.gap - b.gap);
    let selected: Flight | undefined,
      cost = Infinity;
    for (const id of [0, 1]) {
      const hits = lanes[id];
      const next = hits.findIndex(t => t >= enter);
      const left = next < 0 ? hits.at(-1) : hits[next - 1],
        right = hits[next];
      if (right !== undefined && right < exit) continue;
      for (const span of [0.14, 0.42]) {
        let start = Math.max((left ?? 0) + 0.019, enter - span);
        let end = Math.min((right ?? plan.duration) - 0.019, exit + span);
        if (start >= enter || end <= exit) continue;
        // Return to the source path before its approach to the next piece.
        // First try a local dodge after the previous rebound. A longer lift
        // can clear that obstacle as well. Test every sample in either case.
        for (const s of local) {
          if (s.time <= start || s.time >= end) continue;
          if (s.time > exit && check(s.arms[id].rod)) end = s.time;
          if (span === 0.14 && s.time < enter && check(s.arms[id].rod)) start = s.time;
        }
        let samples = local.filter(w => w.time > start && w.time < end);
        const small = !samples.every(s => free(s.time));
        if (small) {
          // A positive gap just below the safety margin can need only
          // one 2° step. Finish it before the hand takes up its special
          // grip. The full clearance, speed and contact tests still apply.
          if (worst <= 0 || !nearFree) continue;
          for (const s of samples) {
            if (nearFree(s.time)) continue;
            if (s.time < enter) start = Math.max(start, s.time + 1 / 480);
            else end = Math.min(end, s.time - 1 / 480);
          }
          if (start >= enter || end <= exit) continue;
          samples = samples.filter(s => s.time > start && s.time < end);
        }
        const result = search(body, id, check, samples, { start, end, enter, exit }, cost, small);
        if (result) {
          selected = result.flight;
          cost = result.cost;
          if (span === 0.14) break;
        }
      }
    }
    selected ??= swivel(body, local, enter, exit, check, free);
    selected ??= swivel(body, local, enter, exit, check, free, true);
    const transfer = !selected && bell && worst < 0 && local.some(s => !free(s.time) && bell(s.time));
    if (transfer) selected = transferArc(body, local, enter, exit, check, bell, lanes);
    const turns = selected ? [selected] : pinnedRelief(body, local, enter, exit, check, transfer ? bell : free, lanes);
    if (turns && turns.length + flights.length + unresolved <= 96) flights.push(...turns);
    else unresolved++;
  }
  return { flights, unresolved };
}
