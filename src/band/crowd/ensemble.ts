import { ease } from '../model.ts';
import { grain } from '../venue/shapes.ts';
import { hz, sample, type Response } from './drive.ts';
import { pathReader, pitShape } from './flow.ts';
import type { Listener } from './people.ts';
import { visits, type Accent } from './reference.ts';

type Path = ReturnType<typeof pathReader>;
type Interval = { start: number; end: number };
type Point = { x: number; z: number };
type Heading = (t: number) => Point & { yaw: number };

const { abs, min, max, hypot } = Math;
const near = (a: Point, b: Point, d: number) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2 < d * d;
const clashes = (a: Interval, b: Interval) => a.start < b.end + 0.41 && b.start < a.end + 0.41;

// Reserve a moving patch around a catch, including every branch of a
// pressure wave. Test neighbours along the approach and recovery too.
function reserve(people: Listener[], q: Response, path: Path) {
  const busy = people.map(() => [] as Interval[]);
  for (const e of [...(q.catches ?? []), ...(q.yields ?? [])]) {
    const ids = [e.visitor, e.guard, ...e.relays.map(h => h.to)];
    const start = e.start - 0.68;
    const end = max(e.end, ...e.relays.map(h => h.time + 0.23)) + 0.87;
    const set = new Set(ids);
    for (let t = start; t <= end; t += 0.18) {
      const cluster = ids.map(id => path(id, t));
      for (const p of people) {
        if (set.has(p.id)) continue;
        const mark = path(p.id, t);
        if (cluster.some(c => near(c, mark, 1.49))) set.add(p.id);
      }
    }
    for (const id of set) busy[id].push({ start, end });
  }
  return busy;
}

// Offer a phrase at measured two-beat crossings. Each invitation competes
// with the listener's last effort, their role, the strength of the passage
// and room on the moving floor. Keep a gap between neighbouring dancers.
function schedule(people: Listener[], q: Response, path: Path, busy: Interval[][]) {
  function staysOpen(start: number, end: number) {
    if (sample(q.open, start) < 0.38 || sample(q.open, end) < 0.38) return false;
    for (let k = Math.ceil(start * hz); k < end * hz; k++) if (q.open[k] < 0.38) return false;
    return true;
  }
  const rows = people.map(p => visits(p, q, q.solos?.[p.id] ?? [], busy[p.id]));
  const clips = q.reference?.clips.filter(c => !c.hand);
  if (!clips?.length || !q.bursts.length) return rows;
  const random = grain(3011);
  const last: (Accent | undefined)[] = people.map(() => undefined);
  const ready = people.map(() => 0);
  const blocked = people.map(({ id }) => [
    ...busy[id],
    ...(q.solos?.[id] ?? []),
    ...(q.visits?.[id] ?? []),
    ...(q.impacts?.[id] ?? []).filter(h => h.impulse >= 39).map(h => ({ start: h.time, end: h.time + 0.43 })),
  ]);
  for (let i = 1; i < q.beat.length; i++) {
    const a = q.beat[i - 1],
      b = q.beat[i];
    if (Math.floor(a / 2) >= Math.floor(b / 2)) continue;
    const t = (i - 1 + (2 * Math.floor(b / 2) - a) / (b - a)) / hz;
    const drive = sample(q.drive, t);
    const open = sample(q.open, t);
    if (open < 0.57 || drive < 0.43) continue;
    const hit = max(sample(q.impact, t - 0.052), sample(q.impact, t), sample(q.impact, t + 0.052));
    const energy = open * (0.72 + 0.28 * hit) * ease((drive - 0.41) / 0.53);
    const quota = Math.round(people.length * (0.015 + 0.075 * energy));
    if (quota === 0) continue;
    const shape = pitShape(t);
    const order = [];
    for (const p of people) {
      if (p.role === 'watch' || ready[p.id] > t) continue;
      const mark = path(p.id, t);
      const radius = hypot((mark.x - shape.cx) / shape.rx, (mark.z - shape.cz) / shape.rz);
      const rim = ease((1.7 - radius) / 0.61);
      const score = random() + 0.32 * p.mood + 0.29 * rim + 0.09 * (p.role === 'bang' ? 1 : 0);
      order.push({ p, score });
    }
    order.sort((a, b) => b.score - a.score);
    let used = 0;
    for (const { p } of order) {
      if (used >= quota) break;
      const id = p.id;
      const start = t + p.delay + 0.62 * (random() - 0.5);
      if (start < 0) continue;
      const mark = path(id, start);
      const nearby = last.flatMap((e, j) =>
        e && e.end > start - 0.2 && near(mark, path(j, start), 1.72) ? [{ e, j }] : [],
      );
      if (nearby.some(({ j }) => near(mark, path(j, start), 0.94))) continue;
      const options = clips.filter(
        c => c.move !== last[id]?.clip.move && !nearby.some(({ e }) => e.clip.move === c.move),
      );
      const bank = options.length ? options : clips;
      const clip = bank[Math.floor(random() * bank.length)];
      const tempo = (sample(q.beat, t + 0.55) - sample(q.beat, t - 0.55)) / 1.1;
      const rate = min(1.13, max(0.86, clip.beats / max(0.1, tempo * clip.seconds)));
      const end = start + clip.seconds * (rate + 0.13 * (random() - 0.5));
      if (end >= q.beat.length / hz || !staysOpen(start, end) || blocked[id].some(b => clashes({ start, end }, b)))
        continue;
      const entry = {
        start,
        end,
        clip,
        power: 0.46 + 0.24 * p.mood + 0.21 * energy,
        side: random() < 0.25 ? -p.handed : p.handed,
        passing: false,
      };
      last[id] = entry;
      ready[id] = end + 1.81 + 5.7 * random() + 1.2 * (1 - p.mood);
      rows[id].push(entry);
      used++;
    }
  }
  for (const row of rows) row.sort((a, b) => a.start - b.start);
  return rows;
}

// Look ahead and behind each sample. A free flank can still swing
// while a listener closing from the other side draws that elbow in.
function measure(p: Listener, e: Accent, locate: Heading, people: Listener[], path: Path) {
  const n = Math.max(2, Math.ceil((e.end - e.start) * 8));
  const raw: NonNullable<Accent['room']> = [];
  for (let i = 0; i <= n; i++) {
    const t = e.start + ((e.end - e.start) * i) / n;
    const m = locate(t),
      c = Math.cos(m.yaw),
      s = Math.sin(m.yaw);
    let left = 1.3,
      right = 1.3,
      front = 1.3;
    for (const other of people) {
      if (other.id === p.id) continue;
      const b = path(other.id, t);
      const x = b.x - m.x,
        z = b.z - m.z;
      if (x * x + z * z > 1.34 ** 2) continue;
      const dist = hypot(x, z) / (0.5 * (p.scale + other.scale));
      const side = x * c - z * s;
      if (side > -0.19) left = min(left, dist);
      if (side < 0.19) right = min(right, dist);
      if (x * s + z * c > 0.13) front = min(front, dist + max(0, abs(side) - 0.19));
    }
    const a = path(p.id, t - 0.24),
      b = path(p.id, t + 0.24);
    const speed = hypot(a.x - b.x, a.z - b.z) / 0.48;
    const arms = (d: number) => ease((min(d, front) - 0.522) / 0.562);
    const bend = ease((front - 0.48) / 0.49);
    const step = (1 - ease((speed - 0.12) / 0.61)) * (0.68 + 0.32 * bend);
    raw.push([arms(left), arms(right), bend, step]);
  }
  // Soften changes of nearest neighbour and prepare a fold before a
  // close pass without snapping at the closest point.
  return raw.map(
    (v, i) =>
      v.map((k, j) => {
        const a = raw[max(0, i - 1)][j],
          b = raw[min(n, i + 1)][j];
        return 0.45 * min(a, k, b) + 0.55 * (a + 2 * k + b) * 0.25;
      }) as typeof v,
  );
}

type Plan = { keys: unknown[]; rows: Accent[][] };
const cache = new WeakMap<Int16Array, Plan>();

// The clearance passes rebuild choreography many times from the same
// packed floor. Cache only assignments and room profiles, never poses
// or a playhead. A new score, motion bank or floor gets its own plan.
export function ensemble(people: Listener[], q: Response, paths: Int16Array) {
  if (!q.reference?.clips.length) return;
  const path = pathReader(paths, people.length);
  const keys = [
    people,
    q.reference,
    q.bursts,
    q.open,
    q.beat,
    q.drive,
    q.impact,
    q.impacts,
    q.visits,
    q.solos,
    q.catches,
    q.yields,
  ];
  let plan = cache.get(paths);
  if (!plan || !plan.keys.every((value, i) => value === keys[i])) {
    const busy = reserve(people, q, path);
    const rows = schedule(people, q, path, busy);
    plan = { rows, keys };
    cache.set(paths, plan);
  }
  const { rows } = plan;
  return (p: Listener, locate: Heading) => {
    const row = rows[p.id];
    for (const e of row) e.room ??= measure(p, e, locate, people, path);
    return row;
  };
}
