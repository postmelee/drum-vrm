import { Vector3 } from 'three';
import { ease, mix, sat } from '../model.ts';
import type { Response } from './drive.ts';
import type { pathReader } from './flow.ts';
import { centerZ } from './people.ts';
import { floorY } from './room.ts';
import { blocked, type Point } from './sightline.ts';

type Path = ReturnType<typeof pathReader>;
export interface RimShot {
  time: number;
  start: number;
  end: number;
  guard: number;
  visitor: number;
  aim: Point;
  approach: Point;
  follow: Point;
  angle: number;
  height: number;
  side: number;
  score: number;
}
const reach = 2.5;
const blend = (a: Point, b: Point, k: number) => ({ x: mix(a.x, b.x, k), z: mix(a.z, b.z, k) });
function near(shot: RimShot, t: number, side: number) {
  const dt = t - shot.time;
  const arrive = ease((dt + 1.04) / 1.11),
    follow = ease((dt + 0.045) / 1.04);
  const center = blend(blend(shot.approach, shot.aim, arrive), shot.follow, follow);
  const tight = ease((dt + 0.97) / 0.89) * ease((0.95 - dt) / 0.83);
  const aim = new Vector3(center.x, floorY + 1.08 + 0.2 * tight, center.z);
  const angle = shot.angle + 0.072 * (side || shot.side) * Math.tanh(dt * 1.45);
  const radius = 2.13 - 0.77 * tight;
  const eye = new Vector3(
    aim.x + Math.sin(angle) * radius,
    floorY + shot.height + 0.34 * (1 - tight),
    aim.z + Math.cos(angle) * radius,
  );
  return { eye, aim, fov: 47 - (14.4 + 7.2 * (shot.height - 2.62)) * tight };
}

// Rate an uninterrupted view of the approach, both forearms and the
// reaction behind them. Stay inside the room on both sides of a cut.
export function rimPlan(cues: Response, path: Path, count: number) {
  const proposed: RimShot[] = [];
  for (const e of cues.catches ?? []) {
    const { visitor, guard, time, nx, nz } = e;
    const a = path(visitor, time),
      b = path(guard, time);
    const aim = blend(a, b, 0.5);
    const pad = e.relays.filter(r => r.support?.pads);
    const chain = pad.reduce((k, h) => Math.max(k, h.depth), 0);
    const approach = blend(aim, path(visitor, time - 0.57), 0.45);
    const follow = blend(aim, path(guard, time + 0.47), 0.53);
    const samples = [-0.78, -0.42, -0.13, 0, 0.135, 0.29, 0.58, 0.85].map(dt => {
      const t = time + dt;
      const p = path(visitor, t),
        q = path(guard, t);
      const others = [];
      for (let i = 0; i < count; i++)
        if (i !== guard && i !== visitor) {
          const at = path(i, t);
          if (Math.abs(at.x - aim.x) < 3.6 && Math.abs(at.z - aim.z) < 3.6) others.push(at);
        }
      return { t, p, q, others, core: Math.abs(dt) < 0.3 };
    });
    let best: RimShot | undefined;
    for (const side of [-1, 1])
      for (const arc of [0.68, 0.86, 1.04, 1.22, 1.42])
        for (const height of [2.62, 3.16]) {
          const angle = Math.atan2(nx, nz) + side * arc;
          const shot = {
            time,
            start: e.start,
            end: e.end,
            visitor,
            guard,
            aim,
            approach,
            follow,
            angle,
            height,
            side,
            score: 0,
          };
          let cost = 0.93 * Math.abs(arc - 0.88) + 0.31 * (height - 2.62);
          for (const { t, p, q, others, core } of samples) {
            const { eye } = near(shot, t, side);
            if (Math.abs(eye.x) > 5.4 || eye.z < 4.61 || eye.z > 13.47) {
              cost = Infinity;
              break;
            }
            // Keep the camera on the visitor's back side. Check each
            // scapula, not the legs beneath a deliberately tight crop.
            const palm = blend(p, q, 0.51);
            const edge = (s: number) =>
              blocked(eye, { x: palm.x + s * 0.119 * nz, z: palm.z - s * 0.119 * nx }, others);
            const cover = Math.max(edge(1), edge(-1));
            if (core && cover > 0.895) {
              cost = Infinity;
              break;
            }
            cost +=
              (core ? 0.39 : 0.075) * (cover + 0.12 * Math.max(blocked(eye, p, others), blocked(eye, q, others)));
          }
          if (!Number.isFinite(cost)) continue;
          shot.score =
            0.39 * chain +
            0.45 * sat(e.speed / 2.6) +
            0.5 * sat(e.impulse / 310) +
            0.28 * sat(pad.length / 3) -
            cost;
          if (!best || best.score < shot.score) best = shot;
        }
    if (best) proposed.push(best);
  }
  const shots: RimShot[] = [];
  for (const item of proposed.sort((a, b) => b.score - a.score)) {
    if (shots.every(h => Math.abs(h.time - item.time) >= 2 * reach)) shots.push(item);
  }
  return shots.sort((a, b) => a.time - b.time);
}

export function rimFrame(shots: RimShot[] | undefined, t: number, side = 0) {
  const shot = shots?.find(s => Math.abs(t - s.time) < reach);
  const overview = {
    eye: new Vector3(2.72 + 0.45 * Math.sin(0.34 * t), 4.05, centerZ + 2.45),
    aim: new Vector3(0, floorY + 0.91, centerZ),
    fov: 54,
  };
  if (!shot) return overview;
  const { eye, aim, fov } = near(shot, t, side);
  const k = ease((reach - Math.abs(t - shot.time)) / (reach - 0.84));
  return { eye: overview.eye.lerp(eye, k), aim: overview.aim.lerp(aim, k), fov: mix(overview.fov, fov, k) };
}
