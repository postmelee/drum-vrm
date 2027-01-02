import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createAmp, createCable, createInstrument, stringY } from '../src/band/gear';
import { cableTrajectory } from '../src/band/gear/cable';

function vertices(root: THREE.Object3D, name: string) {
  const mesh = root.getObjectByName(name) as THREE.Mesh;
  return mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
}

function ringCenter(points: THREE.BufferAttribute, base: number, sides: number) {
  const sum = new THREE.Vector3();
  for (let i = 0; i < sides; i++) sum.add(new THREE.Vector3().fromBufferAttribute(points, base + i));
  return sum.divideScalar(sides);
}

describe('instrument geometry', () => {
  it.each([
    ['guitar', 0, 6, 0.648],
    ['guitar', 1, 6, 0.648],
    ['bass', 0, 4, 0.864],
  ] as const)(
    'builds %s variant %i with the same scale and taper used by the rig',
    (kind, variant, count, scale) => {
      const gear = createInstrument(kind, variant, count, 22);
      expect(gear.scale).toBe(scale);
      expect(gear.root.children.length).toBeLessThanOrEqual(6);
      expect(gear.strap[0].x).toBeLessThan(0);
      expect(gear.strap[1].x).toBeGreaterThan(0);
      expect(gear.jack.y).toBeLessThan(-0.1);
      gear.root.traverse(m => {
        if (m instanceof THREE.Mesh) {
          for (const a of Object.values(m.geometry.attributes) as THREE.BufferAttribute[])
            expect(a.array.every(Number.isFinite)).toBe(true);
        }
      });
      const strings = vertices(gear.root, 'Strings');
      const size = strings.count / count;
      const bridge = ringCenter(strings, 0, 6);
      const nut = ringCenter(strings, size - 6, 6);
      expect(nut.x - bridge.x).toBeCloseTo(scale, 6);
      expect(nut.y).toBeCloseTo(stringY(count, 1, scale, scale), 6);
      expect(bridge.y).toBeGreaterThan(nut.y);
      expect(nut.y).toBeGreaterThan(0);
      expect(stringY(count, count, 0, scale)).toBeCloseTo(-bridge.y, 6);

      const x = scale / 2 + 0.005;
      const contact = { string: 2, x, bend: 0.006, amplitude: 0.001 };
      gear.update(7.5, [contact]);
      const bent = strings.array.slice();
      const finger = ringCenter(strings, size * 2 - 18, 6);
      const wire = ringCenter(strings, size * 2 - 24, 6);
      expect(finger.x).toBeCloseTo(x, 6);
      expect(finger.y).toBeCloseTo(stringY(count, 2, x, scale) + contact.bend, 6);
      expect(wire.x).toBeCloseTo(scale / 2, 6);
      expect(wire.z).toBeGreaterThan(finger.z);
      gear.update(0, []);
      expect(strings.array.slice(size * 3, size * 6)).not.toEqual(bent.slice(size * 3, size * 6));
      gear.update(7.5, [contact]);
      expect(strings.array).toEqual(bent);
      const amp = createAmp(kind, variant);
      const box = new THREE.Box3().setFromObject(amp.root);
      expect(box.min.y).toBeCloseTo(0, 6);
      const fabric = new THREE.Box3().setFromObject(amp.root.getObjectByName('Speaker cloth')!);
      expect(amp.jack.z).toBeGreaterThan(fabric.max.z + 0.014);
    },
  );
  it.each([
    ['guitar', 6, 0.00064],
    ['bass', 4, 0.0013],
  ] as const)(
    'seats %s over both crowns and distinguishes muted, ringing and silent open strings',
    (kind, count, radius) => {
      const gear = createInstrument(kind, 0, count, 24);
      const { scale } = gear,
        mesh = vertices(gear.root, 'Strings');
      const size = mesh.count / count;
      const fromNut = (n: number) => ringCenter(mesh, size - 6 * (n + 1), 6);
      const silent = mesh.array.slice();
      const open = { string: 1, x: scale, bend: 0, amplitude: 0 };
      gear.update(1.29, [open]);
      expect(mesh.array).toEqual(silent);
      for (let i = 0; i < size / 6; i++) {
        const center = fromNut(i);
        expect(center.z).toBeCloseTo(0, 7);
        expect(center.x).toBeCloseTo(scale * (1 - i / (size / 6 - 1)), 6);
      }
      gear.update(1.29, [{ ...open, amplitude: 0.0012 }]);
      expect(fromNut(0).x).toBeCloseTo(scale, 6);
      expect(fromNut(0).z).toBeCloseTo(0, 7);
      expect(fromNut(10).z).toBeGreaterThan(0.00025);

      const x = scale / 2 + 0.005;
      gear.update(1.29, [{ ...open, x, dead: true, amplitude: 0.001 }]);
      expect(fromNut(2).x).toBeCloseTo(x, 6);
      expect(fromNut(2).z).toBeLessThan(0);
      expect(fromNut(2).z - radius).toBeGreaterThan(-0.002);
      const muted = mesh.array.slice();
      gear.update(1.94, [{ ...open, x, dead: true }]);
      expect(mesh.array).toEqual(muted);

      for (let f = 1; f <= 24; f++) {
        const crown = scale * 2 ** (-f / 12),
          adjacent = scale * 2 ** (-(f - 1) / 12);
        const pad = crown + Math.min(0.006, 0.26 * (adjacent - crown));
        gear.update(0.1, [{ ...open, x: pad, amplitude: -0.0012 }]);
        expect(fromNut(3).x).toBeCloseTo(crown, 6);
        expect(fromNut(3).z - radius).toBeCloseTo(-0.002, 7);
        expect(fromNut(2).z - radius).toBeCloseTo(-0.0031, 7);
        if (f > 1) {
          expect(fromNut(1).x).toBeCloseTo(adjacent, 6);
          expect(fromNut(1).z - radius).toBeGreaterThan(-0.002001);
        }
        for (let j = 3; j < size / 6; j++) expect(fromNut(j).z - radius).toBeGreaterThan(-0.002001);
      }
    },
  );

  it('carries an idle neighbouring string under a bend without moving a separately played note', () => {
    const gear = createInstrument('guitar', 1, 6, 22),
      { scale } = gear;
    const mesh = vertices(gear.root, 'Strings'),
      size = mesh.count / 6;
    const padY = (i: number) => ringCenter(mesh, size * i - 18, 6).y;
    const x = scale * 2 ** (-11 / 12) + 0.005;
    for (const dir of [-1, 1]) {
      const string = dir === 1 ? 4 : 3,
        neighbour = string - dir;
      const bent = { string, x, bend: dir * 0.008, amplitude: 0 };
      gear.update(0.5, [bent]);
      expect((padY(neighbour) - padY(string)) * dir).toBeCloseTo(0.0035, 6);
      gear.update(0.5, [bent, { string: neighbour, x, bend: 0, amplitude: 0 }]);
      expect(padY(neighbour)).toBeCloseTo(stringY(6, neighbour, x, scale), 6);
    }
  });

  it('handles the score planner’s string-count limits at fret 36', () => {
    for (const [count, fret] of [
      [1, 22],
      [1, 36],
      [8, 36],
    ]) {
      const gear = createInstrument('bass', 0, count, fret);
      gear.update(0.2, [{ string: count, x: gear.scale * 2 ** (-fret / 12) + 0.003, amplitude: 0, bend: 0.003 }]);
      gear.root.traverse(m => {
        if (m instanceof THREE.Mesh)
          expect(m.geometry.getAttribute('position').array.every(Number.isFinite)).toBe(true);
      });
    }
  });

  it('rejects invalid dimensions without allocating the asset', () => {
    expect(() => createInstrument('bass', 1, 0, 23)).toThrow();
    expect(() => createInstrument('guitar', 0, 9, 24)).toThrow();
    expect(() => createInstrument('guitar', 1, 6, Number.NaN)).toThrow();
  });
});

describe('instrument cable', () => {
  const start = (t: number) =>
    new THREE.Vector3(
      -0.37 + 0.1 * Math.sin(t * 3),
      0.72 + 0.06 * Math.sin(t * 8),
      0.275 + 0.048 * Math.cos(t * 6),
    );
  const end = new THREE.Vector3(-0.399, 0.823, -0.877);
  it('settles, follows both pins and responds with inertia even on random access', () => {
    const { evaluate, rest, ground } = cableTrajectory(20.017, start, end, -0.02, 3);
    const snapshot = evaluate(1.115).map(v => v.clone());
    let stretch = 0,
      lengthError = 0,
      minimum = Infinity;
    for (let i = 0; i < 600; i++) {
      const points = evaluate(i / 30);
      let length = 0;
      for (let j = 1; j < points.length; j++) {
        minimum = Math.min(minimum, points[j].y);
        const d = points[j].distanceTo(points[j - 1]);
        length += d;
        stretch = Math.max(stretch, Math.abs(d / rest - 1));
      }
      lengthError = Math.max(lengthError, Math.abs(length / rest / (points.length - 1) - 1));
    }
    expect(stretch).toBeLessThan(0.05);
    expect(lengthError).toBeLessThan(0.01);
    expect(minimum).toBeCloseTo(ground, 6);
    const moved = evaluate(1.3);
    expect(moved[3].distanceTo(snapshot[3])).toBeGreaterThan(0.005);
    expect(
      moved[3]
        .clone()
        .sub(snapshot[3])
        .distanceTo(start(1.3).sub(start(1.115))),
    ).toBeGreaterThan(0.001);
    expect(evaluate(1.115)).toEqual(snapshot);
    for (const t of [-0.05, 0.126, 1.83, 20.011, 20.017]) {
      const points = evaluate(t);
      expect(points[0].distanceTo(start(t))).toBeLessThan(1e-8);
      expect(points.at(-1)).toEqual(end);
    }
  });

  it('routes the rendered cable around a rotated, planted stance', () => {
    const player = new THREE.Group();
    const floor = -0.24;
    player.position.set(1.4, floor, 1.76);
    player.rotation.y = -0.15;
    const socket = (t: number) =>
      player.localToWorld(
        new THREE.Vector3(
          -0.28 + 0.065 * Math.sin(2 * t),
          0.69 + 0.035 * Math.sin(6 * t),
          0.24 + 0.024 * Math.cos(5 * t),
        ),
      );
    const { root, update } = createCable(8, socket, new THREE.Vector3(2.3, 0.57, 0.45), floor, 2, player);
    const wire = vertices(root, 'Instrument cable');
    const feet = [-1, 1].map(sign => {
      const ankle = new THREE.Vector3(sign * 0.17, 0, sign * 0.086 - 0.035);
      const along = new THREE.Vector3(sign * Math.sin(0.18), 0, Math.cos(0.18));
      return new THREE.Line3(ankle.clone().addScaledVector(along, -0.04), ankle.addScaledVector(along, 0.155));
    });
    let min = Infinity;
    const point = new THREE.Vector3(),
      nearest = new THREE.Vector3();
    for (let i = 0; i < 80; i++) {
      update(i / 10 + 0.007);
      for (let j = 0; j < wire.count; j++) {
        if (wire.getY(j) > floor + 0.14) continue;
        player.worldToLocal(point.fromBufferAttribute(wire, j)).setY(0);
        for (const axis of feet)
          min = Math.min(min, axis.closestPointToPoint(point, true, nearest).distanceTo(point));
      }
    }
    expect(min).toBeGreaterThan(0.079);
    expect(min).toBeLessThan(0.35);
  });

  it('takes the cable around the riser corner throughout the contact path', () => {
    const player = new THREE.Group();
    const floor = -0.24;
    player.position.set(1, floor, 2.05);
    player.rotation.y = -0.09;
    const pin = (t: number) =>
      player.localToWorld(
        new THREE.Vector3(
          -0.28 + 0.067 * Math.sin(2 * t),
          0.69 + 0.035 * Math.sin(6 * t),
          0.24 + 0.024 * Math.cos(5 * t),
        ),
      );
    const { root, update } = createCable(12, pin, new THREE.Vector3(2.15, 0.583, 0.452), floor, 2, player);
    const wire = vertices(root, 'Instrument cable');
    let gap = Infinity;
    for (let i = 0; i < 240; i++) {
      update(i / 20 + 0.011);
      for (let j = 0; j < wire.count; j++) {
        if (wire.getY(j) > 0.005) continue;
        gap = Math.min(gap, Math.max(Math.abs(wire.getX(j)) - 1.43, wire.getZ(j) - 1.5));
      }
    }
    expect(gap).toBeGreaterThan(0.005);
  });

  it('keeps the rendered lead in front of an inward-facing amplifier', () => {
    const floor = -0.24,
      player = new THREE.Group();
    player.position.set(-2.2, floor, 1.8);
    player.rotation.y = 0.16;
    const source = (t: number) =>
      player.localToWorld(
        new THREE.Vector3(
          -0.28 + 0.067 * Math.sin(2 * t),
          0.69 + 0.035 * Math.sin(6 * t),
          0.24 + 0.024 * Math.cos(5 * t),
        ),
      );
    const amp = createAmp('guitar', 0);
    amp.root.position.set(-2.65, floor, 0.23);
    amp.root.rotation.y = 0.14;
    const end = amp.root.localToWorld(amp.jack.clone());
    const { root, update } = createCable(8, source, end, floor, 1, player);
    const wire = vertices(root, 'Instrument cable'),
      point = new THREE.Vector3();
    const inverse = amp.root.matrixWorld.clone().invert();
    let min = Infinity;
    for (let i = 0; i < 160; i++) {
      update(i / 20 + 0.019);
      for (let j = 0; j < wire.count; j++) {
        point.fromBufferAttribute(wire, j).applyMatrix4(inverse);
        if (Math.abs(point.x) < 0.39) min = Math.min(min, point.z - (point.y > 0.777 ? 0.204 : 0.195));
      }
    }
    expect(min).toBeGreaterThan(0.005);
  });

  it('reroutes a moved player without leaving the first cable in the scene', () => {
    const player = new THREE.Group();
    const jack = (t: number) => player.localToWorld(start(t).clone());
    const lead = createCable(2, jack, end, 0, 3, player);
    const wire = vertices(lead.root, 'Instrument cable');
    const pose = (t: number) => {
      lead.update(t);
      return Array.from(wire.array);
    };
    const initial = pose(0.74);
    player.position.x = -2;
    player.rotation.y = 0.14;
    const socket = new THREE.Vector3(-2.7, 0.81, 0.46);
    lead.reroute(socket);
    const moved = pose(0.74);
    expect(moved).not.toEqual(initial);
    for (const t of [1.9, 0.3, 1.1, 0.74]) {
      lead.update(t);
      expect(ringCenter(wire, 0, 7).distanceTo(jack(t))).toBeLessThan(1e-6);
      expect(ringCenter(wire, wire.count - 7, 7).distanceTo(socket)).toBeLessThan(1e-6);
    }
    expect(Array.from(wire.array)).toEqual(moved);
    player.position.x = player.rotation.y = 0;
    lead.reroute(end);
    expect(pose(0.74)).toEqual(initial);
    expect(vertices(lead.root, 'Instrument cable')).toBe(wire);
    expect(lead.root.children).toHaveLength(1);
  });

  it('attaches the rendered tube and never pushes it through the floor', () => {
    const { root, update } = createCable(2, start, end, 0, 7);
    const wire = vertices(root, 'Instrument cable');
    for (const t of [0, 1.17, 0.41, 2]) {
      update(t);
      expect(ringCenter(wire, 0, 7).distanceTo(start(t))).toBeLessThan(1e-6);
      expect(ringCenter(wire, wire.count - 7, 7).distanceTo(end)).toBeLessThan(1e-6);
      expect(wire.array.every(Number.isFinite)).toBe(true);
      let min = Infinity;
      for (let j = 0; j < wire.count; j++) min = Math.min(min, wire.getY(j));
      expect(min).toBeGreaterThanOrEqual(-1e-7);
    }
  });
});
