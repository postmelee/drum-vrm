import { choreograph, stride } from '../../src/band/crowd/choreography.ts';
import { hz } from '../../src/band/crowd/drive.ts';

// A rounded footprint has a short segment from heel to toe. Seek the
// direction with greatest clearance on their separating axes, including
// the endpoint pairs. Avoid moving a crossing step further into a crowd.
function gap(a, b, x, z) {
  let distance = -Infinity,
    nx,
    nz;
  function test(dx, dz) {
    const l = Math.sqrt(dx * dx + dz * dz);
    if (l < 1e-7) return;
    const u = dx / l,
      v = dz / l;
    if (u * a.ax + v * a.az < -0.04) return;
    const d = u * x + v * z - Math.abs(u * a.fx + v * a.fz) - Math.abs(u * b.fx + v * b.fz);
    if (d > distance) {
      distance = d;
      nx = u;
      nz = v;
    }
  }
  test(a.ax, a.az);
  test(a.fz, -a.fx);
  test(-a.fz, a.fx);
  test(b.fz, -b.fx);
  test(-b.fz, b.fx);
  for (const i of [-1, 1]) for (const j of [-1, 1]) test(x + i * a.fx + j * b.fx, z + i * a.fz + j * b.fz);
  return { distance, nx, nz };
}
function shoe(out, p, mark, foot) {
  const [x, h, z, pitch, yaw] = foot;
  const c = Math.cos(mark.yaw) * p.scale,
    s = Math.sin(mark.yaw) * p.scale;
  const a = mark.yaw + (yaw * Math.PI) / 180;
  const vx = Math.sin(a) * p.scale,
    vz = Math.cos(a) * p.scale;
  // Match the actual ankle's arc about the toe or heel in rig.shoe().
  // A toe-off can raise the ankle high enough to meet a passing shoe.
  const tilt = (pitch * Math.PI) / 180,
    pivot = pitch > 0 ? 0.195 : -0.078;
  const offset = 0.059 + pivot * (1 - Math.cos(tilt)) + 0.095 * Math.sin(tilt);
  out.x = mark.x + c * x + s * z + offset * vx;
  out.z = mark.z - s * x + c * z + offset * vz;
  out.y = (h + 0.095 * Math.cos(tilt) + pivot * Math.sin(tilt)) * p.scale;
  out.fx = 0.081 * vx;
  out.fz = 0.081 * vz;
}
function pin(sites, f, t) {
  const p = f.p;
  const { index, k, lift } = stride(p, t, f.s, f.run);
  const row = sites[2 * p.id + (f.s > 0 ? 0 : 1)];
  const create = () => [0, 0, 0];
  const old = (row[index] ??= create()),
    next = (row[index + 1] ??= create());
  const share = 1 - 0.46 * f.run;
  return { ...f, old, next, k, lift, share, weight: share * ((1 - k) ** 2 + k * k) };
}
function offset(f, i) {
  return f.old[i] * (1 - f.k) + f.next[i] * f.k;
}
function shift(f, x, z) {
  const limit = 0.242 * f.p.scale;
  function adjust(v, k) {
    v[0] += x * k * f.share;
    v[1] += z * k * f.share;
    const d = Math.sqrt(v[0] ** 2 + v[1] ** 2);
    if (d > limit) {
      v[0] *= limit / d;
      v[1] *= limit / d;
    }
  }
  adjust(f.old, 1 - f.k);
  adjust(f.next, f.k);
}

// Each offset belongs to a complete support phase. Changing one footfall
// affects both the landing and the next takeoff, even when inspected in
// reverse. A passing shoe can lift higher in the middle of its swing.
function project({ a, b, radius, space = 0, own = false }) {
  // A previously clear shoe only needs revisiting if the relative
  // correction is large enough to close the original gap.
  const dx = offset(a, 0) - offset(b, 0),
    dz = offset(a, 1) - offset(b, 1);
  if (space > radius && dx * dx + dz * dz < (space - radius) ** 2) return;
  const dy = a.y - b.y + a.old[2] * a.lift - b.old[2] * b.lift;
  if (Math.abs(dy) >= radius) return;
  const x = a.x - b.x + dx;
  const z = a.z - b.z + dz;
  const { distance, nx, nz } = gap(a, b, x, z);
  const delta = Math.sqrt(radius ** 2 - dy ** 2) - distance;
  if (delta <= 0.0002) return;
  const top = dy > 0 ? a : b;
  if (!own && top.lift > 0.43 && Math.min(a.lift, b.lift) < 0.25 && Math.abs(dy) > 0.04) {
    const h = Math.sqrt(radius ** 2 - Math.max(0, distance) ** 2) - Math.abs(dy);
    top.old[2] = Math.min(0.11, top.old[2] + h / top.lift);
    if (Math.abs(a.y - b.y + a.old[2] * a.lift - b.old[2] * b.lift) >= radius - 0.0001) return;
  }
  const d = (0.81 * delta) / (a.weight + b.weight);
  shift(a, nx * d, nz * d);
  shift(b, -nx * d, -nz * d);
}

// A wedged stance can saturate the sole correction on one side of
// a narrow gap. Resolve any remaining near ankle pairs on the true
// ankle centres, giving the full residual to the less constrained foot.
function reserve({ a, b, own }) {
  if (own) return;
  const radius = 0.135 * (a.p.scale + b.p.scale) * 0.5;
  const dy = a.y - b.y + a.old[2] * a.lift - b.old[2] * b.lift;
  if (Math.abs(dy) >= radius) return;
  const x = a.x - b.x + offset(a, 0) - offset(b, 0) - (0.059 / 0.081) * (a.fx - b.fx);
  const z = a.z - b.z + offset(a, 1) - offset(b, 1) - (0.059 / 0.081) * (a.fz - b.fz);
  const d = Math.hypot(x, z);
  if (d * d + dy * dy >= radius * radius || d < 1e-5) return;
  const nx = x / d,
    nz = z / d;
  const size = Math.sqrt(radius * radius - dy * dy) - d;
  const move = size / (a.weight + b.weight);
  const along = f => nx * offset(f, 0) + nz * offset(f, 1);
  const prev = along(a) - along(b);
  shift(a, nx * move, nz * move);
  shift(b, -nx * move, -nz * move);
  const rest = size - (along(a) - along(b) - prev);
  if (rest > 0.0001) {
    shift(a, (nx * rest) / a.weight, (nz * rest) / a.weight);
    const left = size - (along(a) - along(b) - prev);
    if (left > 0.0001) shift(b, (-nx * left) / b.weight, (-nz * left) / b.weight);
  }
}

function solveBlock(people, poses, from, to) {
  const sites = Array.from({ length: people.length * 2 }, () => ({}));
  const states = people.map(p => ({
    p,
    feet: [
      { p, s: 1 },
      { p, s: -1 },
    ],
  }));
  const constraints = [];
  const rate = 60;
  for (let frame = Math.ceil(from * rate); frame < to * rate; frame++) {
    const t = frame / rate;
    for (const row of states) {
      const { p, feet } = row;
      const { mark, pose, solo, gaits } = poses[p.id](t);
      row.mark = mark;
      row.active = !!solo;
      if (solo) continue;
      for (let k = 0; k < 2; k++) {
        feet[k].run = gaits[k];
        shoe(feet[k], p, mark, pose.feet[k]);
      }
      // A change of direction can put the swing shoe across its own
      // support foot, even in the absence of another walker.
      const [left, right] = feet;
      const dx = left.x - right.x,
        dz = left.z - right.z;
      if (dx * dx + dz * dz < 0.32 ** 2 && Math.abs(left.y - right.y) < 0.15) {
        left.ax = Math.cos(mark.yaw);
        left.az = -Math.sin(mark.yaw);
        const across =
          dx * left.ax +
          dz * left.az -
          Math.abs(left.fx * left.ax + left.fz * left.az) -
          Math.abs(right.fx * left.ax + right.fz * left.az);
        if (across < 0.149 && gap(left, right, dx, dz).distance < 0.149)
          constraints.push({ a: pin(sites, left, t), b: pin(sites, right, t), radius: 0.149, own: true });
      }
      for (let j = 0; j < p.id; j++) {
        const other = states[j];
        const ax = mark.x - other.mark.x,
          az = mark.z - other.mark.z;
        if (other.active || ax * ax + az * az > 1.27 ** 2) continue;
        const mean = (p.scale + other.p.scale) / 2;
        for (const a of feet)
          for (const b of other.feet) {
            const x = a.x - b.x,
              z = a.z - b.z;
            if (x * x + z * z > (0.59 * mean) ** 2 || Math.abs(a.y - b.y) > 0.18) continue;
            a.ax = ax;
            a.az = az;
            const space = gap(a, b, x, z).distance;
            // Opposing recovery steps can close a gap by more than a shoe's
            // width. Include those pairs before applying either offset.
            if (space > 0.414 * mean) continue;
            constraints.push({ a: pin(sites, a, t), b: pin(sites, b, t), space, radius: 0.142 * mean });
          }
      }
    }
  }
  // Once the likely landings have been identified, also keep those
  // steps clear of the walker's own support foot.
  for (const rule of constraints) project(rule);
  for (const {
    p,
    feet: [a, b],
  } of states) {
    const frames = new Set();
    for (const [i, row] of sites.slice(p.id * 2, p.id * 2 + 2).entries()) {
      for (const [k, v] of Object.entries(row)) {
        if (Math.hypot(v[0], v[1]) < 0.006) continue;
        const time = (Number(k) - p.shift - (i ? 0 : 0.5)) * p.period;
        const first = Math.max(from, time - 0.69 * p.period),
          last = Math.min(to, time + p.period);
        for (let f = Math.ceil(first * rate); f < last * rate; f++) frames.add(f);
      }
    }
    for (const f of frames) {
      const t = f / rate;
      const { mark, pose, solo, gaits } = poses[p.id](t);
      if (solo) continue;
      a.run = gaits[0];
      b.run = gaits[1];
      shoe(a, p, mark, pose.feet[0]);
      shoe(b, p, mark, pose.feet[1]);
      a.ax = Math.cos(mark.yaw);
      a.az = -Math.sin(mark.yaw);
      constraints.push({ a: pin(sites, a, t), b: pin(sites, b, t), radius: 0.149, own: true });
    }
  }
  for (let i = 0; i < 11; i++) for (const constraint of constraints) project(constraint);
  for (let i = 0; i < 3; i++) for (const rule of constraints) reserve(rule);
  for (const row of sites)
    for (const [key, v] of Object.entries(row)) {
      if (Math.hypot(...v) < 0.0002) delete row[key];
      else for (let i = 0; i < 3; i++) v[i] = Math.round(v[i] * 10000) / 10000;
    }
  return sites;
}

// Keep the working set independent of song length. Each block solves
// two additional strides on either side, then publishes whole contacts
// by the midpoint of their support phase. No correction changes mid-step.
export function planSteps(people, cues, paths, from = 0, to = cues.drive.length / hz) {
  const sites = Array.from({ length: people.length * 2 }, () => ({}));
  const poses = choreograph(people, cues, paths);
  const end = Math.min(to, cues.drive.length / hz);
  const span = 9,
    handle = 1.2;
  for (let t = from; t < end; t += span) {
    const raw = solveBlock(people, poses, Math.max(from, t - handle), Math.min(end, t + span + handle));
    for (const [foot, steps] of raw.entries()) {
      const p = people[foot >> 1];
      for (const [key, value] of Object.entries(steps)) {
        const mid = (Number(key) + 0.26 - p.shift - (foot % 2 ? 0 : 0.5)) * p.period;
        if ((t === from || mid >= t) && (t + span >= end || mid < t + span)) sites[foot][key] = value;
      }
    }
  }
  return sites;
}
