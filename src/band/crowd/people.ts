import { grain } from '../venue/shapes.ts';

export const tau = 2 * Math.PI;
export const appearanceCount = 12;
export const centerZ = 7.95;
export const bounds = { x: 5.72, front: 4.61, back: 13.55 };
export const roles = ['watch', 'shout', 'chop', 'bounce', 'bang', 'spring', 'guard'] as const;
export interface Listener {
  id: number;
  x: number;
  z: number;
  // The original quartet retains its wardrobe and gait while rotating through the floor.
  core: boolean;
  rosterSize: number;
  style: number;
  scale: number;
  mood: number;
  delay: number;
  phase: number;
  period: number;
  handed: number;
  roll: number;
  yaw: number;
  width: number;
  shift: number;
  role: (typeof roles)[number];
  shirt: number;
  pants: number;
  cap: number;
}
export const bodyMass = (p: Listener) => 73 * p.scale ** 2.6 + 4.2 * p.roll;

const tees = [
  0x201f25, 0x292930, 0x20282a, 0x292729, 0x232329, 0x303842, 0x41434d, 0x252732, 0x393544, 0x262124, 0x574d44,
  0x71383f, 0xb64438, 0xd0cbbd, 0x374841, 0x263846, 0x384f5c, 0x704632, 0xb8b4a5, 0x523746, 0x283035,
];
const denim = [0x34323d, 0x363844, 0x353331, 0x3e4243, 0x38617a, 0x617482, 0x927963, 0x39433c, 0x312f35, 0x575449];
const hats = [0xbfad92, 0x471f2b, 0x262737, 0x2f423c, 0x824534, 0x332e34];
const initial = [
  [-1.17, -0.82],
  [1.07, -0.93],
  [1.19, 0.85],
  [-1.1, 0.95],
];

// Pick the least crowded of several random positions. People retain
// their spot, appearance and reaction habits through every camera cut.
export function listeners(count = 228) {
  const random = grain(371);
  const pick = <T>(values: readonly T[]) => values[Math.floor(random() * values.length)];
  const people: Listener[] = [];
  for (let id = 0; id < count; id++) {
    const core = id < initial.length;
    let x = 0,
      z = 0,
      best = -1;
    for (let k = 0; k < 18; k++) {
      const px = core ? initial[id][0] : (2 * random() - 1) * bounds.x;
      const pz = core ? centerZ + initial[id][1] : bounds.front + random() * (bounds.back - bounds.front);
      let nearest = 25;
      for (const other of people) nearest = Math.min(nearest, (px - other.x) ** 2 + (pz - other.z) ** 2);
      if (nearest > best) {
        x = px;
        z = pz;
        best = nearest;
      }
      if (core) break;
    }
    // Keep identical silhouettes apart in the starting crowd.
    const nearby = people.filter(p => (x - p.x) ** 2 + (z - p.z) ** 2 < 1.35);
    let style = core ? [0, 2, 8, 5][id] : Math.floor(random() * appearanceCount);
    for (let n = 0; n < appearanceCount && nearby.some(p => p.style === style); n++)
      style = (style + 5) % appearanceCount;
    const rail = z < 5.65;
    const role = pick(rail ? (['shout', 'bounce', 'bang', 'spring', 'chop', 'shout', 'bang'] as const) : roles);
    const scale = (core ? 0.936 : 0.875) + random() * (core ? 0.091 : 0.198);
    const shirt = core ? [0x504c50, 0xb0a69a, 0x213143, 0x8e3d39][id] : pick(tees);
    people.push({
      id,
      rosterSize: count,
      x,
      z,
      core,
      role,
      style,
      scale,
      shirt,
      pants: pick(denim),
      cap: pick(hats),
      mood: (core ? 0.86 : rail ? 0.63 : 0.38) + random() * (core ? 0.14 : rail ? 0.37 : 0.62),
      delay: 0.022 + random() ** 1.45 * 0.255 + (z - bounds.front) * 0.009,
      phase: random() * tau,
      period: 0.427 + random() * 0.096,
      handed: random() < 0.44 ? -1 : 1,
      roll: random() * 2 - 1,
      yaw: (random() - 0.5) * 0.54,
      width: 0.112 + random() * 0.043,
      shift: random(),
    });
  }
  return people;
}
