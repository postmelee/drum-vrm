import { ease, mix } from '../model.ts';
import type { Response } from './drive.ts';
import { planPaths } from './flow.ts';
import { listeners, type Listener } from './people.ts';
// Times are in recording seconds. Both directions of an impact carry
// the same normal impulse (N s) and positive relative approach speed
// (m/s). The world-space normal points from the other person to this one.
export interface Contact {
  time: number;
  other: number;
  nx: number;
  nz: number;
  speed: number;
  impulse: number;
  mass: number;
  vx: number;
  vz: number;
  ox: number;
  oz: number;
}

export interface Visit {
  start: number;
  end: number;
  section: number;
}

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

// Bake once on first use when inspecting an unplanned response. Admission
// depends on which people are actually at the front when the gap opens.
export function rounds(cues: Response, person: Listener) {
  if (!cues.solos && cues.bursts.length > 0) planPaths(cues, listeners(person.rosterSize));
  return cues.solos?.[person.id] ?? [];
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

// Facing while entering or leaving a planted phrase follows the same
// easing as the animation driver.
export function soloTarget(person: Listener, list: Solo[], t: number) {
  const rest = { x: person.x, z: person.z, yaw: Math.PI + person.yaw };
  for (const s of list) {
    if (s.start > t + 1.14) break;
    if (s.end < t - 1.03) continue;
    const k = ease((t - s.start + 1.14) / 0.98) * ease((s.end + 1.03 - t) / 0.92);
    return { x: mix(rest.x, s.x, k), z: mix(rest.z, s.z, k), yaw: mix(rest.yaw, s.yaw, k) };
  }
  return rest;
}

// Both headings use the same unwrapped branch around pi.
export function approachYaw(restYaw: number, person: Listener, q: Response, t: number) {
  const list = q.solos?.[person.id];
  if (!list?.length) return restYaw;
  for (const s of list) {
    if (s.start > t + 1.14) break;
    if (s.end < t - 1.03) continue;
    const k = ease((t - s.start + 1.14) / 0.98) * ease((s.end + 1.03 - t) / 0.92);
    return mix(restYaw, s.yaw, k);
  }
  return restYaw;
}
