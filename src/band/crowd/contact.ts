import { bounds } from './people.ts';
import type { Contact } from './turns.ts';

export interface Body {
  id: number;
  px: number;
  pz: number;
  vx: number;
  vz: number;
  mass: number;
  radius: number;
  clearance: number;
  planted: boolean;
  stagger: number;
}

// Coefficient of restitution for a yielding shoulder contact. The normal
// component is in N s. Sliding friction removes relative tangential speed,
// with its magnitude limited by the normal impulse.
export function collide(a: Body, b: Body, nx: number, nz: number, time: number, log?: Contact[][]) {
  const x = a.vx - b.vx,
    z = a.vz - b.vz;
  const speed = -(nx * x + nz * z);
  if (speed <= 0) return 0;
  const reduced = (a.mass * b.mass) / (a.mass + b.mass);
  const bounce = 0.09 + 0.16 * Math.min(1, speed / 3.4);
  const impulse = reduced * (1 + bounce) * speed;
  const limit = impulse * 0.24;
  const drag = Math.max(-limit, Math.min(limit, (nz * x - nx * z) * reduced));
  if (log && speed >= 0.85 && impulse > 18) {
    function entry(p: Body, other: Body, sign: number) {
      return {
        time,
        other: other.id,
        nx: sign * nx,
        nz: sign * nz,
        speed,
        impulse,
        mass: p.mass,
        vx: p.vx,
        vz: p.vz,
        ox: other.vx,
        oz: other.vz,
      };
    }
    const list = log[a.id];
    // A short chain of solver impulses from one squeeze is one reaction.
    let fresh = true;
    for (let i = list.length - 1; i >= 0 && list[i].time > time - 0.43; i--) {
      if (list[i].other === b.id) {
        fresh = false;
        break;
      }
    }
    if (fresh) {
      log[a.id].push(entry(a, b, 1));
      log[b.id].push(entry(b, a, -1));
    }
  }
  const ix = nx * impulse - nz * drag,
    iz = nz * impulse + nx * drag;
  a.vx += ix / a.mass;
  a.vz += iz / a.mass;
  b.vx -= ix / b.mass;
  b.vz -= iz / b.mass;
  // Lost support briefly limits voluntary acceleration, so a shove
  // carries into following bodies and the next support step.
  a.stagger = Math.max(a.stagger, Math.min(1, (impulse / a.mass) * 0.97));
  b.stagger = Math.max(b.stagger, Math.min(1, (impulse / b.mass) * 0.97));
  return impulse;
}

type Trace = (a: Body, b: Body, nx: number, nz: number, impulse: number) => void;
function separate(a: Body, b: Body, t: number, events?: Contact[][], trace?: Trace) {
  const x = a.px - b.px,
    z = a.pz - b.pz;
  const distance = a.radius + b.radius;
  const space = distance + a.clearance + b.clearance;
  const d2 = x * x + z * z;
  if (d2 >= space * space || (a.planted && b.planted)) return;
  const d = Math.sqrt(d2);
  const nx = d < 1e-9 ? 1 : x / d,
    nz = d < 1e-9 ? 0 : z / d;
  if (d <= distance && !a.planted && !b.planted) {
    const j = collide(a, b, nx, nz, t, events);
    if (j > 0) trace?.(a, b, nx, nz, j);
  }
  // Extra room for a kicking foot is an anticipatory sidestep. A brush
  // with that buffer must never create a collision event.
  const wA = a.planted ? 0 : 1 / ((1 + a.clearance * 1.55) * a.mass);
  const wB = b.planted ? 0 : 1 / ((1 + b.clearance * 1.55) * b.mass);
  const k = wA / (wA + wB);
  if (space > distance) {
    const inward = Math.min(0, nx * (a.vx - b.vx) + nz * (a.vz - b.vz));
    a.vx -= nx * inward * k;
    a.vz -= nz * inward * k;
    b.vx += nx * inward * (1 - k);
    b.vz += nz * inward * (1 - k);
  }
  const dx = (space - d) * nx,
    dz = (space - d) * nz;
  a.px += k * dx;
  a.pz += k * dz;
  b.px -= (1 - k) * dx;
  b.pz -= (1 - k) * dz;
}

// One-cell neighbourhood for normal bodies. Dancers preparing a long
// reach leave this grid temporarily so their full envelope is tested.
const cell = 0.72,
  cols = 20,
  rows = 18;
export function solver(bodies: Body[], trace?: Trace) {
  const heads = new Int32Array(cols * rows),
    next = new Int32Array(bodies.length);
  const large: Body[] = [];
  return (t: number, passes: number, events?: Contact[][]) => {
    large.length = 0;
    for (const p of bodies) if (p.clearance > 0) large.push(p);
    for (let n = 0; n < passes; n++) {
      heads.fill(-1);
      for (const p of bodies) {
        if (p.clearance > 0) {
          for (const other of large) if (other.id < p.id) separate(p, other, t, events, trace);
          continue;
        }
        for (const other of large) separate(p, other, t, events, trace);
        const x = 2 + Math.floor((p.px + bounds.x) / cell),
          z = 2 + Math.floor((p.pz - bounds.front) / cell);
        const index = x + cols * z;
        for (let i = index - cols; i <= index + cols; i += cols) {
          for (let k = i - 1; k <= i + 1; k++)
            for (let j = heads[k]; j >= 0; j = next[j]) separate(p, bodies[j], t, events, trace);
        }
        next[p.id] = heads[index];
        heads[index] = p.id;
      }
      for (const p of bodies) {
        if (p.px > bounds.x) {
          p.px = bounds.x;
          p.vx = Math.min(0, p.vx);
        }
        if (p.px < -bounds.x) {
          p.px = -bounds.x;
          p.vx = Math.max(0, p.vx);
        }
        if (p.pz > bounds.back) {
          p.pz = bounds.back;
          p.vz = Math.min(0, p.vz);
        }
        if (p.pz < bounds.front) {
          p.pz = bounds.front;
          p.vz = Math.max(0, p.vz);
        }
      }
    }
  };
}
