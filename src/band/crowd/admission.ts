import { sat } from '../model.ts';
import { grain } from '../venue/shapes.ts';
import type { Body } from './contact.ts';
import { sample, type Response } from './drive.ts';
import { centerZ, tau, type Listener } from './people.ts';
import type { Move, Visit, Solo } from './turns.ts';

// Internal steering instructions. Only visits, solos, paths and measured
// contacts need to travel to the renderer.
export interface Trip extends Visit {
  solo?: Solo;
  angle: number;
  x: number;
  z: number;
  bend: number;
  speed: number;
  pass: number;
  reach: number;
  exit: number;
}
const full: Move[] = ['NY_Mosh', 'Slam', 'Rebound', 'FL_Mosh', 'Windmill', 'FL_Stomp', 'NY_TwoStep'];
const short: Move[] = ['NY_TwoStep', 'Windmill', 'FL_Stomp', 'Slam'];

export function gate(p: Listener) {
  return Math.atan2((p.z - centerZ) * 1.36, p.x);
}

// Book short holds for kicks, and irregular rushes across the remaining
// floor. These are opportunities to enter, open to whoever has a route in.
function opportunities(cues: Response) {
  const slots: Trip[] = [];
  const random = grain(7921);
  let count = 0,
    countShort = 0;
  for (const [section, b] of cues.bursts.entries()) {
    if (b.end <= b.start) continue;
    const effort = sat((b.peak - 0.52) / 0.42);
    const rate = Math.max(
      1.72,
      Math.min(2.28, (sample(cues.beat, b.end) - sample(cues.beat, b.start)) / (b.end - b.start)),
    );
    const pause = cues.returnHome ? 0.62 : 0;
    const finish = b.end - pause;
    const turns: Solo[] = [];
    // The two flanks can overlap or both go quiet. The space between
    // them remains a crossing lane with occasional inward cuts.
    for (const side of [-1, 1]) {
      let t = b.start + 1.31 + 0.46 * random() + (side === 1 ? 0.6 + random() : 0);
      while (t + 1.72 < finish + 0.2) {
        const small = t + 8 / rate > finish + 0.25 || random() < 0.17 + 0.19 * (1 - effort);
        const beats = small ? 4 : 8;
        const length = Math.min(finish + 0.2 - t, (beats / rate) * (0.951 + 0.082 * random()));
        const end = t + length;
        const inTime = Math.max(0, t - 2.12 - random() * 0.56);
        const outTime = end + 1.49 + random() * 0.59;
        const near = turns.filter(s => s.start < end + 1.15 && s.end > t - 1.15);
        for (let trial = 0; trial < 5; trial++) {
          const x = side * (near.length ? 1.49 + 0.33 * random() : 0.58 + random() * 1.13);
          const z = centerZ + (2 * random() - 1) * (1.26 - Math.abs(x) * 0.22);
          if (near.some(s => Math.hypot(x - s.x, z - s.z) < 2.58)) continue;
          const angle = Math.atan2((z - centerZ) * 1.65, x);
          const move = small ? short[countShort++ % short.length] : full[count++ % full.length];
          const yaw = Math.PI + side * 0.81 + 1.42 * (random() - 0.5);
          const bend = 0.65 * (random() - 0.5);
          const solo = {
            start: t,
            end,
            section,
            x,
            z,
            yaw,
            move,
            beats,
            bend,
            mirror: random() < 0.5,
            arrive: t - 0.32,
            depart: end + 0.31,
          };
          turns.push(solo);
          slots.push({
            angle,
            start: inTime,
            end: outTime,
            section,
            solo,
            x,
            z,
            bend,
            pass: t,
            reach: 0,
            speed: 2.28 + random() * 0.42,
            exit: (random() - 0.5) * 1.08,
          });
          break;
        }
        t = end + 1.06 + random() * (2.69 - 1.19 * effort);
      }
    }

    // Several people may see the same gap. Aim across it from different
    // angles. Arrival and contact depend on the intervening bodies.
    let at = b.start + 0.86 + random() * 0.73;
    while (at < finish + 0.03) {
      const power = sample(cues.drive, at);
      const paired = random() < 0.18 + power * 0.6;
      const angle = tau * random();
      let x = 0,
        z = centerZ,
        high = -Infinity;
      const active = turns.filter(s => s.start < at + 0.99 && s.end > at - 0.59);
      for (let j = 0; j < 7; j++) {
        const a = (random() - 0.5) * 3.65,
          h = centerZ + (random() - 0.5) * 2.46;
        const gap = Math.min(1.65, ...active.map(s => Math.hypot(a - s.x, h - s.z)));
        const interest = gap + random() * 0.39 - 0.15 * Math.abs(a);
        if (interest > high) {
          x = a;
          z = h;
          high = interest;
        }
      }
      for (let k = 0; k < (paired ? 2 : 1); k++) {
        const speed = 2.09 + 0.45 * power + 0.44 * random();
        const pass = at + 0.35 * (random() - 0.5);
        const start = Math.max(0, pass - 1.28 - 0.55 * random());
        const end = pass + 1.87 + 1.14 * random();
        const from = angle + k * (Math.PI - 0.87 + random() * 1.74);
        const direction = random() < 0.5 ? -1 : 1;
        const through = random() < 0.33 && end + 3.7 < finish;
        const exit = direction * (through ? 1.89 + random() * 1.13 : 0.12 + random() * 1.13);
        slots.push({
          angle: from,
          start,
          end,
          section,
          x,
          z,
          speed,
          pass,
          exit,
          reach: through ? 1.44 : 0.48 + random() * 0.76,
          bend: direction * (0.12 + random() * (paired ? 0.31 : 0.86)),
        });
      }
      at += (0.61 + random() * 0.87) * (1.64 - 0.94 * power) + (random() < 0.13 ? random() * 1.12 : 0);
    }
  }
  return slots.sort((a, b) => a.start - b.start);
}

type Volunteer = Listener & Pick<Body, 'px' | 'pz' | 'stagger'> & { trip?: Trip };
type Floor = { cx: number; cz: number; rx: number; rz: number };

// Penalise a blocked run-up. People already rushing in are fair game.
// A second-row observer can take the next opportunity when a gap forms.
function obstruction(p: Volunteer, crowd: Volunteer[], t: number, dx: number, dz: number) {
  let blocked = 0;
  for (const b of crowd) {
    if (b === p || (b.trip && b.trip.end > t && !b.trip.solo)) continue;
    const x = b.px - p.px,
      z = b.pz - p.pz;
    const depth = dx * x + dz * z;
    if (depth < 0.03 || depth > 1.17) continue;
    const across = Math.abs(dx * z - dz * x);
    blocked = Math.max(blocked, (1 - across / 0.57) * (1 - depth * 0.22));
  }
  return blocked;
}

export function invitations(cues: Response, people: Listener[]) {
  const slots = opportunities(cues);
  const visits = (cues.visits = people.map((): Visit[] => []));
  const solos = (cues.solos = people.map((): Solo[] => []));
  const random = grain(5427);
  let index = 0;
  return (crowd: Volunteer[], t: number, { cx, cz, rx, rz }: Floor) => {
    const open = sample(cues.open, t);
    while (index < slots.length && slots[index].start <= t) {
      const trip = slots[index++];
      let best: Volunteer | undefined;
      let high = -Infinity,
        entry = 0;
      for (const p of crowd) {
        if (p.z < 5.63 || (p.trip && p.trip.end + 2 > t)) continue;
        const x = (p.px - cx) / rx,
          z = (p.pz - cz) / rz;
        const r = Math.hypot(x, z);
        if (r > 1.35) continue;
        const angle = Math.atan2(z, x);
        const dx = trip.x - p.px,
          dz = trip.z - p.pz;
        const length = Math.max(0.05, Math.hypot(dx, dz));
        const blocked = obstruction(p, crowd, t, dx / length, dz / length);
        const near = Math.cos(angle - trip.angle);
        // When the floor is wide open, pull the next volunteers from
        // the rim. During the initial break, take the people already in it.
        const edge = Math.abs(r - (0.19 + 0.77 * open));
        const distance = trip.solo ? Math.max(0, length - 2.19) : Math.max(0, length - 3.56);
        const score =
          1.71 * near +
          0.62 * p.mood +
          random() * 0.89 -
          edge * (trip.solo ? 3.15 : 1.55) -
          blocked * (trip.solo ? 4.5 : 2.74) -
          distance * 0.84 -
          p.stagger -
          visits[p.id].length * 0.186 -
          (trip.solo ? solos[p.id].length * 0.52 : 0);
        if (score > high) {
          best = p;
          entry = angle;
          high = score;
        }
      }
      if (!best) continue;
      const { start, end, section } = trip;
      visits[best.id].push({ start, end, section });
      trip.angle = entry;
      best.trip = trip;
    }
  };
}
