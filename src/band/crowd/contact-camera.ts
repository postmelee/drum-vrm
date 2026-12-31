import { PerspectiveCamera, Vector3 } from 'three';
import { at, before, ease, mix, sat } from '../model.ts';
import { sample, type Response } from './drive.ts';
import { pathReader } from './flow.ts';
import { centerZ } from './people.ts';
import { floorY } from './room.ts';

import { blocked, distance, type Point } from './sightline.ts';
import { rimPlan, type RimShot } from './rim-camera.ts';
import { dancerPlan, type DancerEvent } from './dancer-camera.ts';
type Pair = { a: number; b: number; time: number; approach: Point; hit: Point; release: Point };
export type ContactEvent = Pair & { speed: number; impulse: number; score: number; side: number; angle: number };
export type ContactCamera = { events: ContactEvent[]; dancers?: DancerEvent[]; rim?: RimShot[] };

const lead = 3.45,
  tail = 3.85;
const radius = 2.91,
  height = floorY + 3.27;
// Follow the combined movement, without inheriting either runner's sudden
// velocity reversal. The two ramps overlap through the instant of contact.
function target(pair: Pair, dt: number) {
  const { approach, hit, release } = pair;
  const incoming = 1 - ease((dt + 1.43) / 1.62);
  const outgoing = ease((dt + 0.25) / 1.76);
  return {
    x: hit.x + (approach.x - hit.x) * incoming + (release.x - hit.x) * outgoing,
    z: hit.z + (approach.z - hit.z) * incoming + (release.z - hit.z) * outgoing,
  };
}

// Keep the subjects in the 16:9 picture for 1.2 seconds on either side.
// Project a conservative head/sole envelope every 100 ms. At 400 ms
// intervals also check for bystanders between the camera and either body.
function chooseAngle(pair: Pair, path: ReturnType<typeof pathReader>, count: number) {
  const camera = new PerspectiveCamera(45, 16 / 9, 0.025, 40);
  const point = new Vector3();
  const frames = Array.from({ length: 25 }, (_, index) => {
    const dt = (index - 12) / 10;
    const t = pair.time + dt;
    const a = path(pair.a, t),
      b = path(pair.b, t);
    if (index % 4 !== 0) return { dt, a, b };
    const others: Point[] = [];
    for (let id = 0; id < count; id++) {
      if (id === pair.a || id === pair.b) continue;
      const p = path(id, t);
      if (distance(p, a) < 3 || distance(p, b) < 3) others.push(p);
    }
    return { dt, a, b, others };
  });
  let angle = 0,
    best = -Infinity;
  for (const side of [-1, 1]) {
    for (const arc of [0.18, 0.4, 0.64, 0.84, 1.06, 1.27, 1.46]) {
      const x = Math.sin(arc) * side,
        z = Math.cos(arc);
      let score = 0;
      for (const { dt, a, b, others } of frames) {
        const { eye, aim, fov } = compose(pair.time + dt, arc * side, pair);
        camera.position.copy(eye);
        camera.lookAt(aim);
        camera.fov = fov;
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
        let worst = 0;
        for (const p of [a, b]) {
          for (const y of [floorY, floorY + 2.08]) {
            const reach = y === floorY ? 0.24 : -0.07;
            point.set(p.x + reach * x, y, p.z + reach * z).project(camera);
            worst = Math.max(worst, Math.abs(point.x), Math.abs(point.y));
          }
        }
        if (worst > 0.925) {
          score = -Infinity;
          break;
        }
        if (!others) continue;
        const mask = Math.max(blocked(eye, a, others), blocked(eye, b, others));
        const span = Math.abs((a.x - b.x) * z - (a.z - b.z) * x);
        if (dt === 0 && (span < 0.41 || mask > 0.38)) {
          score = -Infinity;
          break;
        }
        score += (dt === 0 ? 2 : 1) * (sat(span / 0.73) - mask);
      }
      if (score > best) {
        angle = arc * side;
        best = score;
      }
    }
  }
  // Seven samples, with double weight on the impact.
  return { angle, visibility: best / 8 };
}

// Compute once from the same recorded trajectories that drive the skins.
// Resolve the two mirrored contact records once. Reserve enough time for
// the approach, catch step and retreat before attending to another pair.
export function contactCamera(cues: Response, paths: Int16Array, count: number): ContactCamera {
  const path = pathReader(paths, count);
  const candidates: ContactEvent[] = [];
  const visiting = (id: number, t: number) => cues.visits?.[id]?.some(v => v.start <= t && t <= v.end);
  for (const [a, contacts] of (cues.impacts ?? []).entries()) {
    for (const { other: b, time, speed, impulse } of contacts) {
      if (a >= b || speed < 1.3 || impulse < 52 || sample(cues.open, time) < 0.6) continue;
      if (!visiting(a, time) && !visiting(b, time)) continue;
      const mid = (t: number) => {
        const p = path(a, t),
          q = path(b, t);
        return { x: (p.x + q.x) / 2, z: (p.z + q.z) / 2 };
      };
      const pair = { a, b, time, approach: mid(time - 0.88), hit: mid(time), release: mid(time + 0.95) };
      // Both saved camera sides must fit between the room's returns.
      if ([pair.approach, pair.hit, pair.release].some(p => Math.abs(p.x) > 2.68 || Math.abs(p.z - centerZ) > 2.28))
        continue;
      const { angle, visibility } = chooseAngle(pair, path, count);
      if (visibility < 0.38) continue;
      const approach = distance(path(a, time - 0.72), path(b, time - 0.72));
      const release = distance(path(a, time + 0.84), path(b, time + 0.84));
      const score =
        2.3 * visibility +
        sat(impulse / 160) +
        0.6 * sample(cues.drive, time) +
        0.48 * sat((approach - 0.55) / 2) +
        0.43 * sat((release - 0.55) / 1.2);
      candidates.push({ ...pair, angle, side: Math.sign(angle), speed, impulse, score });
    }
  }
  const events: ContactEvent[] = [];
  for (const e of candidates.sort((a, b) => b.score - a.score)) {
    if (events.every(x => Math.abs(e.time - x.time) >= lead + tail)) events.push(e);
  }
  return {
    events: events.sort((a, b) => a.time - b.time),
    dancers: dancerPlan(cues, path, count),
    rim: rimPlan(cues, path, count),
  };
}

// Recording seconds, including between cuts. Interpolate the angle around
// the pit instead of cutting across the performers on a change of side.
export function contactFrame(plan: ContactCamera | undefined, seconds: number, side = 0) {
  const events = plan?.events ?? [];
  const i = before(events, seconds, at);
  const prev = events[i],
    next = events[i + 1];
  const view = (e: ContactEvent) => (side ? side * Math.abs(e.angle) : e.angle);
  let angle = 0.71 * (side || 1);
  if (prev && next) {
    const u = ease((seconds - prev.time - 1.2) / (next.time - prev.time - 2.4));
    angle = mix(view(prev), view(next), u);
  } else if (prev || next) angle = view(prev ?? next);
  const pair = prev && seconds <= prev.time + tail ? prev : next;
  return compose(seconds, angle, pair);
}

function compose(seconds: number, angle: number, pair?: Pair) {
  const dt = pair ? seconds - pair.time : 0;
  const focus = pair ? ease((dt + lead) / (lead - 0.69)) * ease((tail - dt) / (tail - 0.94)) : 0;
  const p = pair ? target(pair, dt) : { x: 0, z: centerZ };
  const aim = new Vector3(mix(0, p.x, focus), floorY + 1.045, mix(centerZ, p.z, focus));
  const yaw = angle + 0.1 * Math.sin(0.48 * seconds) * (1 - focus);
  const tight = pair ? ease((dt + 1.85) / 1.75) * ease((1.92 - dt) / 1.79) : 0;
  const arm = mix(4.02, radius + 0.32 * (1 - tight), focus);
  const eye = new Vector3(aim.x + Math.sin(yaw) * arm, mix(3.45, height, focus), aim.z + Math.cos(yaw) * arm);
  return { eye, aim, fov: mix(53, 43, tight) };
}
