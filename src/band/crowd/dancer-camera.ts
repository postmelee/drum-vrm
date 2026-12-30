import { Vector3 } from 'three';
import { at, before, ease, mix, sat } from '../model.ts';
import type { Response } from './drive.ts';
import type { pathReader } from './flow.ts';
import { bounds, centerZ, tau } from './people.ts';
import { selectClip } from './reference.ts';
import { floorY } from './room.ts';
import { blocked, distance, type Point } from './sightline.ts';
import type { Solo } from './turns.ts';

export type DancerEvent = Point & {
  id: number;
  time: number;
  angle: number;
  score: number;
  side: number;
  start: number;
  end: number;
};
const radius = 2.56,
  elevation = 2.52,
  buffer = 1.12;
function accent(cues: Response, solo: Solo) {
  const clip = cues.reference && selectClip(cues.reference, solo);
  if (!clip) return { phase: 0.5, energy: 0.45, silhouette: (_: number) => 0 };
  // Look for a clean silhouette at the height of an action, not a
  // preselected second in a particular recording.
  let energy = 0,
    phase = 0.5;
  for (const [i, f] of clip.frames.entries()) {
    const u = i / (clip.frames.length - 1);
    if (u < 0.15 || u > 0.85) continue;
    const foot = Math.max(f[25], f[32]);
    const weight = foot + 0.18 * sat(Math.abs(f[6]) / 60) + 0.12 * sat(Math.abs(f[7]) / 45);
    if (weight > energy) {
      energy = weight;
      phase = u;
    }
  }
  // A clear centre can still hide an entire kick behind the torso.
  // Measure the horizontal screen component relative to the pelvis,
  // allowing for a mirrored stance and the performer's stage heading.
  const high = Math.round(phase * (clip.frames.length - 1));
  const rays = [-2, 0, 2].map(delta => {
    const f = clip.frames[high + delta];
    const i = f[25] > f[32] ? 24 : 31;
    const dx = (f[i] - f[0]) * (solo.mirror ? -1 : 1),
      dz = f[i + 2] - f[2];
    return {
      direction: solo.yaw + Math.atan2(dx, dz),
      size: sat((f[i + 1] - 0.35) / 0.5) * sat(Math.hypot(dx, dz) / 0.62),
    };
  });
  const silhouette = (yaw: number) =>
    rays.reduce((e, r, k) => e + (k === 1 ? 0.62 : 0.19) * r.size * (1 - Math.abs(Math.sin(yaw - r.direction))), 0);
  return { phase, energy, silhouette };
}

const arc = (dt: number) => 0.14 * Math.tanh(dt * 0.86);
function position(p: Point, yaw: number, reach: number, h: number) {
  return new Vector3(p.x + Math.sin(yaw) * reach, floorY + h, p.z + Math.cos(yaw) * reach);
}

// Compare obstructions during wind-up, release and landing. Favour the
// front three-quarter view, with a clear line down to the planted foot.
export function dancerPlan(q: Response, path: ReturnType<typeof pathReader>, count: number) {
  const options: DancerEvent[] = [];
  for (const [id, solos] of (q.solos ?? []).entries())
    for (const s of solos) {
      const { phase, energy, silhouette } = accent(q, s);
      const time = mix(s.start, s.end, phase);
      const samples = Array.from({ length: 13 }, (_, i) => {
        const dt = (i - 6) * 0.18;
        const p = path(id, time + dt),
          people: Point[] = [];
        for (let j = 0; j < count; j++)
          if (j !== id) {
            const other = path(j, time + dt);
            if (distance(other, p) < 3.6) people.push(other);
          }
        return { dt, p, people };
      });
      const side = s.mirror ? -1 : 1;
      let score = -Infinity,
        angle = 0;
      for (let k = 0; k < 24; k++) {
        const yaw = s.yaw + (tau * k) / 24;
        let sum = 0,
          worst = 0;
        for (const { dt, p, people } of samples) {
          const eye = position(s, yaw + side * arc(dt), radius, elevation);
          if (Math.abs(eye.x) > bounds.x - 0.1 || eye.z < bounds.front + 0.13 || eye.z > bounds.back) {
            worst = Infinity;
            break;
          }
          const mask = blocked(eye, p, people);
          worst = Math.max(worst, mask * (1 - 0.52 * Math.abs(dt)));
          sum += mask;
        }
        const front = Math.cos(yaw - s.yaw);
        const visibility = 1 - sum / 13 - 0.68 * worst - 0.17 * Math.abs(front - 0.86) - 0.84 * silhouette(yaw);
        if (visibility > score) {
          score = visibility;
          angle = yaw;
        }
      }
      if (score > 0.18)
        options.push({ id, time, angle, score: score + energy, side, x: s.x, z: s.z, start: s.start, end: s.end });
    }
  const chosen: DancerEvent[] = [];
  for (const v of options.sort((a, b) => b.score - a.score)) {
    if (chosen.every(e => Math.abs(e.time - v.time) >= 4.64)) chosen.push(v);
  }
  return chosen.sort((a, b) => a.time - b.time);
}

// Dedicated manual lens: glide to another participant along the shortest
// arc and boom up above intervening heads. Derive every value from time
// so a seek cannot change the selected person or reverse the arc.
export function dancerFrame(events: DancerEvent[] = [], seconds: number, side = 0) {
  const i = before(events, seconds, at);
  const a = events[i],
    b = events[i + 1];
  const angle = (e: DancerEvent) => e.angle + (side || e.side) * arc(seconds - e.time);
  let yaw = 0.6 + 0.19 * Math.sin(0.47 * seconds),
    focus = 0,
    x = 0,
    z = centerZ;
  if (a && b) {
    const gap = b.time - a.time;
    const t = seconds - a.time;
    const k = ease((t - buffer) / (gap - 2 * buffer));
    const diff = b.angle - a.angle;
    // Lift the second angle once, independently of the pan. Otherwise
    // opposite-facing shots may flip directions halfway across the gap.
    const turn = Math.atan2(Math.sin(diff), Math.cos(diff)) - diff;
    yaw = mix(angle(a), angle(b) + turn, k);
    x = mix(a.x, b.x, k);
    z = mix(a.z, b.z, k);
    focus = 1 - ease((Math.min(t, gap - t) - buffer) / Math.min(2, gap * 0.5 - buffer));
  } else if (a || b) {
    const e = a ?? b;
    yaw = angle(e);
    x = e.x;
    z = e.z;
    focus = 1 - ease((Math.abs(seconds - e.time) - buffer) / 2);
  }
  const aim = new Vector3(
    x * (0.37 + 0.63 * focus),
    floorY + mix(1.11, 0.94, focus),
    mix(centerZ, z, 0.37 + 0.63 * focus),
  );
  const eye = position(aim, yaw, mix(3.14, radius, focus), mix(4.32, elevation, focus));
  eye.x = Math.max(-bounds.x, Math.min(bounds.x, eye.x));
  eye.z = Math.max(bounds.front, Math.min(bounds.back, eye.z));
  return { eye, aim, fov: mix(56, 47, focus) };
}
