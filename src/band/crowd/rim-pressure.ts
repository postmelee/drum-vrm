import { sat } from '../model.ts';
import type { Trip } from './admission.ts';
import type { Body } from './contact.ts';
import type { Listener } from './people.ts';

export type ReturnStep = { nx: number; nz: number; until: number; speed: number };
type Walker = Listener & Body & { trip?: Trip; rebound?: ReturnStep };
type Shape = { cx: number; cz: number; rx: number; rz: number };

export type Support = {
  stance?: [number, number];
  guard: number;
  visitor: number;
  start: number;
  time: number;
  end: number;
  nx: number;
  nz: number;
  impulse: number;
  side: 0 | 1;
  pads?: [PalmSeat | null, PalmSeat | null];
};
export type Relay = {
  support?: Support;
  from: number;
  to: number;
  hit: number;
  time: number;
  impulse: number;
  nx: number;
  nz: number;
  depth: number;
};
export type ArmRoute = [liftDegrees: number, swivelDegrees: number, insetMetres?: number];
export type PalmSeat = {
  wrist: [number, number, number];
  rotation: [number, number, number, number];
  before?: ArmRoute;
  after?: ArmRoute;
  swivel?: number;
};
export type Catch = {
  stance?: [number, number];
  pads?: [PalmSeat, PalmSeat];
  guard: number;
  visitor: number;
  start: number;
  time: number;
  end: number;
  nx: number;
  nz: number;
  speed: number;
  cross: number;
  impulse: number;
  relays: Relay[];
};
type Branch = { left: number; time: number; depth: number; via?: Relay };
type Press = {
  event: Catch;
  g: Walker;
  v: Walker;
  span: number;
  min: number;
  ended: boolean;
  ledger: Map<number, Branch>;
};
const { hypot, abs, max, min } = Math;
const visiting = (b: Walker, t: number) => b.trip && t <= b.trip.end;

// Trace only momentum that passed through an actual compressive disc
// contact. The floor solver has already changed both velocities. Spending
// the incoming budget here never applies a second impulse to a body.
function transmit(
  p: Press,
  hit: number,
  from: number,
  to: number,
  nx: number,
  nz: number,
  j: number,
  delay: number,
) {
  const { event, ledger } = p;
  const src = ledger.get(from);
  if (!src || src.left <= 0 || src.depth >= 3 || to === event.visitor) return;
  const along = event.nx * nx + event.nz * nz;
  if (along < 0.44) return;
  let dst = ledger.get(to);
  // A fork may meet a neighbour it has already reached. Keep a single
  // parent and never send pressure back up its own chain.
  if (dst && dst.via?.from !== from) return;
  const amount = min(src.left, j * along);
  if (amount < 0.0001) return;
  if (!dst) {
    const time = max(hit, src.time + delay);
    const via = { from, to, hit, time, impulse: 0, nx, nz, depth: src.depth + 1 };
    event.relays.push(via);
    ledger.set(to, (dst = { left: 0, depth: via.depth, time, via }));
  }
  src.left -= amount;
  dst.left += 0.86 * amount;
  dst.via!.impulse += amount;
}

// Look for a visitor moving outward into the front of a standing
// neighbour. Reject passers-by, long kicks, pinches and oblique glances.
// The normal is from visitor to guard, opposite the intended return.
function intercept(v: Walker, crowd: Walker[], shape: Shape, free: Float64Array, t: number) {
  const { cx, cz, rx, rz } = shape;
  const x = (v.px - cx) / rx,
    z = (v.pz - cz) / rz;
  const r = hypot(x, z),
    out = (v.vx * x + v.vz * z) / r;
  if (r < 0.48 || r > 1.08 || out < 0.96) return;
  let best: Press | undefined,
    score = -Infinity;
  for (const g of crowd) {
    const dx = g.px - v.px,
      dz = g.pz - v.pz;
    if (abs(dx) > 0.79 || abs(dz) > 0.79 || free[g.id] > t || visiting(g, t) || g.planted || g.clearance > 0)
      continue;
    const d = hypot(dx, dz);
    const span = g.radius + v.radius;
    if (d < span + 0.008 || d > span + 0.113 * g.scale || abs(g.scale - v.scale) > 0.128) continue;
    const nx = dx / d,
      nz = dz / d;
    const dot = (nx * x + nz * z) / r;
    const closing = nx * (v.vx - g.vx) + nz * (v.vz - g.vz);
    const across = nx * (v.vz - g.vz) - nz * (v.vx - g.vx);
    if (dot < 0.795 || closing < 1.05 || closing > 3.25 || abs(across) > 1.31 || nx * v.vx + nz * v.vz < 0.98)
      continue;
    // Use a stable, unwrapped branch about the stage heading for planted
    // feet. People at the rail with their backs to the pit cannot brace.
    const facing = Math.atan2(nx, nz);
    if (abs(facing) > 2.45 || abs(facing - Math.atan2(0.43 * g.px, g.pz - 1.32) - g.yaw) > 1.93) continue;
    // Don't drive someone into a pinned neighbour or a sweeping leg.
    if (
      crowd.some(b => {
        if (b === v || b === g) return false;
        const x = v.px - b.px,
          z = v.pz - b.pz;
        const along = x * nx + z * nz;
        return along > 0.183 && along < 0.96 + b.clearance && abs(x * nz - z * nx) < 0.42 + b.clearance;
      })
    )
      continue;
    const value = dot + 0.24 * closing - 0.31 * abs(across) - d;
    if (value <= score) continue;
    score = value;
    const event = {
      guard: g.id,
      visitor: v.id,
      start: t,
      time: t,
      end: t,
      nx,
      nz,
      speed: closing,
      cross: across,
      impulse: 0,
      relays: [],
    };
    const ledger = new Map([[g.id, { left: 0, time: t, depth: 0 }]]);
    best = { g, v, span, min: d, ended: false, event, ledger };
  }
  return best;
}

// Two masses with a unilateral damped spring at the hands. First brake
// the approach, then drive the arm extension from the guard's legs. The
// guard can yield against the next row. The arms cannot pull on release.
function press(p: Press, t: number, dt: number) {
  const { event: e, v, g, span } = p;
  const age = t - e.start;
  const dx = g.px - v.px,
    dz = g.pz - v.pz;
  const d = hypot(dx, dz);
  if (
    age > 0.345 ||
    (age > 0.126 && d > span + 0.128 * g.scale) ||
    d > span + 0.16 * g.scale ||
    v.planted ||
    g.planted ||
    g.clearance > 0 ||
    v.clearance > 0 ||
    dx * e.nx + dz * e.nz < 0.8 * d
  ) {
    p.ended = true;
    // Once released the visitor takes a recovery stride in the direction
    // of the shove. This is an intent subject to steering and collisions.
    v.rebound = { nx: e.nx, nz: e.nz, until: t + 0.48 + 0.18 * v.mood, speed: 1.16 + 0.29 * e.speed };
    return;
  }
  const nx = dx / d,
    nz = dz / d;
  const closing = (v.vx - g.vx) * nx + (v.vz - g.vz) * nz;
  const reduced = (v.mass * g.mass) / (v.mass + g.mass);
  const load = max(0, span + 0.092 * g.scale - d);
  const brake = max(0, 13.9 * closing + 86 * load);
  const phase = sat((age - 0.061) / (0.222 + 0.04 * g.shift));
  const extension = (10.2 + 2.1 * g.mood + 3.3 * e.speed) * Math.sin(Math.PI * phase);
  const j = dt * reduced * min(36, brake + extension);
  const cross = (v.vx - g.vx) * nz - (v.vz - g.vz) * nx;
  const shear = Math.sign(cross) * min(j * 0.29, abs(cross) * reduced * 0.34);
  const ix = nx * j + nz * shear,
    iz = nz * j - nx * shear;
  g.vx += ix / g.mass;
  g.vz += iz / g.mass;
  v.vx -= ix / v.mass;
  v.vz -= iz / v.mass;
  g.stagger = max(g.stagger, 0.56);
  v.stagger = max(v.stagger, 0.98);
  p.ledger.get(g.id)!.left += j;
  e.impulse += j;
  e.end = t;
  if (d < p.min) {
    p.min = d;
    e.time = t;
  }
}

export function rimPressure(crowd: Walker[], dt: number) {
  const free = new Float64Array(crowd.length);
  const active: Press[] = [];
  const catches: Catch[] = [];
  let now = 0;
  function advance(t: number, shape: Shape, open: number) {
    now = t;
    for (let i = active.length - 1; i >= 0; i--) {
      const p = active[i];
      if (p.ended && t - p.event.end > 0.19) active.splice(i, 1);
      else if (!p.ended) press(p, t, dt);
    }
    if (t < 0.84 || open < 0.55) return;
    for (const v of crowd) {
      if (
        free[v.id] > t ||
        (v.trip?.solo && t < v.trip.solo.end + 1.03) ||
        !visiting(v, t) ||
        v.planted ||
        v.clearance > 0
      )
        continue;
      const p = intercept(v, crowd, shape, free, t);
      if (!p) continue;
      free[v.id] = t + 2.5;
      free[p.g.id] = t + 1.56;
      active.push(p);
      catches.push(p.event);
      press(p, t, dt);
    }
  }
  function trace(a: Body, b: Body, nx: number, nz: number, j: number) {
    for (const p of active) {
      const towards = nx * p.event.nx + nz * p.event.nz > 0;
      const from = towards ? b : a,
        to = towards ? a : b;
      const sign = towards ? 1 : -1;
      // The discs may also meet underneath a fully folded arm.
      if (!p.ended && from === p.v && to === p.g) {
        p.event.impulse += j;
        p.ledger.get(to.id)!.left += j;
      } else transmit(p, now, from.id, to.id, nx * sign, nz * sign, j, 0.051 + 0.035 * crowd[to.id].shift);
    }
  }
  function finish() {
    const complete = catches.filter(e => e.end - e.start >= 0.165);
    for (const e of complete) {
      // Peak arm compression trails the closest approach of the hips.
      const lag = 0.076 + 0.036 * crowd[e.guard].shift;
      e.time = min(e.end - 0.064, e.start + lag + 0.21 * (e.time - e.start));
      e.relays = e.relays.filter(a => a.impulse >= 3.2).sort((a, b) => a.time - b.time);
    }
    return complete;
  }
  return { advance, trace, finish };
}
