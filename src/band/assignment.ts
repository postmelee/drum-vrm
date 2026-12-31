import type { Chord, StringNote, TabPart } from './model.ts';

export type TabInput = Omit<TabPart, 'warnings' | 'frames'> & { frames: Chord[] };
const strikes = (n: StringNote) => !n.tie && !n.legato;
const close = (x: number, y: number) => Number.isFinite(x) && Math.abs(x - y) <= 1e-8;

function sameContact(n: StringNote, x: StringNote) {
  const validFinger =
    x.finger >= 0
      ? n.finger === x.finger
      : x.fret === 0
        ? n.finger === (x.dead ? 1 : -1)
        : Number.isInteger(n.finger) && n.finger >= 1 && n.finger <= 4;
  return (
    validFinger &&
    n.string === x.string &&
    n.fret === x.fret &&
    n.dead === x.dead &&
    n.tie === x.tie &&
    n.legato === x.legato &&
    n.hammer === x.hammer &&
    n.slide === x.slide &&
    n.into === x.into &&
    n.palm === x.palm &&
    n.vibrato === x.vibrato &&
    Array.isArray(n.bend) &&
    n.bend.length === x.bend.length &&
    n.bend.every(
      (p, i) => Array.isArray(p) && p.length === 2 && close(p[0], x.bend[i][0]) && close(p[1], x.bend[i][1]),
    )
  );
}

function validPick(frame: Chord, pick: number) {
  const attacks = frame.notes.filter(strikes);
  if (!attacks.length) return pick === 0;
  // Preserve the GP mark in the input. Only the performed direction of
  // a real palm-muted attack may override a written stroke.
  if (attacks.some(n => n.palm)) return pick === 1;
  return (pick === 1 || pick === -1) && (!frame.pick || pick === frame.pick);
}

export function assign(part: TabInput, plan: (json: string) => string): TabPart {
  const { kind, strings, frames } = part;
  const powerGrip = part.powerGrip && { ...part.powerGrip, tuning: part.tuning };
  const result = JSON.parse(
    plan(JSON.stringify({ kind, strings, frames, capo: part.capo, powerGrip })),
  ) as Pick<TabPart, 'frames' | 'warnings'>;
  if (
    !Array.isArray(result?.warnings) ||
    !result.warnings.every(w => typeof w === 'string') ||
    !Array.isArray(result.frames) ||
    result.frames.length !== frames.length ||
    result.frames.some((f, i) => {
      const x = frames[i];
      return (
        !f ||
        !close(f.time, x.time) ||
        !close(f.end, x.end) ||
        !close(f.beat, x.beat) ||
        !Number.isFinite(f.position) ||
        f.position < 1 ||
        f.position > 36 ||
        !validPick(x, f.pick) ||
        !Array.isArray(f.notes) ||
        f.notes.length !== x.notes.length ||
        f.notes.some((n, j) => !n || !sameContact(n, x.notes[j]))
      );
    })
  )
    throw Error('Fingering changed an authored contact or supplied an invalid plan.');
  return { ...part, frames: result.frames, warnings: result.warnings };
}
