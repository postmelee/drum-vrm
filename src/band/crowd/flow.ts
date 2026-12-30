import { ease, mix, sat } from '../model.ts';
import { sample, hz, type Response } from './drive.ts';
import { bounds, centerZ, type Listener } from './people.ts';
import { rounds, soloTarget } from './turns.ts';

export const pathRate = 12;
const units = 2000; // half millimetres in signed 16-bit lanes
type Walker = Listener & {
  vx: number;
  vz: number;
  px: number;
  pz: number;
  ox: number;
  oz: number;
  radius: number;
  turns: ReturnType<typeof rounds>;
};
export function pitShape(t: number) {
  return {
    cx: 0.31 * Math.sin(t * 0.49) + 0.19 * Math.sin(t * 0.81),
    cz: centerZ + 0.16 * Math.cos(t * 0.61),
    rx: 3.52 + 0.22 * Math.sin(t * 0.67),
    rz: 2.59 + 0.095 * Math.sin(t * 0.84),
  };
}

function move(p: Walker, cues: Response, t: number) {
  p.ox = p.px;
  p.oz = p.pz;
  const { cx, cz, rx, rz } = pitShape(t);
  const r = Math.sqrt(((p.px - cx) / rx) ** 2 + ((p.pz - cz) / rz) ** 2);
  const u = t + 0.25 - p.delay - Math.min(r, 1.6) * 0.23;
  const open = sample(cues.open, u);
  const effort = sample(cues.drive, u);
  p.radius = 0.292 * p.scale;
  if (p.core) {
    const action = soloTarget(p, p.turns, t);
    p.px = action.x;
    p.pz = action.z;
    let ramp = 0;
    for (const s of p.turns) {
      if (s.start > t + 1) break;
      if (s.end >= t - 0.7)
        ramp = Math.max(ramp, Math.min(ease((t - s.start + 0.93) / 0.85), ease((s.end + 0.62 - t) / 0.55)));
    }
    p.radius += 0.857 * Math.max(0.21 * open, ramp);
    return;
  }
  // Delay by distance from the first few dancers. Move primarily
  // backwards or sideways while keeping a dense rail against the deck.
  const phi = p.phase,
    rail = ease((5.66 - p.z) / 0.86);
  const hustle = (0.33 + effort) * p.mood;
  const sway = (0.04 + 0.12 * hustle) * Math.sin(t * 0.924 + phi) + 0.09 * hustle * Math.sin(t * 2.64 + phi);
  const surge = hustle * (0.135 * Math.sin(t * 1.23 + p.x * 0.74) + 0.07 * Math.cos(t * 1.61 + phi));
  const x = p.x,
    z = p.z - centerZ;
  const a = Math.atan2(z / rz, x / rx);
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
  const dx = goalX - p.px,
    dz = goalZ - p.pz;
  const resistance = rail * 0.14 + 0.61;
  p.vx = p.vx * (1 - resistance) + dx * 1.4;
  p.vz = p.vz * (1 - resistance) + dz * 1.4;
  const clearance = open * (ring + 0.034) - r;
  if (clearance > 0 && r > 0.001 && rail < 0.8) {
    const push = clearance * 4.4 * (1 - rail);
    p.vx += (push * (p.px - cx)) / (r * rx);
    p.vz += (push * (p.pz - cz)) / (r * rz);
  }
  const speed = Math.sqrt(p.vx ** 2 + p.vz ** 2);
  const step = Math.min(1, (1.32 + 0.68 * p.mood) / Math.max(0.001, speed)) / pathRate;
  p.px += p.vx * step;
  p.pz += p.vz * step;
}

// Several position-based separation passes, using a spatial grid for
// neighbouring bodies. The core trajectories carry their own clearances.
const cell = 0.73;
const columns = 20;
function separate(crowd: Walker[], heads: Int32Array, links: Int32Array) {
  heads.fill(-1);
  for (const p of crowd) {
    const col = 2 + Math.floor((p.px + bounds.x) / cell);
    const row = 2 + Math.floor((p.pz - bounds.front) / cell);
    const index = col + columns * row;
    // Core walkers come first and may have longer reach than one cell.
    for (let k = -columns; k <= columns; k += columns) {
      for (let slot = index + k - 1; slot <= index + k + 1; slot++) {
        for (let j = heads[slot]; j >= 0; j = links[j]) pushApart(p, crowd[j]);
      }
    }
    if (!p.core) {
      for (let j = 0; crowd[j]?.core; j++) pushApart(p, crowd[j]);
      links[p.id] = heads[index];
      heads[index] = p.id;
    }
  }
  for (const p of crowd) {
    const d = Math.sqrt((p.px - p.ox) ** 2 + (p.pz - p.oz) ** 2);
    if (!p.core && d > 0.24) {
      p.px = p.ox + ((p.px - p.ox) * 0.24) / d;
      p.pz = p.oz + ((p.pz - p.oz) * 0.24) / d;
    }
    p.px = Math.max(-bounds.x, Math.min(bounds.x, p.px));
    p.pz = Math.max(bounds.front, Math.min(bounds.back, p.pz));
  }
}
function pushApart(a: Walker, b: Walker) {
  const x = a.px - b.px,
    z = a.pz - b.pz;
  const sum = a.radius + b.radius,
    d2 = x * x + z * z;
  if (d2 >= sum * sum || d2 < 1e-12) return;
  const force = (sum / Math.sqrt(d2) - 1) * (b.core ? 0.8 : 0.52);
  a.px += x * force;
  a.pz += z * force;
  if (!b.core) {
    b.px -= x * force;
    b.pz -= z * force;
  }
}

export function planPaths(cues: Response, people: Listener[], seeds?: { x: number; z: number }[]) {
  const crowd: Walker[] = people.map(p => ({
    ...p,
    px: seeds?.[p.id].x ?? p.x,
    pz: seeds?.[p.id].z ?? p.z,
    ox: p.x,
    oz: p.z,
    vx: 0,
    vz: 0,
    radius: 0,
    turns: rounds(cues, p),
  }));
  const steps = Math.ceil((cues.drive.length * pathRate) / hz) + 1;
  const raw = new Float32Array(steps * crowd.length * 2);
  const heads = new Int32Array(columns * 18),
    links = new Int32Array(crowd.length);
  for (let frame = -18; frame < steps; frame++) {
    const t = Math.max(0, frame) / pathRate;
    for (const p of crowd) move(p, cues, t);
    const passes = sample(cues.open, t) > 0.55 ? 22 : 14;
    for (let iter = 0; iter < passes; iter++) separate(crowd, heads, links);
    for (const p of crowd) {
      p.vx = (p.px - p.ox) * pathRate;
      p.vz = (p.pz - p.oz) * pathRate;
      if (frame >= 0) {
        const j = (steps * p.id + frame) * 2;
        raw[j] = p.px;
        raw[j + 1] = p.pz;
      }
    }
  }
  const paths = new Int16Array(raw.length);
  // Remove solver chatter before generating foot contacts.
  for (const p of crowd)
    for (let k = 0; k < steps; k++) {
      const index = (p.id * steps + k) * 2;
      const prior = index - (k > 0 ? 2 : 0),
        next = index + (k + 1 < steps ? 2 : 0);
      for (const d of [0, 1]) {
        const v = (raw[prior + d] + 2 * raw[index + d] + raw[next + d]) * 0.25;
        paths[index + d] = Math.round(v * units);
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
// Close a silent group loop on its padded handles. Blend trajectories
// before IK, then resolve the neighbours again so two converging paths
// cannot occupy the same spot just before the wrap.
export function closeLoop(paths: Int16Array, people: Listener[], duration: number, pad: number) {
  const stride = paths.length / (2 * people.length);
  const heads = new Int32Array(columns * 18),
    links = new Int32Array(people.length);
  const crowd: Walker[] = people.map(p => ({
    ...p,
    px: p.x,
    pz: p.z,
    ox: p.x,
    oz: p.z,
    vx: 0,
    vz: 0,
    radius: 0.274 * p.scale,
    turns: [],
  }));
  const cycle = duration * pathRate;
  const start = (duration + pad - 3) * pathRate;
  for (let i = start; i < stride; i++) {
    const w = ease((i - start) / (1.55 * pathRate));
    for (const p of crowd) {
      const k = 2 * (stride * p.id + i);
      p.ox = p.px = mix(paths[k], paths[k - 2 * cycle], w) / units;
      p.oz = p.pz = mix(paths[k + 1], paths[k + 1 - 2 * cycle], w) / units;
    }
    if (w < 1) for (let pass = 0; pass < 14; pass++) separate(crowd, heads, links);
    for (const p of crowd) {
      const k = 2 * (stride * p.id + i);
      paths[k] = Math.round(p.px * units);
      paths[k + 1] = Math.round(p.pz * units);
    }
  }
}
