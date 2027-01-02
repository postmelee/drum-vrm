import { describe, expect, it } from 'vitest';
import { focusPanes, focusPoint } from '../src/band/crowd/focus-panes';

describe('shared camera for arm comparisons', () => {
  it.each([
    [1417, 716, 'across'],
    [323, 475, 'down'],
    [420, 420, 'across'],
  ] as const)('maps a pick to its own image at %i × %i', (w, h, axis) => {
    const view = focusPanes(w, h, true);
    expect(view.layout).toBe(axis);
    expect(view.panes).toHaveLength(2);
    const [before, after] = view.panes;
    expect(before.width * before.height + after.width * after.height).toBe(w * h);
    for (const [index, p] of view.panes.entries()) {
      expect(focusPoint(view, p.left, p.top)).toEqual({ index, x: -1, y: 1 });
      expect(focusPoint(view, p.left + p.width * 0.25, p.top + p.height * 0.75)).toEqual({
        index,
        x: -0.5,
        y: -0.5,
      });
    }
    expect(focusPoint(view, w - 0.1, h - 0.1)?.index).toBe(1);
    expect(focusPoint(view, w, 1)).toBeUndefined();
    expect(focusPoint(view, 4, -1)).toBeUndefined();
  });
  it('retains the original camera and pointer coordinates when the comparison closes', () => {
    expect(focusPoint(focusPanes(600, 400, true), 450, 200)).toEqual({ index: 1, x: 0, y: 0 });
    expect(focusPoint(focusPanes(600, 400, false), 450, 200)).toEqual({ index: 0, x: 0.5, y: 0 });
    expect(focusPanes(0, 0, true).panes).toEqual([{ left: 0, top: 0, width: 1, height: 1 }]);
  });
});
