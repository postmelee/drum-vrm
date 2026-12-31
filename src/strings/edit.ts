import type { TabPart } from '../band/model';
import { canStop, linked, type GripEdit } from './part';

export type Change = { pick?: number; fingers?: [number, number][] };

// A tie or continuous slide is one physical stop. Update the entire chain
// in either direction, including when the user edits its last note.
function chain(part: TabPart, frame: number, string: number) {
  const frames = [frame];
  const on = (i: number) => part.frames[i].notes.find(n => n.string === string);
  for (const step of [-1, 1]) {
    let current = on(frame)!;
    for (let i = frame + step; i >= 0 && i < part.frames.length; i += step) {
      const next = on(i);
      if (!next) continue;
      if (!(step > 0 ? linked(current, next) : linked(next, current))) break;
      frames.push(i);
      current = next;
    }
  }
  return frames;
}

export function changeGrip(base: TabPart, edits: GripEdit[], frame: number, change: Change) {
  const rows = new Map(edits.map(e => [e.frame, e]));
  const patch = (i: number, pick?: number, string?: number, finger?: number) => {
    const source = base.frames[i];
    const prev = rows.get(i);
    const next: GripEdit = { frame: i };
    const direction = pick ?? prev?.pick;
    if (direction !== undefined && direction !== source.pick) next.pick = direction;
    const fingers = new Map(prev?.fingers);
    if (string !== undefined && finger !== undefined) {
      if (finger === source.notes.find(n => n.string === string)!.finger) fingers.delete(string);
      else fingers.set(string, finger);
    }
    if (fingers.size) next.fingers = [...fingers].sort((a, b) => a[0] - b[0]);
    if (next.fingers || next.pick !== undefined) rows.set(i, next);
    else rows.delete(i);
  };
  if (change.pick !== undefined) patch(frame, change.pick);
  for (const [string, finger] of change.fingers ?? [])
    for (const i of chain(base, frame, string)) patch(i, undefined, string, finger);
  return [...rows.values()].sort((a, b) => a.frame - b.frame);
}

export function restoreGrip(base: TabPart, edits: GripEdit[], frame: number) {
  const f = base.frames[frame];
  return changeGrip(base, edits, frame, {
    pick: f.pick,
    fingers: f.notes.filter(canStop).map(n => [n.string, n.finger]),
  });
}

export function history(initial: GripEdit[] = []) {
  const revisions = [initial];
  let cursor = 0;
  let saved = JSON.stringify(initial);
  return {
    get edits() { return revisions[cursor]; },
    get undo() { return revisions[cursor - 1]; },
    get redo() { return revisions[cursor + 1]; },
    get dirty() { return JSON.stringify(revisions[cursor]) !== saved; },
    markSaved() { saved = JSON.stringify(revisions[cursor]); },
    // Only commit once the solver and the live preview have accepted the edit.
    accept(edits: GripEdit[]) {
      if (edits === revisions[cursor - 1]) cursor--;
      else if (edits === revisions[cursor + 1]) cursor++;
      else if (JSON.stringify(edits) !== JSON.stringify(revisions[cursor])) {
        revisions.splice(cursor + 1, revisions.length, edits);
        if (revisions.length > 64) revisions.shift();
        cursor = revisions.length - 1;
      }
    },
  };
}
