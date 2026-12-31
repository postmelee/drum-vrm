import { expect, it } from 'vitest';
import { stageLineup } from '../src/band/lineup';
import { selectStageOrder, stageOrderCode, stageOrders } from '../src/band/stage-order';

const guitar = { kind: 'guitar' } as const;
const bass = { kind: 'bass' } as const;
const trio = { parts: [guitar, guitar, bass], vocalPlayer: 0, voice: [{}] };

it('moves players and their amps together while leaving the mic and track indices alone', () => {
  const copy = structuredClone(trio);
  const now = stageLineup(trio);
  const old = stageLineup(trio, '2,1,3');
  expect(now.order).toBe('3,1,2');
  expect(now.placements[0]).toEqual(now.front);
  expect(now.placements).toEqual([old.front, old.placements[2], old.placements[1]]);
  expect(now.amps).toEqual([old.amps[0], old.amps[2], old.amps[1]]);
  expect(now.placements[2].x).toBeLessThan(now.front.x);
  expect(now.placements[1].x).toBeGreaterThan(now.front.x);
  expect(stageLineup(trio, 'auto')).toEqual(now);
  expect(trio).toEqual(copy);
});

it('picks the bass by role across TAB orders and keeps any shared singer at the mic', () => {
  for (const parts of [[guitar, guitar, bass], [guitar, bass, guitar], [bass, guitar, guitar]]) {
    for (let vocalPlayer = 0; vocalPlayer < parts.length; vocalPlayer++) {
      const cast = { ...trio, parts, vocalPlayer };
      const order = selectStageOrder(cast);
      expect(order[1]).toBe(vocalPlayer);
      if (parts[vocalPlayer] !== bass) expect(parts[order[0]]).toBe(bass);
      expect(stageOrders(cast)).toHaveLength(2);
      for (const candidate of stageOrders(cast)) {
        const l = stageLineup(cast, stageOrderCode(candidate));
        expect(l.placements[vocalPlayer]).toEqual(l.front);
        expect(l.amps[vocalPlayer]).toBeLessThan(0);
        expect(l.amps[candidate[2]]).toBeGreaterThan(0);
      }
    }
  }
});

it('allows all independent string positions and keeps the default in score order', () => {
  for (const parts of [[bass], [guitar, bass], [guitar, guitar, bass]]) {
    for (const voice of [[], [{}]]) {
      const show = { parts, voice };
      expect(selectStageOrder(show)).toEqual(parts.map((_, i) => i));
      const options = stageOrders(show);
      expect(new Set(options.map(stageOrderCode)).size).toBe([1, 2, 6][parts.length - 1]);
      for (const order of options) {
        const l = stageLineup(show, stageOrderCode(order));
        const xs = order.map(i => l.placements[i].x);
        expect(xs).toEqual([...xs].sort((a, b) => a - b));
        order.forEach(i => expect(Math.sign(l.amps[i])).toBe(Math.sign(l.placements[i].x)));
      }
    }
  }
  expect(stageOrders({ parts: [guitar], vocalPlayer: 0 })).toEqual([[0]]);
  expect(stageOrders({ parts: [guitar, bass], vocalPlayer: 1 })).toEqual([[1, 0]]);
});

it('rejects missing, repeated, ambiguous and out-of-range parts and moves away from the mic', () => {
  for (const value of ['', '3,1', '1,2,3', '3,2,1', '2,1,2', '3,1,0', '3,1,4', '3,1,02', '3.1.2'])
    expect(() => stageLineup(trio, value)).toThrow(/stage order/);
  expect(() => stageOrders({ parts: [] })).toThrow();
  expect(() => stageOrders({ parts: [bass, guitar, guitar, bass] })).toThrow();
  expect(() => stageOrders({ parts: [guitar], vocalPlayer: 1 })).toThrow();
});
