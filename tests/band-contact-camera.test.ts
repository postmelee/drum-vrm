import { PerspectiveCamera, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { floorCuts } from '../src/band/audience';
import { contactCamera, contactFrame } from '../src/band/crowd/contact-camera';
import { hz, type Response } from '../src/band/crowd/drive';
import { pathRate, pathReader } from '../src/band/crowd/flow';
import { centerZ } from '../src/band/crowd/people';
import { floorY } from '../src/band/crowd/room';
import { direct, restoreCuts, saveCuts, type Shot } from '../src/band/director';
import type { Show } from '../src/band/model';

const view = { lens: 'contact', player: 0 } as const;
const show: Pick<Show, 'sync' | 'voice' | 'parts' | 'midiHash'> = {
  parts: [],
  voice: [],
  midiHash: 'test',
  sync: [
    { midi: 0, video: 1 },
    { midi: 24, video: 31 },
  ],
};

function edit() {
  return Array.from(
    { length: 8 },
    (_, i): Shot => ({ time: i * 3, end: i * 3 + 3, lens: 'drums', player: 0, side: 1 }),
  );
}

// Two crossing runs and a bystander. All contacts are in recording seconds,
// on purpose offset and at a different rate from the director's score clock.
function fixture(blocker = { x: -4.1, z: 9 }) {
  const steps = 31 * pathRate + 1;
  const paths = new Int16Array(3 * steps * 2);
  const drive = Array(31 * hz).fill(0.83);
  const cues: Response = {
    drive,
    beat: drive.map((_, i) => (2 * i) / hz),
    open: drive,
    impact: drive,
    bursts: [{ start: 4, end: 21, peak: 0.83 }],
    visits: [[{ start: 6, end: 20, section: 0 }], [], []],
    impacts: [[], [], []],
  };
  for (let i = 0; i < steps; i++) {
    const t = i / pathRate;
    const dt = t - (t < 14 ? 10 : 18);
    const offset = Math.min(1.4, 0.28 + Math.abs(dt) * (dt < 0 ? 1.14 : 0.69));
    const center = 0.5 * Math.sin(t * 0.56);
    for (const id of [0, 1, 2]) {
      const index = 2 * (steps * id + i);
      paths[index] = Math.round(2000 * (id === 2 ? blocker.x : center + (id ? offset : -offset)));
      paths[index + 1] = Math.round(2000 * (id === 2 ? blocker.z : centerZ));
    }
  }
  for (const time of [10, 10.55, 18]) {
    for (const id of [0, 1]) {
      const nx = id === 0 ? -1 : 1;
      const speed = time === 10 ? 3.5 : 1.65;
      cues.impacts![id].push({
        time,
        other: 1 - id,
        nx,
        nz: 0,
        speed,
        impulse: speed * 38,
        mass: 70,
        vx: (-nx * speed) / 2,
        vz: 0,
        ox: (nx * speed) / 2,
        oz: 0,
      });
    }
  }
  return { cues, paths, plan: contactCamera(cues, paths, 3) };
}

it('selects one view per exchange, checks both full bodies and avoids a foreground blocker', () => {
  const { paths, plan } = fixture();
  const pos = pathReader(paths, 3);
  expect(plan.events.map(e => e.time)).toEqual([10, 18]);
  const camera = new PerspectiveCamera(32, 16 / 9, 0.025, 40);
  let worst = 0;
  for (const { a, b, time } of plan.events) {
    for (let step = -72; step <= 72; step++) {
      const t = time + step / 60;
      const { eye, aim, fov } = contactFrame(plan, t);
      camera.position.copy(eye);
      camera.lookAt(aim);
      camera.fov = fov;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      for (const id of [a, b]) {
        const { x, z } = pos(id, t);
        for (const y of [floorY, floorY + 2.08]) {
          const p = new Vector3(x, y, z).project(camera);
          worst = Math.max(worst, Math.abs(p.x), Math.abs(p.y));
        }
      }
    }
  }
  expect(worst).toBeLessThan(0.93);
  const { eye } = contactFrame(plan, 10);
  const { x, z } = pos(0, 10);
  const blocked = fixture({ x: x + 0.27 * (eye.x - x), z: z + 0.27 * (eye.z - z) });
  expect(blocked.plan.events[0].time).toBe(10);
  expect(blocked.plan.events[0].angle).not.toBe(plan.events[0].angle);
});

it('matches the recording clock through reverse seeks, changes of subject and adjacent edits', () => {
  const { plan } = fixture();
  const shots = edit().map(s => ({ ...s, ...view }));
  const camera = new PerspectiveCamera(32, 16 / 9, 0.025, 40);
  const frame = (t: number, manual = true) => {
    const score = (t - 1) / 1.25;
    const { aim } = direct(camera, shots, [], undefined, score, manual ? view : undefined, undefined, true, 1, plan, t);
    return [...camera.position.toArray(), ...aim.toArray(), camera.fov];
  };
  const first = frame(10);
  expect(first.slice(0, 3)).toEqual(contactFrame(plan, 10).eye.toArray());
  expect(frame(18)).not.toEqual(first);
  expect(frame(10)).toEqual(first);
  for (const manual of [true, false]) {
    let jump = 0;
    const h = 0.0001;
    for (const t of [6.55, 8.5, 10, 12.25, 13.85, 14.55, 16, 18, 21.85]) {
      const a = frame(t - h, manual),
        b = frame(t, manual),
        c = frame(t + h, manual);
      for (let i = 0; i < b.length; i++) jump = Math.max(jump, Math.abs(a[i] + c[i] - 2 * b[i]) / h);
    }
    expect(jump).toBeLessThan(0.01);
  }
});

it('uses a single eligible cut, preserving the grid, vocal priority and quiet edits', () => {
  const { plan, paths, cues } = fixture();
  const shots = edit();
  floorCuts(shots, cues, show, plan);
  expect(shots.map(s => [s.time, s.end])).toEqual(edit().map(s => [s.time, s.end]));
  expect(shots.filter(s => s.lens === 'contact')).toEqual([{ ...shots[2], ...view, side: plan.events[0].side }]);
  const saved = saveCuts(show, shots);
  expect(restoreCuts(saved, show, edit(), true)).toEqual(shots);
  expect(() => restoreCuts(saved, show, edit())).toThrow(/Invalid camera cut/);
  const vocal = edit();
  vocal[2].lens = 'vocal';
  floorCuts(vocal, cues, show, plan);
  expect(vocal[2].lens).toBe('vocal');
  // A rail cut assigned earlier in floorCuts can also cover a vocal.
  const rail = edit();
  rail[2].lens = 'vocal';
  floorCuts(rail, { ...cues, bursts: [{ ...cues.bursts[0], start: 5 }] }, show, plan);
  expect(rail[2].lens).toBe('rail');
  const quiet = edit();
  floorCuts(quiet, { ...cues, drive: cues.drive.map(() => 0.21) }, show, plan);
  expect(quiet.some(s => s.lens === 'contact')).toBe(false);
  expect(contactCamera({ ...cues, impacts: undefined }, paths, 3).events).toEqual([]);
  expect(contactCamera({ ...cues, visits: undefined }, paths, 3).events).toEqual([]);
});
