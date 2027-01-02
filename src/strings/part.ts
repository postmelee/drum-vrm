import { assign } from '../band/assignment';
import type { HandFrame, Show, StringNote, TabPart } from '../band/model';
import { msg } from '../i18n';
import { textDigest } from '../performance-source';

export interface GripEdit {
  frame: number;
  pick?: number;
  /** Course numbers follow the score. String 1 is the thickest. */
  fingers?: [number, number][];
}
export interface StringPart {
  format: 'stringpart';
  version: 1;
  track: number;
  kind: TabPart['kind'];
  source: string;
  edits: GripEdit[];
}
export type PlanFrets = (json: string) => string;
export type PreparedString = { base: TabPart; original: StringPart };

export async function stringSource(show: Pick<Show, 'wasm'>, base: TabPart): Promise<PreparedString> {
  const { track, kind, tuning, strings, capo, powerGrip, frames } = base;
  // Playback order and finger choices are part of the identity. Stage slots,
  // the recording map, track labels and the drum part remain independent.
  const source = await textDigest(JSON.stringify([
    show.wasm, track, kind, strings, tuning, capo, powerGrip && [powerGrip.ring, powerGrip.little],
    frames.map(f => [
      f.time, f.end, f.beat, f.pick, f.position,
      f.notes.map(n => [n.string, n.fret, n.finger, n.dead, n.tie, n.legato, n.slide, n.hammer,
        n.palm, n.bend, n.vibrato, n.into]),
    ]),
  ]));
  return { base, original: { format: 'stringpart', version: 1, track, kind, source, edits: [] } };
}

export function checkStringSize(bytes: number) {
  if (!Number.isSafeInteger(bytes) || bytes <= 0 || bytes > 2 * 1024 * 1024)
    throw Error(msg('Choose a string part of up to 2 MiB.', '2 MiB 이하의 기타·베이스 파트를 선택하세요.'));
}

export function canPick(frame: HandFrame) {
  return !!frame.pick && !frame.notes.some(n => n.palm && !n.legato && !n.tie);
}

export function canStop(n: StringNote) {
  return n.fret > 0 && n.finger > 0;
}

export function powerDyad(part: TabPart, frame: HandFrame) {
  if (part.kind !== 'guitar' || frame.notes.length !== 2) return;
  const [a, b] = [...frame.notes].sort((u, v) => u.string - v.string);
  if (b.string !== a.string + 1 || b.fret !== a.fret + 2 ||
      part.tuning[b.string - 1] - part.tuning[a.string - 1] !== 5 ||
      frame.notes.some(n => !canStop(n) || n.dead || n.tie || n.slide || n.into ||
        n.legato || n.hammer || n.bend.length || n.vibrato)) return;
  return [a, b] as const;
}

function invalid(): never {
  throw Error(msg('Invalid string part. Export it again in String Studio.',
    '기타·베이스 파트가 유효하지 않습니다. String Studio에서 다시 저장하세요.'));
}
function fields(o: unknown, keys: string[]): o is Record<string, unknown> {
  return !!o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).every(k => keys.includes(k));
}

export function readStringPart(json: string, sources: PreparedString[]) {
  checkStringSize(new TextEncoder().encode(json).length);
  let doc: unknown;
  try { doc = JSON.parse(json); } catch { invalid(); }
  if (!fields(doc, ['format', 'version', 'track', 'kind', 'source', 'edits']) ||
      doc.format !== 'stringpart' || doc.version !== 1 || !Array.isArray(doc.edits)) invalid();
  const { track, kind, source } = doc;
  const index = sources.findIndex(({ original: p }) => track === p.track && kind === p.kind && source === p.source);
  if (index < 0)
    throw Error(msg('Choose a part from the same prepared TAB track and engine.',
      '같은 타브 트랙과 엔진으로 준비한 파트를 선택하세요.'));
  const { original, base } = sources[index];
  return { index, document: { ...original, edits: checkEdits(base, doc.edits) } };
}

// Validate the entire file before touching a rig or replacing the active TAB.
function checkEdits(part: TabPart, edits: unknown[]): GripEdit[] {
  let previous = -1;
  if (edits.length > part.frames.length) invalid();
  return edits.map(e => {
    if (!fields(e, ['frame', 'pick', 'fingers'])) invalid();
    const { frame, pick, fingers } = e;
    if (typeof frame !== 'number' || !Number.isInteger(frame) || frame <= previous ||
        frame >= part.frames.length) invalid();
    previous = frame;
    const f = part.frames[frame];
    const result: GripEdit = { frame };
    if (pick !== undefined) {
      if ((pick !== 1 && pick !== -1) || !canPick(f) || f.pick === pick) invalid();
      result.pick = pick;
    }
    if (fingers !== undefined) {
      if (!Array.isArray(fingers) || !fingers.length || fingers.length > f.notes.length) invalid();
      const used = new Set<number>();
      result.fingers = fingers.map(pair => {
        if (!Array.isArray(pair) || pair.length !== 2) invalid();
        const [string, finger] = pair;
        const note = f.notes.find(n => n.string === string);
        if (!note || !canStop(note) || used.has(string) || !Number.isInteger(finger) ||
            finger < 1 || finger > 4 || note.finger === finger) invalid();
        used.add(string);
        return [string, finger];
      });
      result.fingers.sort((a, b) => a[0] - b[0]);
    }
    if (!result.pick && !result.fingers) invalid();
    return result;
  });
}

function conflict(index: number): never {
  throw Error(msg('Check finger order, barres and linked notes at grip {0}.',
    '{0}번 운지의 손가락 순서, 바레, 연결음을 확인하세요.', index + 1));
}

export function linked(a: StringNote, b: StringNote) {
  return canStop(a) && canStop(b) && (b.tie || a.slide === 1 || a.slide === 2);
}

function checkLinks(base: TabPart, frames: HandFrame[]) {
  const previous = new Map<number, { note: StringNote; changed: boolean }>();
  for (const [i, f] of frames.entries()) {
    for (const [j, n] of f.notes.entries()) {
      const changed = n.finger !== base.frames[i].notes[j].finger;
      const prior = previous.get(n.string);
      if (prior && (changed || prior.changed)) {
        const a = prior.note;
        if (linked(a, n) && a.finger !== n.finger) conflict(i);
        if (a.hammer && n.legato && canStop(a) && canStop(n) &&
            Math.sign(a.fret - n.fret) !== Math.sign(a.finger - n.finger)) conflict(i);
      }
      previous.set(n.string, { note: n, changed });
      if (changed && f.notes.some(b => canStop(b) && (b.fret - n.fret) * (b.finger - n.finger) < 0)) conflict(i);
    }
  }
}

export function performEdits(base: TabPart, edits: GripEdit[], plan: PlanFrets): TabPart {
  if (!edits.length) return base;
  const frames = base.frames.slice();
  let left = false;
  for (const { frame, pick, fingers } of checkEdits(base, edits)) {
    const f = frames[frame];
    const changes = new Map(fingers);
    const notes = fingers ? f.notes.map(n => changes.has(n.string)
      ? { ...n, finger: changes.get(n.string)! } : n) : f.notes;
    frames[frame] = { ...f, pick: pick ?? f.pick, notes };
    if (fingers) left = true;
  }
  // A direction change does not require a new left-hand search. Otherwise
  // ask fret-engine to verify simultaneous contacts and recompute the
  // hand position with every unaffected digit held at its prepared value.
  if (!left) return { ...base, frames };
  checkLinks(base, frames);
  let result: TabPart;
  try {
    result = assign({ ...base, frames }, plan);
  } catch (error) {
    const row = /No compatible fingers for chord at frame (\d+)/.exec(String(error));
    if (row) conflict(Number(row[1]));
    throw error;
  }
  // Keep the authored times and bend data bit-for-bit, including after
  // a round trip through a different floating-point JSON parser.
  return {
    ...base,
    frames: frames.map((f, i) => ({ ...f, position: result.frames[i].position })),
    warnings: [...new Set([...base.warnings, ...result.warnings])],
  };
}
