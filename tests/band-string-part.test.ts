import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { initSync, plan_frets } from '../src/wasm/drum_engine';
import type { HandFrame, StringNote, TabPart } from '../src/band/model';
import { stringSession } from '../src/strings/session';
import { changeGrip, history, restoreGrip } from '../src/strings/edit';
import {
  canPick, checkStringSize, performEdits, powerDyad, readStringPart, stringSource, type GripEdit,
} from '../src/strings/part';

beforeAll(() => initSync({ module: readFileSync(new URL('../src/wasm/drum_engine_bg.wasm', import.meta.url)) }));

const stop = (string: number, finger: number, fret: number, extra: Partial<StringNote> = {}): StringNote => ({
  string,
  finger,
  fret,
  dead: false,
  palm: false,
  tie: false,
  legato: false,
  vibrato: false,
  hammer: false,
  bend: [],
  slide: 0,
  into: 0,
  ...extra,
});
const frame = (time: number, notes: StringNote[], pick = 1): HandFrame => ({
  time,
  beat: time * 2,
  end: time + 0.5,
  position: 4,
  notes,
  pick,
});
const part = (...frames: HandFrame[]): TabPart => ({
  name: 'exercise',
  kind: 'guitar',
  strings: 6,
  capo: 0,
  tuning: [40, 45, 50, 55, 59, 64],
  track: 1,
  frames,
  warnings: [],
});

const strike = (time: number, palm = false, pick = 1) =>
  frame(time, [stop(1, 1, 4, { palm }), stop(2, 3, 6, { palm })], pick);

describe('String Studio performance edits', () => {
  const source = { wasm: 'a'.repeat(64) };
  it('round trips a hand-specific power grip on its own GP track, independent of stage order', async () => {
    const base = part(strike(0), strike(0.5), strike(1, true));
    base.powerGrip = { ring: 0.06, little: 0.07 };
    const ref = await stringSource(source, base);
    const other = await stringSource(source, { ...base, kind: 'bass', track: 2 });
    expect(powerDyad(base, base.frames[0])?.map(n => n.string)).toEqual([1, 2]);
    expect(powerDyad(other.base, base.frames[0])).toBeUndefined();
    const edits = changeGrip(base, [], 1, { pick: -1, fingers: [[2, 4], [1, 1]] });
    expect(edits).toEqual([{ frame: 1, fingers: [[2, 4]], pick: -1 }]);
    const json = JSON.stringify({ ...ref.original, edits });
    expect(json).not.toContain(base.name);
    const { index, document } = readStringPart(json, [other, ref]);
    expect(index).toBe(1);
    const rendered = performEdits(base, document.edits, plan_frets);
    expect(rendered.frames[1].notes[1].finger).toBe(4);
    expect(base.frames[1].notes[1].finger).toBe(3);
    expect(rendered.frames.map(f => f.pick)).toEqual([1, -1, 1]);
    expect(rendered.frames.map(f => f.time)).toEqual(base.frames.map(f => f.time));
    expect(restoreGrip(base, document.edits, 1)).toEqual([]);
    expect(performEdits(base, [], plan_frets)).toBe(base);
    for (const wrong of [
      await stringSource(source, { ...base, capo: 1 }),
      await stringSource(source, { ...base, powerGrip: { ring: 0.059, little: 0.07 } }),
      await stringSource(source, { ...base, frames: [strike(0.01), strike(0.5), strike(1, true)] }),
      await stringSource({ wasm: 'b'.repeat(64) }, base),
      other,
    ]) expect(() => readStringPart(json, [wrong])).toThrow(/prepared TAB/);
  });

  it('preserves every unedited course and rejects a forged return from the planner', () => {
    const tab = part(strike(0));
    const change: GripEdit[] = [{ frame: 0, fingers: [[2, 4]] }];
    for (const attack of [
      (f: HandFrame) => f.notes[1].fret++,
      (f: HandFrame) => f.notes[1].finger--,
      (f: HandFrame) => f.end++,
      (f: HandFrame) => f.pick = -1,
    ]) expect(() => performEdits(tab, change, json => {
      const result = JSON.parse(plan_frets(json));
      attack(result.frames[0]);
      return JSON.stringify(result);
    })).toThrow(/authored/);
    expect(tab).toEqual(part(strike(0)));
  });

  it('links stops over ties and connected slides in either direction', () => {
    const tab = part(
      frame(0, [stop(2, 2, 5, { slide: 1 })]),
      frame(0.5, [stop(2, 2, 7)]),
      frame(1, [stop(2, 2, 7, { tie: true })], 0),
      frame(1.5, [stop(2, 2, 7)]),
    );
    for (const i of [0, 1, 2]) {
      const edits = changeGrip(tab, [], i, { fingers: [[2, 3]] });
      expect(edits.map(e => e.frame)).toEqual([0, 1, 2]);
      expect(performEdits(tab, edits, plan_frets).frames.map(f => f.notes[0].finger)).toEqual([3, 3, 3, 2]);
      expect(restoreGrip(tab, edits, i)).toEqual([]);
      expect(() => performEdits(tab, edits.slice(1), plan_frets)).toThrow(/linked/);
    }
    const hammer = part(
      frame(0, [stop(2, 2, 5, { hammer: true })]),
      frame(0.5, [stop(2, 4, 7, { legato: true })], 0),
    );
    expect(() => performEdits(hammer, [{ frame: 1, fingers: [[2, 1]] }], plan_frets)).toThrow(/linked/);
  });

  it('refuses invalid simultaneous fingers, allows a short barre, and will not mute an open string', () => {
    const base = part(strike(0));
    expect(() => performEdits(base, [{ frame: 0, fingers: [[2, 1]] }], plan_frets)).toThrow(/barres/);
    expect(() => performEdits(base, [{ frame: 0, fingers: [[1, 4]] }], plan_frets)).toThrow(/order/);
    const bar = part(frame(0, [stop(2, 2, 4), stop(1, 1, 4)]));
    const edit: GripEdit[] = [{ frame: 0, fingers: [[2, 1]] }];
    expect(performEdits(bar, edit, plan_frets).frames[0].notes.map(n => n.finger)).toEqual([1, 1]);
    const open = part(frame(0, [stop(1, 1, 4), stop(2, -1, 0), stop(3, 2, 4)]));
    expect(() => performEdits(open, [{ frame: 0, fingers: [[3, 1]] }], plan_frets)).toThrow(/barres/);
  });

  it('keeps mute downstrokes, pure slurs, dead open touches and open strings locked', () => {
    const tab = part(
      strike(0, true), frame(.5, [stop(1, 1, 4, { legato: true })], 0),
      frame(1, [stop(1, -1, 0), stop(2, 1, 0, { dead: true })]),
      frame(1.5, [stop(1, 1, 4, { palm: true, tie: true }), stop(2, 3, 6)]),
    );
    const plan = vi.fn();
    const pick = (frame: number) => performEdits(tab, [{ frame, pick: -1 }], plan);
    expect(tab.frames.map(canPick)).toEqual([false, false, true, true]);
    for (const i of [0, 1]) expect(() => pick(i)).toThrow(/Invalid/);
    for (const s of [1, 2]) expect(() => performEdits(tab, [{ frame: 2, fingers: [[s, 2]] }], plan)).toThrow();
    expect(pick(3).frames[3].pick).toBe(-1);
    expect(plan).not.toHaveBeenCalled();
  });

  it('does not expose a partial import for malformed or oversized data', async () => {
    const tab = part(strike(0), strike(.5));
    const ref = await stringSource(source, tab);
    const good = { frame: 0, pick: -1 };
    for (const e of [
      null, [], { ...good, time: .01 }, {}, { frame: -1, pick: 1 }, { frame: 1.2, pick: -1 },
      { frame: 2, pick: -1 }, { frame: 1, pick: 1 }, { frame: 1, pick: 0 }, { frame: 1, pick: '-1' },
      { frame: 1, fingers: [[2, 4], [2, 1]] }, { frame: 1, fingers: [[5, 1]] }, good,
    ]) {
      expect(() => readStringPart(JSON.stringify({ ...ref.original, edits: [good, e] }), [ref])).toThrow();
    }
    expect(() => readStringPart('{', [ref])).toThrow();
    expect(() => readStringPart(JSON.stringify({ ...ref.original, version: 2 }), [ref])).toThrow();
    expect(() => checkStringSize(2 ** 21 + 1)).toThrow();
    expect(tab).toEqual(part(strike(0), strike(.5)));
  });

  it('keeps independent bounded undo histories and cuts off redo after branching', () => {
    const a = history(), b = history();
    a.accept([{ frame: 0, pick: -1 }]);
    expect(a.dirty).toBe(true);
    a.markSaved();
    a.accept(a.undo);
    expect(a.edits).toEqual([]);
    expect(a.dirty).toBe(true);
    a.accept(a.redo);
    expect(a.dirty).toBe(false);
    a.accept(a.undo);
    a.accept([{ frame: 1, pick: -1 }]);
    expect(a.redo).toBeUndefined();
    expect(b.dirty).toBe(false);
    expect(b.edits).toEqual([]);
  });

  it('validates a batch before any rig changes and rolls earlier fits back if a later fit fails', async () => {
    const a = part(strike(0)), b = { ...part(strike(0.5)), track: 2 };
    const show = { ...source, parts: [a, b] };
    const preview = show.parts.slice();
    const fit = vi.fn((i: number, next: TabPart) => {
      if (i === 1 && next.frames[0].pick < 0) throw Error('model could not fit');
      preview[i] = next;
    });
    const session = await stringSession(show, plan_frets, fit);
    const [first, second] = session.active.map(p => JSON.stringify({ ...p, edits: [{ frame: 0, pick: -1 }] }));
    expect(() => session.install([first, first])).toThrow(/same track/);
    expect(() => session.install([first, '{'])).toThrow();
    expect(fit).not.toHaveBeenCalled();
    expect(() => session.install([first, second])).toThrow(/fit/);
    expect(fit.mock.calls.map(([i]) => i)).toEqual([0, 1, 0]);
    expect(preview).toEqual([a, b]);
    expect(show.parts).toEqual([a, b]);
    expect(session.overrides()).toEqual([]);
    await expect(session.open([{ size: 3 * 1024 * 1024 } as File])).rejects.toThrow(/2 MiB/);
  });

  it('restores an included part independently from the prepared baseline after a refit', async () => {
    const base = part(strike(0), strike(1));
    const show = { ...source, parts: [base] };
    const { original } = await stringSource(source, base);
    const doc = JSON.stringify({ ...original, edits: [{ frame: 0, pick: -1 }] });
    const session = await stringSession(show, plan_frets, vi.fn(), [doc]);
    expect(show.parts[0].frames[0].pick).toBe(-1);
    expect(session.changed(0)).toBe(false);
    session.apply(original);
    expect(show.parts[0]).toBe(base);
    const changes = session.overrides();
    expect(changes).toHaveLength(1);
    session.apply(session.embedded[0]);
    expect(session.overrides()).toEqual([]);
    session.install(changes);
    expect(session.changed(0)).toBe(true);
    expect(show.parts[0].frames[0].pick).toBe(1);
  });

  it('keeps every supplied time and bend point exact after planner validation', () => {
    const base = part(frame(0.01, [stop(1, 2, 5, { bend: [[0.01, 0.342]] })]));
    const applied = performEdits(base, [{ frame: 0, fingers: [[1, 3]] }], json => {
      const result = JSON.parse(plan_frets(json));
      result.frames[0].time += 1e-13;
      result.frames[0].notes[0].bend[0][0] += 1e-13;
      return JSON.stringify(result);
    });
    expect(applied.frames[0].time).toBe(base.frames[0].time);
    expect(applied.frames[0].notes[0].bend).toEqual(base.frames[0].notes[0].bend);
  });
});
