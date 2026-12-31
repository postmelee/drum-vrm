import { ease, mix, sat } from '../model.ts';
import { sample, hz, type Response } from './drive.ts';
import { bodyMass, centerZ, type Listener } from './people.ts';
import { invitations, gate, type Trip } from './admission.ts';
import { rimPressure, type ReturnStep } from './rim-pressure.ts';
import { solver, type Body } from './contact.ts';

export const pathRate = 12;
const units = 2000; // half millimetres in signed 16-bit lanes
const substeps = 3;
const prepare = 1.24; // Seconds before a phrase to check entry and clear the swing.
const dt = 1 / (substeps * pathRate);

type Walker = Listener &
  Body & {
    angle: number;
    offset: number;
    trip?: Trip;
    rebound?: ReturnStep;
  };
export function pitShape(t: number) {
  return {
    cx: 0.31 * Math.sin(t * 0.49) + 0.19 * Math.sin(t * 0.81),
    cz: centerZ + 0.16 * Math.cos(t * 0.61),
    rx: 3.52 + 0.22 * Math.sin(t * 0.67),
    rz: 2.59 + 0.095 * Math.sin(t * 0.84),
  };
}

type Shape = ReturnType<typeof pitShape>;

function state(p: Listener, seed?: { x: number; z: number }): Walker {
  return {
    ...p,
    px: seed?.x ?? p.x,
    pz: seed?.z ?? p.z,
    vx: 0,
    vz: 0,
    radius: Math.max(0.251, 0.282 * p.scale),
    mass: bodyMass(p),
    clearance: 0,
    planted: false,
    stagger: 0,
    angle: gate(p),
    offset: 0,
  };
}

// Accelerate toward an intended velocity. Only the contact solver
// changes the velocity instantaneously. Recovery damps momentum while
// the feet replant, then lets the walker steer again.
function steer(p: Walker, x: number, z: number, speed: number, gain: number, holds?: Body[]) {
  const d = Math.sqrt(x * x + z * z);
  // Anticipate a sweeping foot. Aim for the nearer tangent before
  // reaching a planted dancer. Anyone still in motion can collide.
  if (holds && d > 0.12)
    for (const b of holds) {
      if (p === b) continue;
      const ox = b.px - p.px,
        oz = b.pz - p.pz;
      const depth = (ox * x + oz * z) / d;
      if (depth < 0.05 || depth > Math.min(d + 0.2, 2.71)) continue;
      const lateral = (ox * z - oz * x) / d;
      const radius = p.radius + b.radius + b.clearance + 0.1;
      if (Math.abs(lateral) >= radius) continue;
      const side = Math.abs(lateral) < 0.05 ? p.handed : Math.sign(lateral);
      const alpha = Math.asin(Math.min(1, radius / Math.hypot(ox, oz))) - Math.atan2(Math.abs(lateral), depth);
      const turn = side * alpha * ease((2.71 - depth) / 0.89);
      const c = Math.cos(turn),
        s = Math.sin(turn);
      [x, z] = [c * x - s * z, s * x + c * z];
    }
  const limit = Math.min(gain, speed / Math.max(d, 1e-5));
  const dx = x * limit - p.vx,
    dz = z * limit - p.vz;
  const hold = ease(p.stagger / 0.87);
  const force = 7.6 + 2.1 * p.mood;
  const a =
    Math.min(dt * (6.85 + p.mood), (dt * force) / Math.max(0.0001, Math.sqrt(dx * dx + dz * dz))) * (1 - 0.98 * hold);
  p.vx += dx * a - p.vx * hold * dt * 1.82;
  p.vz += dz * a - p.vz * hold * dt * 1.82;
  p.px += p.vx * dt;
  p.pz += p.vz * dt;
}

function watch(p: Walker, cues: Response, t: number, { cx, cz, rx, rz }: Shape) {
  const r = Math.sqrt(((p.px - cx) / rx) ** 2 + ((p.pz - cz) / rz) ** 2);
  const u = t + 0.25 - p.delay - Math.min(r, 1.6) * 0.23;
  const open = sample(cues.open, u);
  const effort = sample(cues.drive, u);
  // Delay by distance from the first few dancers. Move primarily
  // backwards or sideways while keeping a dense rail against the deck.
  const phi = p.phase,
    rail = ease((5.66 - p.z) / 0.86);
  const hustle = (0.33 + effort) * p.mood;
  const sway = (0.04 + 0.12 * hustle) * Math.sin(t * 0.924 + phi) + 0.09 * hustle * Math.sin(t * 2.64 + phi);
  const surge = hustle * (0.135 * Math.sin(t * 1.23 + p.x * 0.74) + 0.07 * Math.cos(t * 1.61 + phi));
  const x = p.x,
    z = p.z - centerZ;
  const a = Math.atan2(z / rz, x / rx) + open * p.offset;
  const ring = 1 + 0.039 * Math.sin(3 * a + t * 0.89) + 0.057 * Math.cos(2 * a - t * 0.54) + p.roll * 0.028;
  const rest = Math.sqrt((x / rx) ** 2 + (z / rz) ** 2);
  const away = sat((1.94 - rest) / 0.98);
  // Stretch several staggered rows around the void. Let the edge
  // continue drifting during loud sustains, including sideways eddies.
  const arc = a + open * (0.14 * Math.sin(0.84 * t + 2 * a) + 0.13 * p.roll) * away;
  const drift = (1 - 0.9 * rail) * open;
  const distance = rest + away * drift * (Math.max(0, ring - 0.84 * rest) + 0.044);
  const goalX = p.x + sway + mix(0, rx * Math.cos(arc) * distance - x + cx * open * away, 1 - rail);
  const goalZ =
    p.z + surge + (rz * Math.sin(arc) * distance - z + (cz - centerZ) * open * away) * (1 - rail) - effort * 0.1;

  let dx = goalX - p.px,
    dz = goalZ - p.pz;
  const gap = open * (ring + 0.034) - r;
  if (gap > 0 && r > 0.001 && rail < 0.8) {
    const push = gap * 1.95 * (1 - rail);
    dx += (push * (p.px - cx)) / (r * rx);
    dz += (push * (p.pz - cz)) / (r * rz);
  }
  steer(p, dx, dz, 1.32 + 0.68 * p.mood, 2.51 - 0.43 * rail);
}

function enter(p: Walker, q: Trip, t: number, { cx, cz, rx, rz }: Shape, holds: Body[]) {
  const { solo: s } = q;
  const a = q.angle + q.exit;
  const outX = cx + rx * Math.cos(a) * 1.12,
    outZ = cz + rz * Math.sin(a) * 1.12;
  p.offset = Math.atan2(Math.sin(a - p.angle), Math.cos(a - p.angle));
  if (s) {
    // Reserve space before loading the support leg. Its solved landing
    // is the anchor for the duration of the phrase. On release, the
    // dancer comes under the same steering and mass rules as everyone.
    const reach = s.move === 'NY_TwoStep' || s.move === 'FL_Stomp' ? 0.81 : 0.91;
    p.clearance = reach * ease((t - s.start + prepare) / 1.09) * ease((s.end + 0.88 - t) / 0.69);
    if (t >= s.arrive && t < s.depart) {
      if (!p.planted) {
        s.x = p.px;
        s.z = p.pz;
      }
      p.planted = true;
      p.vx = 0;
      p.vz = 0;
      return;
    }
    p.planted = false;
    if (t < s.arrive) {
      const bend = q.bend * (1 - ease((t - q.start) / (s.arrive - q.start)));
      const pace = q.speed * ease((s.arrive + 0.18 - t) / 0.86);
      steer(p, q.x - p.px - bend * Math.sin(q.angle), q.z - p.pz + bend * Math.cos(q.angle), pace, 4.84);
    } else {
      steer(p, outX - p.px, outZ - p.pz, q.speed, 2.18, holds);
    }
    return;
  }

  // Reach through the passing gap.
  // A deflection can leave this trajectory entirely. Steering takes
  // control again only after the body has recovered from the impulse.
  const u = ease((t - q.start) / (q.pass - q.start));
  const nx = Math.cos(q.angle),
    nz = Math.sin(q.angle);
  const x = q.x - q.reach * nx - q.bend * nz * (1.37 - u);
  const z = q.z - q.reach * nz + q.bend * nx * (1.37 - u);
  const turn = ease((t - q.pass - q.reach * 0.27 + 0.17) / 0.78);
  steer(p, mix(x, outX, turn) - p.px, mix(z, outZ, turn) - p.pz, q.speed, 3.21, holds);
}

function move(p: Walker, cues: Response, t: number, shape: Shape, holds: Body[]) {
  p.clearance = 0;
  p.stagger = Math.max(0, p.stagger - dt * (1.78 + 0.58 * p.mood));
  if (p.rebound && t < p.rebound.until) {
    const { nx, nz, speed } = p.rebound;
    steer(p, -nx, -nz, speed, 3.7, holds);
    return;
  }
  const trip = p.trip;
  if (trip && t <= trip.end) {
    const s = trip.solo;
    // Someone pinned at the edge can abandon a wide kick and keep
    // moving. Reserve space only after an actual approach to the mark.
    if (
      s &&
      t >= s.start - prepare &&
      t < s.start - prepare + dt &&
      Math.hypot((p.px - shape.cx) / shape.rx, (p.pz - shape.cz) / shape.rz) > 0.9
    ) {
      trip.solo = undefined;
      trip.reach = 0.74;
    }
    const landing = !p.planted;
    enter(p, trip, t, shape, holds);
    if (landing && p.planted && s) cues.solos?.[p.id].push(s);
  } else {
    p.planted = false;
    // A person displaced along the perimeter drifts back around it,
    // gradually filling the middle as the music subsides.
    p.offset *= 1 - dt * 0.38;
    watch(p, cues, t, shape);
  }
}

export function planPaths(cues: Response, people: Listener[], seeds?: { x: number; z: number }[]) {
  const admit = invitations(cues, people);
  cues.impacts = people.map(() => []);
  const crowd = people.map(p => state(p, seeds?.[p.id]));
  const rim = rimPressure(crowd, dt);
  const solve = solver(crowd, rim.trace);
  const holds: Body[] = [];
  const steps = Math.ceil((cues.drive.length * pathRate) / hz) + 1;
  const raw = new Float32Array(steps * crowd.length * 2);
  for (let index = -18 * substeps; index <= (steps - 1) * substeps; index++) {
    const t = index * dt;
    const shape = pitShape(Math.max(0, t));
    admit(crowd, t, shape);
    holds.length = 0;
    for (const p of crowd) if (p.clearance > 0) holds.push(p);
    for (const p of crowd) move(p, cues, t, shape, holds);
    const pressure = sample(cues.open, t);
    rim.advance(t, shape, t < cues.drive.length / hz - 0.84 ? pressure : 0);
    solve(
      t,
      pressure > 0.5 ? 7 : 4,
      t > 0 && t < cues.drive.length / hz && pressure > 0.13 ? cues.impacts : undefined,
    );
    if (index < 0 || index % substeps) continue;
    for (const p of crowd) {
      const i = 2 * (steps * p.id + index / substeps);
      raw[i] = p.px;
      raw[i + 1] = p.pz;
    }
  }
  delete cues.yields;
  cues.catches = rim.finish();
  const paths = new Int16Array(raw.length);
  // Light antialiasing leaves a sharp velocity change at a collision.
  for (const p of crowd)
    for (let k = 0; k < steps; k++) {
      const i = 2 * (p.id * steps + k),
        prev = k ? i - 2 : i,
        next = k + 1 < steps ? i + 2 : i;
      for (const d of [0, 1]) {
        paths[i + d] = Math.round((0.12 * raw[prev + d] + 0.76 * raw[i + d] + 0.12 * raw[next + d]) * units);
      }
    }
  return paths;
}

export function pathReader(paths: Int16Array, count: number) {
  const steps = paths.length / (count * 2);
  if (!(steps >= 2 && Number.isInteger(steps))) throw Error('Invalid floor trajectory');
  return (id: number, t: number) => {
    const s = Math.max(0, Math.min(steps - 1, t * pathRate)),
      i = Math.floor(s);
    const k = (id * steps + i) * 2,
      j = i + 1 < steps ? k + 2 : k;
    return { x: mix(paths[k], paths[j], s - i) / units, z: mix(paths[k + 1], paths[j + 1], s - i) / units };
  };
}
// Rejoin the same people in the silent handles. Straight blends can
// exchange two neighbours in one frame. Alternate time smoothing and
// separation along the seam, keeping both ends fixed, before foot IK.
export function closeLoop(paths: Int16Array, people: Listener[], duration: number, pad: number) {
  const stride = paths.length / (2 * people.length);
  const crowd = people.map(p => state(p)),
    solve = solver(crowd);
  const cycle = Math.round(duration * pathRate);
  const start = Math.max(cycle, Math.round((duration + pad - 4) * pathRate));
  const end = Math.max(start + 2, Math.round((duration + pad - 1) * pathRate));
  for (let i = start + 1; i < stride; i++) {
    const w = ease((i - start) / (end - start));
    for (const p of crowd) {
      const k = 2 * (stride * p.id + i);
      paths[k] = Math.round(mix(paths[k], paths[k - 2 * cycle], w));
      paths[k + 1] = Math.round(mix(paths[k + 1], paths[k + 1 - 2 * cycle], w));
    }
  }
  for (let pass = 0; pass < 36; pass++) {
    const weight = pass === 0 ? 0 : 0.38;
    for (let j = start + 1; j < end; j++) {
      const i = pass % 2 ? end + start - j : j;
      for (const p of crowd) {
        const k = 2 * (stride * p.id + i);
        p.px = (paths[k] + weight * (paths[k - 2] + paths[k + 2] - 2 * paths[k])) / units;
        p.pz = (paths[k + 1] + weight * (paths[k - 1] + paths[k + 3] - 2 * paths[k + 1])) / units;
      }
      solve(i / pathRate, pass === 0 ? 8 : 3);
      for (const p of crowd) {
        const k = 2 * (stride * p.id + i);
        paths[k] = Math.round(p.px * units);
        paths[k + 1] = Math.round(p.pz * units);
      }
    }
  }
}
