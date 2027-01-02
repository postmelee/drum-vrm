import { PerspectiveCamera, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { direct, restoreCuts, saveCuts, viewsFor, type Shot } from '../src/band/director';
import { lineup } from '../src/band/lineup';

const show = { midiHash: 'floor-test', parts: [], voice: [] };
const lenses = ['pit', 'rail', 'floor', 'contact', 'dancer', 'rim'] as const;
const cuts: Shot[] = [
  { time: 0, end: 4, lens: 'wide', player: 0, side: -1 },
  { time: 4, end: 8, lens: 'room', player: 0, side: 1 },
];
const camera = () => new PerspectiveCamera(32, 16 / 9, 0.025, 40);

it('offers the audience views to the editor and renderer only for a populated house', () => {
  const house = viewsFor(show, true);
  const empty = viewsFor(show);
  expect(house.slice(0, empty.length)).toEqual(empty);
  expect(house.slice(empty.length).map(v => v.lens)).toEqual(lenses);
  const edited = cuts.map((s, i) => ({ ...s, lens: lenses[i] }));
  const saved = saveCuts(show, edited);
  for (const lens of lenses) {
    expect(house).toContainEqual({ lens, player: 0 });
    expect(() => direct(camera(), cuts, [], undefined, 1, { lens, player: 0 })).toThrow(/audience/);
  }
  expect(restoreCuts(saved, show, cuts, true)).toEqual(edited);
  expect(() => restoreCuts(saved, show, cuts)).toThrow(/Invalid camera cut/);
  expect(restoreCuts(saveCuts(show, cuts), show, cuts, true)).toEqual(cuts);
  saved.cuts[1].player = 1;
  expect(() => restoreCuts(saved, show, cuts, true)).toThrow(/Invalid camera cut 2/);
});

for (const lens of lenses) {
  it('replays the ' + lens + ' sweep without a jump on manual playback through an edited cut', () => {
    const c = camera();
    const manual = (t: number) => {
      const frame = direct(c, cuts, [], undefined, t, { lens, player: 0 }, undefined, true);
      return [...c.position.toArray(), ...c.quaternion.toArray(), c.fov, frame.focus, ...frame.aim.toArray()];
    };
    const before = manual(4 - 1e-6);
    const after = manual(4 + 1e-6);
    expect(Math.max(...after.map((x, i) => Math.abs(x - before[i])))).toBeLessThan(1e-5);
    const start = manual(-0.3);
    expect(manual(2)).not.toEqual(start);
    expect(manual(-0.3)).toEqual(start);
  });

  if (lens === 'contact' || lens === 'dancer' || lens === 'rim') continue;
  if (lens === 'floor') {
    it('clears the crowd during the return and keeps the stage in frame', () => {
      const c = camera();
      const view = { lens, player: 0 } as const;
      for (let step = 0; step <= 16; step++) {
        const open = step / 16;
        for (let frame = 0; frame <= 24; frame++) {
          direct(c, cuts, [], undefined, frame * 0.35, view, undefined, true, open);
          c.updateMatrixWorld();
          if (open === 0) expect(c.position.y).toBeGreaterThan(2.86);
          if (open === 1) expect(c.position.y).toBeLessThan(1.3);
          for (const x of [-3, 0, 3]) {
            const head = new Vector3(x, 1.52, 2.1).project(c);
            expect(Math.max(Math.abs(head.x), Math.abs(head.y))).toBeLessThan(0.935);
          }
        }
      }
    });
    continue;
  }

  it('keeps the ' + lens + ' sightlines clear throughout both travel directions', () => {
    const c = camera();
    const { placements, front } = lineup(3, true);
    const pit = lens === 'pit';
    let worst = 0,
      roof = Infinity,
      forward = Infinity;
    for (const side of [-1, 1]) {
      const shot = { ...cuts[0], lens, side };
      for (let i = 0; i <= 32; i++) {
        direct(c, [shot], [], undefined, (i / 32) * shot.end, undefined, undefined, true);
        c.updateMatrixWorld();
        function include(x: number, y: number, z: number) {
          const p = new Vector3(x, y, z).project(c);
          worst = Math.max(worst, Math.abs(p.x), Math.abs(p.y));
        }
        // Check the entire dance oval from the back, the central action
        // from the apron. The latter intentionally crops the outer ring.
        for (let k = 0; k < 64; k++) {
          const angle = (k * Math.PI) / 32;
          const x = (pit ? 3.4 : 2.1) * Math.cos(angle);
          const z = 7.85 + (pit ? 2.52 : 1.48) * Math.sin(angle);
          include(x, -0.965, z);
          include(x, 1.05, z);
        }
        if (pit) {
          for (const p of [...placements, front, { x: 0, z: 0.3 }]) include(p.x, 1.55, p.z);
          for (let x = -5.85; x <= 5.85; x += 0.1) {
            const edge = new Vector3(x, 3.9, 4.775).project(c);
            if (Math.abs(edge.x) <= 1) roof = Math.min(roof, edge.y);
          }
        } else {
          // Even the downward corner rays point beyond the stage edge.
          expect(c.position.z).toBeGreaterThan(4.21);
          for (const x of [-1, 1])
            for (const y of [-1, 1]) {
              const ray = new Vector3(x, y, 0).unproject(c).sub(c.position).normalize();
              forward = Math.min(forward, ray.z);
            }
        }
      }
    }
    expect(worst).toBeLessThan(0.94);
    if (pit) expect(roof).toBeGreaterThan(1.04);
    else expect(forward).toBeGreaterThan(0.08);
  });
}
