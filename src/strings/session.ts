import type { Show, TabPart } from '../band/model';
import { msg } from '../i18n';
import {
  checkStringSize, performEdits, readStringPart, stringSource, type PlanFrets, type StringPart,
} from './part';

// Both editors start with the same immutable baselines, even when the HTML
// was built with corrections. A reset never depends on an imported file.
export async function stringSession(
  show: Pick<Show, 'parts' | 'wasm'>,
  plan: PlanFrets,
  fit: (index: number, part: TabPart) => void,
  documents: string[] = [],
) {
  const sources = await Promise.all(show.parts.map(p => stringSource(show, p)));
  const active = sources.map(s => s.original);

  function install(texts: string[]) {
    if (!texts.length || texts.length > sources.length)
      throw Error(msg('Select one file per track.', '트랙마다 파일 하나를 선택하세요.'));
    const indices = new Set<number>();
    const pending = texts.map(text => {
      const { index, document } = readStringPart(text, sources);
      if (indices.has(index))
        throw Error(msg('Two files target the same track.', '같은 트랙에 적용할 파일이 두 개입니다.'));
      indices.add(index);
      const part = performEdits(sources[index].base, document.edits, plan);
      return { index, document, part };
    });
    const applied: number[] = [];
    try {
      for (const { index, part } of pending) {
        fit(index, part);
        applied.push(index);
      }
    } catch (error) {
      for (const index of applied) fit(index, show.parts[index]);
      throw error;
    }
    for (const { index, part, document } of pending) {
      show.parts[index] = part;
      active[index] = document;
    }
    return [...indices];
  }

  if (documents.length) install(documents);
  const embedded = active.slice();
  const changed = (i: number) => JSON.stringify(active[i]) !== JSON.stringify(embedded[i]);
  return {
    sources, active, embedded, changed, install,
    apply: (document: StringPart) => install([JSON.stringify(document)])[0],
    overrides: () => active.flatMap((p, i) => changed(i) ? [JSON.stringify(p)] : []),
    async open(files: File[]) {
      if (files.length > sources.length)
        throw Error(msg('Select one file per track.', '트랙마다 파일 하나를 선택하세요.'));
      for (const f of files) checkStringSize(f.size);
      return install(await Promise.all(files.map(f => f.text())));
    },
  };
}
export type StringSession = Awaited<ReturnType<typeof stringSession>>;
