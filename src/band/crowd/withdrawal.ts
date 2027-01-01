import type { Catch } from './rim-pressure.ts';
import { swingArms, type Swing } from './swing.ts';
import type { Pose } from '../../../scripts/audience/floor-rig.mjs';
import { ease, mix } from '../model.ts';

// The stance leads the forward stroke. Give the preceding dance pose
// a separate blend before sampling the full reach path.
export const reachSeconds = 0.55;
export const preparation = 0.85;
// Keep the whole first free stroke inside the shared clearance window.
// The final ease back into unmodified dance follows it.
export const recoverySeconds = 1.792;

// A delayed supporter can still be releasing as the first catcher
// starts dancing. Bake and audit all their arms over the same interval.
export function groupWindow(e: Pick<Catch, 'start' | 'end' | 'relays'>) {
  const last = Math.max(e.end, ...e.relays.map(r => Math.max(r.time, r.support?.end ?? 0)));
  return { lo: e.start - preparation, hi: last + recoverySeconds };
}

const opening = (dt: number) => ease((dt + preparation) / 0.295);
export const approachClock = (dt: number) => 1.5 * (dt + reachSeconds);

export type ArmPath = {
  // Move the elbow clear before the palm advances. Reaching and
  // withdrawing can require different paths around a moving person.
  entry?: {
    ready: number[];
    bow?: number[][];
    avoid?: number[][];
    gather?: ArmPath['gather'];
    shoulder?: ArmPath['shoulder'];
  };
  // The unused arm of a one-handed support also has a path.
  loaded: boolean;
  // Shoulder pitch, opening, elbow bend, axial roll, wrist tilt and sweep.
  guard: number[];
  // Start a free-arm fold earlier (seconds).
  advance?: number;
  // Local spline offsets for a narrow passage, in channel order below.
  bow?: number[][];
  shoulder?: [yaw: number, rise: number];
  gather?: [x: number, y: number, z: number, elbowPole: number];
  dip?: number;
  sweep?: number;
  // Seconds relative to release on the recording clock.
  delay: number;
  settle: number;
  // End time and six arm angles for the first unladen swing.
  resume?: number[];
  shift?: [number, number];
};
export type Withdrawal = {
  touch?: number;
  swings?: Swing[];
  release: number;
  turnAt: number;
  follow?: [number, number, number];
  turn: [yaw: number, roll: number, lean: number];
  arms: (ArmPath | null)[];
};

// Do the upper body before solving the arm. A neighbour still reaching
// for this back will see the same moving surface. The pelvis and established
// foot plants stay fixed under load. Shift weight only after the final
// release. Rotate the shoulder line first, then the gaze.
export function turnAside(pose: Pose, t: number, row: Withdrawal[] | undefined) {
  if (!row || pose.support) return;
  for (const r of row) {
    if (t < r.turnAt) continue;
    const dt = t - r.release;
    if (dt > 1.35) continue;
    const rise = (t - r.turnAt) / 0.25;
    const give = ease(rise) * ease((0.86 - dt) / 0.407);
    const look = ease(rise - 0.23) * ease((0.86 - dt) / 0.33);
    const [yaw, roll, lean] = r.turn;
    pose.yaw += give * yaw;
    pose.roll += give * roll;
    pose.lean += give * lean;
    pose.head[1] += 0.48 * look * yaw;
    pose.head[2] += 0.31 * look * roll;
    pose.head[0] += 0.35 * look * lean;
    if (r.follow) {
      const k = ease((dt - 0.497) / 0.297) * ease((1.35 - dt) / 0.397);
      const [y, b, d] = r.follow;
      pose.yaw += y * k;
      pose.roll += b * k;
      pose.lean += d * k;
      pose.head[1] += 0.44 * y * k;
      pose.head[2] += 0.32 * b * k;
    }
    for (const arm of r.arms) if (arm?.bow) turnArc(pose, arcAt(dt, arm.bow), t - r.turnAt);
  }
}

// Settle one forearm at a time. The load on the palm falls while the
// elbow is already folding. Let the wrist trail the humerus on return.
export function drawIn(pose: Pose, t: number, row: Withdrawal[] | undefined) {
  if (!row || pose.support) return;
  for (const r of row) {
    const dt = t - r.release;
    if (dt < -0.92 || dt > 1.32) continue;
    for (const [side, v] of r.arms.entries()) {
      if (!v) continue;
      const { guard, delay, settle, loaded } = v;
      if (v.shoulder) {
        const [yaw, rise] = v.shoulder;
        const w = ease((dt + 0.92) / 0.35) * ease((0.785 - dt) / 0.32);
        if (w > 0) {
          pose.shoulders ??= [];
          pose.shoulders[side] = [yaw * w, rise * w];
        }
      }
      if (v.shift && dt > 0.489) {
        const w = ease((dt - 0.489) / 0.24) * ease((1.32 - dt) / 0.31);
        pose.shoulders ??= [];
        const [yaw, up] = pose.shoulders[side] ?? [0, 0];
        pose.shoulders[side] = [yaw + w * v.shift[0], up + w * v.shift[1]];
      }
      const swing = dt - delay;
      const incoming = loaded ? ease(swing / 0.17) : ease((dt + 0.56 + (v.advance ?? 0)) / 0.28);
      if (!incoming && !loaded && !v.bow) continue;
      const amount = incoming * ease((settle + 0.302 - dt) / 0.302);
      const arm = pose.arms[side];
      const relax = ease((swing - 0.143) / 0.396);
      for (let i = 0; i < arm.length; i++) {
        const drop = i === 0 ? -4 : i === 2 ? -8 : i === 3 ? 2 : 0;
        arm[i] = mix(arm[i], guard[i] + drop * relax, amount);
      }
      if (pose.push?.side === side) pose.push.weight *= 1 - amount;
      if (v.resume && dt > 0.489) {
        const [end] = v.resume;
        const wave = ease((dt - 0.489) / 0.218) * ease((end - dt) / 0.261);
        for (let i = 0; i < arm.length; i++) arm[i] = mix(arm[i], v.resume[i + 1], wave);
        if (pose.push?.side === side) pose.push.weight *= 1 - wave;
      }
      if (loaded && pose.palms?.[side] && dt > 0) {
        const palm = pose.palms[side]!;
        // Ease into a high guard instead of pulling the elbow through the ribs.
        const [x, y, z, pole] = v.gather ?? [-0.015, -0.115, 0.214, -14];
        // The wrist drops diagonally, the elbow folds and the hand
        // settles beside the ribs. The bend and hand height need not peak together.
        const dip = (v.dip ?? 0.148) * ease(dt / 0.184) * ease((0.392 - dt) / 0.196);
        palm.drop = dip;
        const pulse = ease(dt / 0.132) * ease((0.304 - dt) / 0.172);
        if (v.sweep) palm.swivel = (palm.swivel ?? 0) + pulse * v.sweep;
        palm.gather = [x, y, z + 0.18 * dip];
        palm.route = [0, pole];
      }
      if (v.bow) arcPose(pose, side, arcAt(dt, v.bow));
    }
  }
  for (const r of row)
    if (r.touch != null && t < r.touch && t > r.touch - preparation)
      for (const [i, v] of r.arms.entries()) if (v) leadIn(pose, i, t - r.touch, v);
  for (const r of row) for (const s of r.swings ?? []) swingArms(pose, t, s);
}

// Anticipate the load without moving the contact pose. The arm draws
// clear of the ribs first, then opens towards the moving shoulder.
export function leadIn(pose: Pose, side: number, dt: number, v: ArmPath) {
  const a = v.entry;
  if (!a || dt >= 0 || dt <= -preparation) return;
  const fade = opening(dt);
  const arm = pose.arms[side];
  const amount = fade * ease(-dt / 0.146);
  for (let i = 0; i < a.ready.length; i++) arm[i] = mix(arm[i] ?? 0, a.ready[i], amount);
  if (pose.push?.side === side) pose.push.weight *= 1 - amount;
  if (a.shoulder) {
    pose.shoulders ??= [];
    const [y, z] = pose.shoulders[side] ?? [0, 0];
    pose.shoulders[side] = [y + a.shoulder[0] * amount, z + a.shoulder[1] * amount];
  }
  const palm = pose.palms?.[side];
  if (palm && a.gather) {
    const [x, y, z, turn] = a.gather;
    palm.gather = [x, y, z];
    palm.route = [0, turn];
  }
  if (a.bow) entryPose(pose, side, dt, arcAt(approachClock(dt), a.bow));
  const { avoid } = a;
  if (avoid && dt < -reachSeconds) {
    const b = earlyBasis(dt);
    arcPose(
      pose,
      side,
      avoid[0].map((_, i) => b.reduce((z, v, j) => z + v * avoid[j][i], 0)),
    );
  }
}

// A quadratic Bezier excursion with zero displacement and velocity at
// the dance and ready endpoints.
export function earlyBasis(dt: number) {
  const u = Math.min(1, Math.max(0, (dt + preparation) / (preparation - reachSeconds)));
  const w = 4 * ease(u) * (1 - ease(u));
  return [(1 - u) ** 2 * w, 2 * u * (1 - u) * w, u * u * w];
}
export const entryWeight = (dt: number) => (dt < 0 ? ease(-dt / 0.072) * opening(dt) : 0);

export function entryPose(pose: Pose, side: number, dt: number, offset: number[]) {
  arcPose(
    pose,
    side,
    offset.map(x => x * entryWeight(dt)),
  );
}

// A cubic B-spline carries the elbow through a narrow gap. Its convex
// weights keep the angle changes bounded. Endpoints decay to zero with
// zero velocity and acceleration outside the finite support.
export function elbowBasis(dt: number, n: number, count = 9) {
  // All grids extend from -0.6 to +1.2 seconds including the two
  // tapering lobes at either end. Older plans use nine controls.
  const factor = (count + 3) / 12;
  const u = Math.abs(dt / (0.15 / factor) + (4 * factor - 2) - n);
  return u < 1 ? (4 - 6 * u * u + 3 * u * u * u) / 6 : u < 2 ? (2 - u) ** 3 / 6 : 0;
}

// The uniform cubic refinement mask preserves the wrist position,
// velocity and acceleration before a tight gap is solved again.
export function splitElbowArc(knots: number[][]) {
  const fine = Array.from({ length: 2 * knots.length + 3 }, () => knots[0].map(() => 0));
  for (const [n, row] of knots.entries()) {
    for (const [j, weight] of [1, 4, 6, 4, 1].entries()) {
      const control = fine[n * 2 + j];
      for (let i = 0; i < row.length; i++) control[i] += (row[i] * weight) / 8;
    }
  }
  return fine;
}

function turnArc(pose: Pose, o: number[], since: number) {
  const give = ease(since / 0.18) * ease((0.98 - since) / 0.255);
  // A tight exit can need a small shift over the same planted feet.
  // This channel exists only on the returning arm. Never shift the
  // surface while another hand is still following this back.
  if (o.length >= 16 && (o[14] || o[15])) {
    const sway = ease(since / 0.137) * ease((0.88 - since) / 0.27);
    pose.hip = pose.hip.slice();
    pose.hip[0] += sway * o[14];
    pose.hip[2] += sway * o[15];
  }
  pose.yaw += give * o[11];
  pose.roll += give * o[12];
  pose.lean += give * o[13];
  pose.head[1] += give * 0.42 * o[11];
  pose.head[2] += give * 0.29 * o[12];
}

// An offline trial can perturb the torso and arm together. In playback
// the torso is already in place when the two wrists are evaluated.
export function arcPose(pose: Pose, side: number, o: number[], since?: number) {
  if (since !== undefined) turnArc(pose, o, since);
  const arm = pose.arms[side];
  arm[0] += o[0];
  arm[1] += o[1];
  arm[2] += o[2];
  arm[3] += o[3];
  arm[5] = (arm[5] ?? 0) + o[4];
  pose.shoulders ??= [];
  const [y, z] = pose.shoulders[side] ?? [0, 0];
  pose.shoulders[side] = [y + o[5], z + o[6]];
  const palm = pose.palms?.[side];
  if (palm && o.length >= 11) {
    if (palm.gather) {
      const [x, y, z] = palm.gather;
      palm.gather = [x + o[8], y + o[9], z + o[10]];
    }
    palm.swivel = (palm.swivel ?? 0) + o[7];
    if (palm.route) {
      const [x, y, d] = palm.route;
      palm.route = [x, y + o[7], d];
    }
  }
}

export function arcAt(dt: number, knots: number[][]) {
  const a = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  if (knots[0]?.length >= 16) a.push(0, 0);
  for (let n = 0; n < knots.length; n++) {
    const k = elbowBasis(dt, n, knots.length);
    if (k > 0) for (let i = 0; i < knots[n].length; i++) a[i] += knots[n][i] * k;
  }
  return a;
}
