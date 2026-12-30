import { ease, mix } from '../model.ts';
import { sample, type Response } from './drive.ts';
import { centerZ, type Listener } from './people.ts';
export type Move = 'Windmill' | 'Rebound' | 'Slam' | 'NY_Mosh' | 'FL_Mosh' | 'NY_TwoStep' | 'FL_Stomp';
export type Solo = {
  section: number;
  start: number;
  end: number;
  x: number;
  z: number;
  yaw: number;
  move: Move;
  beats: number;
  mirror: boolean;
  bend: number;
  arrive: number;
  depart: number;
};
const lead: Move[] = [
  'Windmill',
  'Slam',
  'Rebound',
  'NY_Mosh',
  'FL_Mosh',
  'Windmill',
  'Rebound',
  'FL_Stomp',
  'Slam',
  'NY_TwoStep',
];
const lanes = [
  [-1.43, -0.84],
  [0.97, -1.21],
  [1.56, 0.85],
  [-0.96, 1.25],
];
// Approach the next spot on foot. A solo only begins once its support
// foot can settle. Turning kicks keep the full unwrapped rotation.
export function rounds(cues: Response, person: Listener) {
  const out: Solo[] = [];
  if (!person.core) return out;
  const j = person.id;
  let lane = j;
  for (const [i, b] of cues.bursts.entries()) {
    let t = b.start + 1.29,
      turn = 0;
    const dir = i % 3 === 1 ? -1 : 1;
    const quarter = (sample(cues.beat, b.end) - sample(cues.beat, b.start)) / (b.end - b.start);
    const speed = Math.max(1.72, Math.min(2.28, quarter));
    while (t + 1.94 < b.end + 0.35) {
      if (out.length) lane = (lane + dir + 4) % 4;
      const [x, z] = lanes[lane];
      const move = lead[(turn * 3 + i * 3 + j) % lead.length];
      const slot = Math.min(8 / speed, b.end + 0.35 - t);
      // Some dancers peel out after four counts. The next one can be
      // winding up while the other three are still in different phrases.
      const delay = [-0.23, 0.11, 0.54, 0.21][(j + i) % 4] + 0.15 * Math.sin(turn * 1.62 + person.phase);
      const offset = i * 1.8 + turn * 0.94 + person.phase;
      const half = (turn + i * 2 + j) % 4 === 0 && slot > 6.7 / speed;
      const short = half || slot < 6.7 / speed;
      const late = half && (i + turn) % 2 === 0;
      const start = t + delay + (late ? slot * 0.45 : 0);
      const end = t + (half && !late ? slot * 0.56 : slot) + delay * 0.84 + 0.082 * Math.sin(offset);
      const arrive = Math.min(start, t + delay * 0.58);
      const depart = Math.max(end, t + slot + delay * 0.65);
      const scale = 0.958 + 0.08 * ease((b.peak - 0.62) / 0.22);
      const chosen = short
        ? (['FL_Stomp', 'Slam', 'NY_TwoStep', 'Windmill'] as const)[(i + turn + 2 * j + 3) % 4]
        : move;
      const bend = dir * (0.192 + 0.163 * Math.sin(offset + 1.5));
      // An inside runner cuts across the open floor. The following
      // phrase hands that space to a different dancer. Leave one pass
      // clear before sending someone in from another part of the ring.
      const cutIn = (i + 5 - dir * (turn % 4) + Math.floor(turn / 3)) % 4;
      const dive = j === cutIn && turn % 3 !== 2;
      const drift = 0.153 * Math.sin(turn * 1.582 + i * 2.392);
      out.push({
        section: i,
        start,
        end,
        arrive,
        depart,
        bend,
        x: scale * x * (dive ? 0.43 : 1.132) + 0.16 * Math.sin(offset) + drift,
        z: centerZ + scale * z * (dive ? 0.46 : 1.06) + 0.154 * Math.cos(offset),
        yaw: Math.PI + 0.23 * x + 1.29 * Math.sin(offset + turn),
        move: chosen,
        beats: short ? 4 : 8,
        mirror: (j + turn + i) % 2 === 1,
      });
      t += slot + 2.28;
      turn++;
    }
  }
  if (cues.returnHome && out.length) {
    // A looping export leaves every dancer in the same quadrant where
    // they started. The surrounding listeners can retrace their steps.
    const last = out.at(-1)!;
    last.x = person.x;
    last.z = person.z;
  }
  return out;
}
function nextIndex(list: Solo[], t: number) {
  let l = 0,
    h = list.length;
  while (l < h) {
    const m = (l + h) >>> 1;
    if (list[m].end < t) l = m + 1;
    else h = m;
  }
  return l;
}
export function soloAt(list: Solo[], t: number) {
  const next = list[nextIndex(list, t)];
  return next && next.start <= t ? next : undefined;
}
export function soloTarget(person: Listener, list: Solo[], t: number) {
  const i = nextIndex(list, t);
  const next = list[i],
    prev = list[i - 1];
  if (next && next.start <= t) return next;
  const rest = prev
    ? { x: prev.x, z: prev.z, yaw: Math.PI + person.yaw }
    : { x: person.x, z: person.z, yaw: Math.PI + person.yaw };
  if (!next || (prev && prev.section !== next.section && t < next.arrive - 2.51)) {
    if (prev) rest.yaw = mix(prev.yaw, rest.yaw, ease((t - prev.end) / 0.93));
    return rest;
  }
  const transfer = prev && prev.section === next.section;
  const a = transfer ? prev : rest;
  const duration = transfer ? next.arrive - prev.depart : 2.5;
  const k = ease(1 + (t - next.arrive) / duration);
  const bend = (i ? next.bend : 0.075) * Math.sin(Math.PI * k);
  return {
    x: mix(a.x, next.x, k) + bend * (next.z - a.z),
    z: mix(a.z, next.z, k) - bend * (next.x - a.x),
    yaw: mix(a.yaw, next.yaw, k),
  };
}
