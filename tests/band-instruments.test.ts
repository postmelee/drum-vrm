import { describe, expect, it } from 'vitest';
import { type BufferGeometry, Box3, Group, Mesh, PerspectiveCamera, Raycaster, Vector3 } from 'three';
import {
  applyGearDefaults,
  chooseStrings,
  compatible,
  highestFret,
  stringModels,
  type ModelId,
} from '../src/band/gear/catalog';
import { clearPickup, createModel } from '../src/band/gear/model-instrument';
import { boardFinish } from '../src/band/gear/timber';
import { pegStep } from '../src/band/gear/tuning-machines';
import { createInstrument } from '../src/band/gear';
import { gaugeRadius, stringY } from '../src/band/gear/neck';
import { direct, restoreCuts, viewsFor, type Shot } from '../src/band/director';
import { pickLane } from '../src/band/motion';
import { reapplyShots, selectGear, shotCode } from '../src/band/selection';
import type { Show, StringNote, TabPart } from '../src/band/model';
import { disposeModel } from '../src/model-procedural';

function note(fret: number, string = 1): StringNote {
  return {
    fret,
    string,
    finger: fret ? 1 : -1,
    dead: false,
    tie: false,
    legato: false,
    slide: 0,
    hammer: false,
    palm: false,
    bend: [],
    vibrato: false,
    into: 0,
  };
}

function part(kind: TabPart['kind'] = 'guitar', fret = 7, capo = 0): TabPart {
  const tuning = kind === 'guitar' ? [40, 45, 50, 55, 59, 64] : [28, 33, 38, 43];
  return {
    kind,
    capo,
    strings: tuning.length,
    tuning,
    track: 0,
    name: 'fixture',
    warnings: [],
    frames: [{ position: 1, time: 1, end: 1.5, beat: 2, notes: [note(fret)], pick: 1 }],
  };
}

describe('band model selection', () => {
  const parts = [part(), part('bass'), part()];
  const select = (query: string) => selectGear({ parts }, new URLSearchParams(query));
  it('assigns guitar slots independently of the bass and accepts explicit alternatives', () => {
    expect(select('')).toEqual({ strings: ['tl62b', '4001', 'jazzmaster'], kit: 'ludwig' });
    expect(select('instruments=jazzmaster,original,tl62b&kit=tama')).toEqual({
      strings: ['jazzmaster', 'original', 'tl62b'],
      kit: 'tama',
    });
    expect(select('instruments=auto,4001,original&kit=gretsch')).toEqual({
      strings: ['tl62b', '4001', 'original'],
      kit: 'gretsch',
    });
    expect(select('instruments=original,original,original&kit=original')).toEqual({
      strings: ['original', 'original', 'original'],
      kit: 'original',
    });
  });
  it('combines embedded defaults and URL overrides independently and rejects bad overrides', () => {
    const preset = select('instruments=jazzmaster,4001,tl62b&kit=pearl');
    const open = (query: string) => {
      const params = new URLSearchParams(query);
      applyGearDefaults(params, preset);
      expect(params.get('view')).toBe(new URLSearchParams(query).get('view'));
      return selectGear({ parts }, params);
    };
    expect(open('view=rail-0')).toEqual(preset);
    expect(open('kit=original')).toEqual({ ...preset, kit: 'original' });
    expect(open('instruments=auto,original,auto')).toEqual({
      kit: 'pearl',
      strings: ['tl62b', 'original', 'jazzmaster'],
    });
    expect(() => open('kit=')).toThrow();
    expect(() => open('instruments=')).toThrow();
    expect(select('')).toEqual({ strings: ['tl62b', '4001', 'jazzmaster'], kit: 'ludwig' });
  });
  it.each(['yamaha', 'dw', 'pearl'])('preserves the selected shell family %s', kit => {
    expect(select('kit=' + kit)).toEqual({ strings: ['tl62b', '4001', 'jazzmaster'], kit });
  });
  it.each([
    'kit=unknown',
    'instruments=tl62b',
    'instruments=auto,auto,auto,auto',
    'instruments=tl62b,,jazzmaster',
    'instruments=4001,tl62b,jazzmaster',
    'instruments=tl62b,4001,missing',
  ])('rejects incompatible selection %s', query => {
    expect(() => select(query)).toThrow();
  });

  it('tests every course of a chord at its physical fret including the capo', () => {
    const guitar = part('guitar', 0, 3),
      bass = part('bass', 18, 2);
    guitar.frames.push({ ...guitar.frames[0], time: 2, end: 2.5, notes: [note(1), note(18, 4)] });
    expect(highestFret(guitar)).toBe(21);
    expect(compatible(guitar).map(m => m.id)).toEqual(['tl62b', 'jazzmaster']);
    expect(compatible(bass).map(m => m.id)).toEqual(['4001']);
    guitar.capo++;
    bass.capo++;
    expect(chooseStrings([guitar, bass])).toEqual(['original', 'original']);
    for (const id of ['tl62b', 'jazzmaster']) expect(() => chooseStrings([guitar], id)).toThrow();
    expect(() => chooseStrings([bass], '4001')).toThrow();
    expect(highestFret({ ...guitar, frames: [] })).toBe(4);
  });

  it('keeps extended-range instruments and high frets playable using the original models', () => {
    const seven = { ...part('guitar', 28, 3), strings: 7, tuning: [35, 40, 45, 50, 55, 59, 64] };
    const five = { ...part('bass'), strings: 5, tuning: [23, 28, 33, 38, 43] };
    expect(compatible({ ...seven, capo: 0, frames: [] })).toEqual([]);
    expect(chooseStrings([seven, five])).toEqual(['original', 'original']);
    expect(() => chooseStrings([five], '4001')).toThrow();
    const instrument = createInstrument('guitar', 0, seven.strings, highestFret(seven));
    try {
      expect(highestFret(seven)).toBe(31);
      expect(instrument.update.pads).toHaveLength(7);
    } finally {
      disposeModel(instrument.root);
    }
    expect(() => createModel('unknown' as ModelId)).toThrow();
  });
});

describe('retained camera edits', () => {
  const show = {
    parts: [part(), part('bass')],
    voice: [{ time: 1, end: 2, pitch: 62, tie: false }],
    midiHash: 'test',
  } as Show;
  it.each([true, false])('round-trips camera edits on model changes (audience %s)', audience => {
    const options = viewsFor(show, audience);
    expect(options.some(o => o.lens === 'pit')).toBe(audience);
    const views = options.flatMap(v => [
      { ...v, side: -1 },
      { ...v, side: 1 },
    ]);
    const cuts: Shot[] = views.map((view, i) => ({ ...view, time: i * 1.5 - 1, end: i * 1.5 + 0.5 }));
    const original: Shot[] = cuts.map(c => ({ ...c, lens: 'wide', player: 0, side: 1 }));
    const code = shotCode(options, cuts);
    const doc = reapplyShots(code, show, original, options);
    expect(restoreCuts(doc, show, original, audience)).toEqual(cuts);
    const shifted = original.map(c => ({ ...c, time: c.time + 0.25, end: c.end + 0.25 }));
    expect(restoreCuts(reapplyShots(code, show, shifted, options), show, shifted, audience)).toEqual(
      cuts.map(c => ({ ...c, time: c.time + 0.25, end: c.end + 0.25 })),
    );
    expect(original.every(c => c.lens === 'wide' && c.side === 1)).toBe(true);
  });
  it('frames the tilted playing plane, then restores the stage horizon on a seek', () => {
    const root = new Group();
    root.position.set(-1.1, 0.85, 1.4);
    root.rotation.set(-0.13, 0.36, 0.3);
    const focus = (t: number) => root.localToWorld(new Vector3(0.06 + t * 0.001, 0, 0.032));
    const players = [{ root, pickCentre: focus, part: part('bass') }] as Parameters<typeof direct>[2];
    const camera = new PerspectiveCamera(35, 16 / 9, 0.025, 40);
    const shots: Shot[] = [
      { time: 0, end: 4, lens: 'grip', player: 0, side: 1 },
      { time: 4, end: 8, lens: 'wide', player: 0, side: 1 },
    ];
    function at(time: number) {
      const result = direct(camera, shots, players, undefined, time);
      camera.updateMatrixWorld(true);
      if (result.lens === 'grip') {
        const centre = focus(time).project(camera);
        expect(Math.hypot(centre.x, centre.y)).toBeLessThan(1e-10);
        expect(result.focus).toBeGreaterThan(camera.near);
        expect(root.worldToLocal(camera.position.clone()).z).toBeGreaterThan(0.04);
        expect(camera.up.x).toBeLessThan(-0.2);
      } else expect(camera.up.toArray()).toEqual([0, 1, 0]);
      return camera.matrixWorld.toArray();
    }
    const close = at(1.5);
    const wide = at(6);
    at(3.99);
    expect(at(6)).toEqual(wide);
    expect(at(1.5)).toEqual(close);
  });
  it('keeps old house cuts separate from grip shots across refits', () => {
    const empty = viewsFor(show);
    const house = viewsFor(show, true);
    const original: Shot[] = [{ time: 0, end: 2, lens: 'wide', player: 0, side: 1 }];
    const oldHouse = house.filter(view => view.lens !== 'grip');
    for (const lens of ['pit', 'rail', 'floor'] as const) {
      const code = String(-(oldHouse.findIndex(view => view.lens === lens) + 1));
      const shot = { ...original[0], lens, side: -1 };
      expect(shotCode(house, [shot])).toBe(code);
      expect(restoreCuts(reapplyShots(code, show, original, house), show, original, true)).toEqual([shot]);
      expect(() => reapplyShots(code, show, original, empty)).toThrow();
    }
    for (const player of [0, 1]) {
      const shots: Shot[] = [{ ...original[0], lens: 'grip', player }];
      expect(shotCode(empty, shots)).toBe(shotCode(house, shots));
      expect(restoreCuts(reapplyShots(shotCode(house, shots), show, original, empty), show, original))
        .toEqual(shots);
    }
  });
  it('appends tracking codes after the legacy grip codes for every stage size', () => {
    for (const parts of [[part()], show.parts, [...show.parts, part()]]) {
      const setup = { ...show, parts };
      const empty = viewsFor(setup);
      const house = viewsFor(setup, true);
      const firstGrip = empty.findIndex(view => view.lens === 'grip') + 3;
      const original: Shot[] = [{ time: 0, end: 2, lens: 'wide', player: 0, side: 1 }];
      for (const [player] of parts.entries()) {
        const shot: Shot = { ...original[0], lens: 'grip', player };
        const legacy = String(firstGrip + player + 1);
        for (const views of [house, empty]) {
          expect(shotCode(views, [shot])).toBe(legacy);
          expect(restoreCuts(reapplyShots(legacy, setup, original, views), setup, original, views === house))
            .toEqual([shot]);
        }
      }
      for (const [i, lens] of (['contact', 'dancer', 'rim'] as const).entries()) {
        const shot: Shot = { ...original[0], lens, side: -1 };
        const code = String(-(firstGrip + parts.length + i + 1));
        expect(shotCode(house, [shot])).toBe(code);
        expect(restoreCuts(reapplyShots(code, setup, original, house), setup, original, true)).toEqual([shot]);
        expect(() => reapplyShots(code, setup, original, empty)).toThrow('Unknown shot');
      }
    }
  });
  it('rejects incorrectly sized lists, missing views and unavailable players', () => {
    const single = { ...show, parts: [part()], voice: [] };
    const shots: Shot[] = [{ lens: 'portrait', player: 0, time: 0, end: 2, side: 1 }];
    for (const code of ['1.1', '0', '-999', 'NaN', ''])
      expect(() => reapplyShots(code, single, shots, viewsFor(single))).toThrow();
    expect(() => shotCode(viewsFor(single), [{ ...shots[0], player: 1 }])).toThrow();
    expect(() => shotCode(viewsFor(single), [{ ...shots[0], lens: 'vocal' }])).toThrow();
  });
});

// Sample actual rigid triangles along the string-normal axis. StringContact
// and speakingSurface then provide a separate measurement of the moving wire.
function metalAt(meshes: Mesh[], x: number, y: number) {
  const ray = new Raycaster(new Vector3(x, y, 0.04), new Vector3(0, 0, -1), 0, 0.1);
  return ray.intersectObjects(meshes, false)[0]?.point.z;
}

it.each(stringModels)(
  'matches wire, crowns, bridge, nut and anchors on $name',
  model => {
    const { kind, strings, frets, id } = model;
    const scale = kind === 'bass' ? 0.845 : 0.648;
    const { root, update, strap, jack, ...gear } = createModel(id);
    try {
      expect(gear.scale).toBe(scale);
      expect(gear.frets).toBe(kind === 'bass' ? 20 : 21);
      expect(root.userData.spec).toEqual({
        ...model,
        board: kind === 'bass' ? 'rosewood-gloss' : 'rosewood',
      });
      const peghead = root.getObjectByName('Peghead')!;
      const stock = root.getObjectByName('Headstock')!;
      expect(stock.position.x).toBe(scale);
      const headBounds = new Box3().setFromObject(peghead, true);
      expect(headBounds.getSize(new Vector3()).x).toBeCloseTo(
        id === 'tl62b' ? 0.173 : id === '4001' ? 0.192 : 0.196,
        2,
      );
      expect(update.pads).toHaveLength(strings);
      const rigid: Mesh[] = [];
      root.updateMatrixWorld(true);
      root.traverse(node => {
        if (!(node instanceof Mesh)) return;
        if (node.name !== 'Strings') rigid.push(node);
        for (const attr of Object.values((node.geometry as BufferGeometry).attributes)) {
          expect(attr.array.every(Number.isFinite), node.name).toBe(true);
        }
      });
      const bounds = new Box3().setFromObject(root, true);
      const size = bounds.getSize(new Vector3());
      expect(size.x).toBeGreaterThan(scale + 0.15);
      expect(size.x).toBeLessThan(scale + 0.5);
      expect(size.y).toBeGreaterThan(0.26);
      expect(size.y).toBeLessThan(0.49);
      expect(size.z).toBeGreaterThan(0.03);
      expect(size.z).toBeLessThan(0.16);
      expect(strap[0].x).toBeLessThan(0);
      expect(strap[1].x).toBeGreaterThan(0);
      expect(jack.y).toBeLessThan(-0.1);
      for (const p of [jack, ...strap]) expect(bounds.distanceToPoint(p)).toBeLessThan(1e-5);

      for (let i = 1; i <= strings; i++) {
        const open = update.speakingSurface(i, false);
        expect(open[0].x).toBeCloseTo(0, 6);
        expect(open[0].y).toBeCloseTo(stringY(strings, i, 0, scale), 6);
        expect(open.at(-1)!.x).toBeCloseTo(scale, 6);
        expect(open.at(-1)!.y).toBeCloseTo(stringY(strings, i, scale, scale), 6);
      }
      for (let fret = 1; fret <= frets; fret++) {
        const course = fret % 2 ? 1 : strings;
        const x = scale / 2 ** (fret / 12),
          y = stringY(strings, course, x, scale);
        const finger = x + 0.004;
        update(2, [{ string: course, x: finger, bend: 0, amplitude: 0 }]);
        expect(update.pads[course - 1].x).toBeCloseTo(finger, 6);
        const wire = update.speakingSurface(course, true).at(-1)!;
        expect(wire.x).toBeCloseTo(x, 6);
        expect(wire.y).toBeCloseTo(y, 6);
        const crown = metalAt(rigid, x, y);
        expect(crown).toBeCloseTo(-0.002, 5);
        expect(wire.z - 2 * gaugeRadius(strings, course, kind === 'bass')).toBeCloseTo(crown!, 5);
      }
    } finally {
      disposeModel(root);
    }
  },
  15000,
);

it('keeps the pick centred on all four tapered courses while clearing the 4001 cover', () => {
  const { root, scale } = createModel('4001');
  try {
    root.updateMatrixWorld(true);
    const rigid = root.children.filter((n): n is Mesh => n instanceof Mesh && n.name !== 'Strings');
    for (let i = 1; i <= 4; i++) {
      const bass = part('bass');
      bass.frames[0].notes = [note(5, i)];
      const tip = pickLane(bass, scale)(1).tip;
      const z = tip.z;
      expect(metalAt(rigid, 0.113, stringY(4, i, 0.113, scale))).toBeGreaterThan(0.005);
      clearPickup('4001', tip, scale);
      expect(tip.x).toBeLessThan(0.095);
      expect(tip.y).toBeCloseTo(stringY(4, i, tip.x, scale), 8);
      expect(tip.z).toBe(z);
      expect(metalAt(rigid, tip.x, tip.y)).toBeLessThan(z);
      bass.frames[0].notes[0].palm = true;
      const muted = pickLane(bass, scale)(1).tip,
        before = muted.clone();
      clearPickup('4001', muted, scale);
      expect(muted).toEqual(before);
    }
    for (const id of ['original', 'tl62b', 'jazzmaster'] as const) {
      const tip = new Vector3(0.105, -0.02, -0.0016),
        before = tip.clone();
      clearPickup(id, tip, scale);
      expect(tip).toEqual(before);
    }
  } finally {
    disposeModel(root);
  }
}, 15000);

it('keeps inline vintage post spacing and distinct optical finishes', () => {
  expect(Math.hypot(pegStep, 7)).toBeCloseTo((25.4 * 15) / 16, 6);
  const raw = boardFinish('rosewood');
  const coated = boardFinish('rosewood-gloss');
  const maple = boardFinish('maple-gloss');
  expect(raw.clearcoat).toBe(0);
  expect(raw.roughness).toBeGreaterThan(coated.roughness);
  expect(coated.clearcoat).toBeGreaterThan(0.5);
  expect(maple.clearcoatRoughness).toBeLessThan(coated.clearcoatRoughness);
  expect(raw.bumpScale).toBeGreaterThan(maple.bumpScale);
  for (const material of [raw, coated, maple]) {
    expect(material.roughnessMap).toBe(material.metalnessMap);
    expect(material.metalness).toBe(0);
    material.map?.dispose();
    material.roughnessMap?.dispose();
    material.dispose();
  }
});
