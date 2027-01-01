import type { Response } from './drive.ts';
import type { Listener } from './people.ts';
import { ensemble } from './ensemble.ts';
import { selectClip } from './reference.ts';
import { groupWindow } from './withdrawal.ts';

// Compare the same visits and palm seats. Keep the bystanders' basic
// guards, but exclude curved or relative offsets fitted to a departing
// elbow. Otherwise the reference view can dodge an arm it doesn't show.
export function withoutArmFit(cues: Response): Response {
  return {
    ...cues,
    cover: cues.cover?.map(row =>
      row.flatMap(({ start, end, angles }) => (angles ? [{ start, end, angles }] : [])),
    ),
    withdrawals: undefined,
    gestureRoom: undefined,
    idleRoom: undefined,
    idleReach: undefined,
  };
}

export type Moment = {
  kind: 'catch' | 'arrival' | 'support' | 'step' | 'solo' | 'visit' | 'crowd';
  start: number;
  end: number;
  at: number;
  lo: number;
  hi: number;
  clip?: string;
  number?: number;
};

// List the motions already scheduled on the recording clock. This is a
// navigation index. It must neither admit new visitors nor refit a path.
export function moments(
  people: Listener[],
  q: Response,
  paths: Int16Array,
  duration: number,
  acts: Array<(t: number) => { mark: { x: number; z: number; yaw: number } }>,
) {
  const rows: Moment[][] = people.map(() => []);
  function add(id: number, m: Moment) {
    const lo = Math.max(0, m.lo),
      hi = Math.min(duration, m.hi);
    if (lo < hi) rows[id].push({ ...m, lo, hi, at: Math.max(lo, Math.min(hi, m.at)) });
  }
  const accents = ensemble(people, q, paths);
  for (const p of people) {
    function phrase(kind: Moment['kind'], start: number, end: number, clip: string) {
      add(p.id, { kind, start, end, clip, at: (start + end) / 2, lo: start - 0.36, hi: end + 0.48 });
    }
    for (const solo of q.solos?.[p.id] ?? []) {
      const clip = q.reference && selectClip(q.reference, solo);
      phrase('solo', solo.start, solo.end, clip?.name ?? solo.move);
    }
    for (const a of accents?.(p, t => acts[p.id](t).mark) ?? []) {
      phrase(a.passing ? 'visit' : 'crowd', a.start, a.end, a.clip.name);
    }
  }
  for (const [index, e] of (q.catches ?? []).entries()) {
    const group = { ...groupWindow(e), number: index + 1 };
    const touch = { start: e.start, end: e.end, at: e.end, ...group };
    add(e.guard, { kind: 'catch', ...touch });
    add(e.visitor, { kind: 'arrival', ...touch });
    for (const r of e.relays) {
      const h = r.support;
      if (h?.pads?.some(Boolean)) {
        add(r.to, { kind: 'support', start: h.start, end: h.end, at: h.end, ...group });
      } else {
        add(r.to, { kind: 'step', start: r.time, end: r.time, at: r.time, ...group });
      }
    }
  }
  return rows.map(row => row.sort((a, b) => a.start - b.start || a.end - b.end));
}

// A short catch can share its preparation with another person's
// recovery. Prefer the action actually taking place at the requested
// time. Outside all review intervals retain the full performance.
export function momentAt(row: Moment[], time: number) {
  let chosen = -1,
    distance = Infinity,
    fromAnchor = Infinity;
  for (const [i, m] of row.entries()) {
    if (time < m.lo || time > m.hi) continue;
    const d = Math.max(0, m.start - time, time - m.end),
      delta = Math.abs(time - m.at);
    if (d < distance || (d === distance && delta < fromAnchor)) {
      chosen = i;
      distance = d;
      fromAnchor = delta;
    }
  }
  return chosen;
}
