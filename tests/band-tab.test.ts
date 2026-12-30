import { describe, it, expect } from 'vitest';
import { tabStrip } from '../src/band/tab';
import type { Show, StringNote, TabPart } from '../src/band/model';

const course = (flags: Partial<StringNote>): StringNote => ({
  string: 2,
  fret: 3,
  finger: 1,
  tie: false,
  legato: false,
  slide: 0,
  into: 0,
  dead: false,
  hammer: false,
  vibrato: false,
  palm: false,
  bend: [],
  ...flags,
});
const part: TabPart = {
  name: 'exercise',
  strings: 6,
  capo: 0,
  track: 1,
  kind: 'guitar',
  tuning: [40, 45, 50, 55, 59, 64],
  warnings: [],
  frames: [
    { pick: 1, notes: [course({ palm: true })] },
    { pick: 0, notes: [course({ tie: true, palm: true })] },
    { pick: -1, notes: [course({ hammer: true })] },
    { pick: 0, notes: [course({ legato: true })] },
  ].map((frame, i) => ({ ...frame, time: i / 4, beat: i / 2, end: (i + 1) / 4, position: 3 })),
};
const show = { tempoMap: [{ tick: 0, time: 0, microsecondsPerQuarter: 500000 }], bars: [0], ppq: 480 } as Show;
function strip() {
  const strokes: number[][] = [];
  const marks: string[] = [];
  let points: number[] = [];
  const noop = () => {};
  const context = {
    setTransform: noop,
    clearRect: noop,
    save: noop,
    restore: noop,
    beginPath: () => {
      points = [];
    },
    rect: noop,
    clip: noop,
    fillRect: noop,
    fillText: (s: string) => marks.push(s),
    roundRect: noop,
    fill: noop,
    moveTo: (_: number, y: number) => points.push(y),
    lineTo: (_: number, y: number) => points.push(y),
    stroke: () => strokes.push(points),
  };
  const tab = tabStrip({ getContext: () => context } as unknown as HTMLCanvasElement, show, {
    width: 640,
    height: 149,
    scale: 1,
  });
  return { tab, strokes, marks };
}
describe('pick directions along the tab', () => {
  it('shows an upcoming return stroke and leaves a slur and tie unpicked', () => {
    const { tab, strokes, marks } = strip();
    const state = tab.draw(part, 0);
    expect(strokes.map(p => Math.sign(p[1] - p[0]))).toEqual([1, -1]);
    expect(marks.filter(s => s === 'PM')).toHaveLength(1);
    expect(marks).toContain('H');
    expect(state?.technique).toBe('↓ P.M.');
    expect(tab.closest(640 * 0.26 + 103)).toBe(0.5);
  });
  it('marks adjacent palm-muted sixteenths without using a tie as a pick', () => {
    const { tab, marks, strokes } = strip();
    const muted = part.frames.map((f, i) => ({
      ...f,
      beat: i / 4,
      pick: i > 1 ? 0 : 1,
      notes: [course({ palm: true, tie: i > 1 })],
    }));
    tab.draw({ ...part, frames: muted }, 0);
    expect(strokes).toHaveLength(2);
    expect(marks.filter(s => s === 'PM')).toHaveLength(2);
  });
  it('keeps the written hand action on the correct side of a seek', () => {
    const { tab } = strip();
    expect(tab.draw(part, 0.55)?.technique).toBe('↑ H');
    expect(tab.draw(part, 0.85)?.technique).toBe('⌒');
    expect(tab.draw(part, 0)?.technique).toBe('↓ P.M.');
  });
});
