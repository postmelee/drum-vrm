import type { TabPart } from '../model';

export const stringModels = [
  {
    id: 'tl62b',
    name: 'Fender Japan TL62B-75TX',
    finish: 'Candy Apple Red',
    kind: 'guitar',
    scale: 0.648,
    strings: 6,
    frets: 21,
  },
  {
    id: 'jazzmaster',
    name: 'Fender Jazzmaster',
    finish: '3-Color Sunburst',
    kind: 'guitar',
    scale: 0.648,
    strings: 6,
    frets: 21,
  },
  {
    id: '4001',
    name: 'Rickenbacker 4001',
    finish: 'Jetglo',
    kind: 'bass',
    scale: 0.845,
    strings: 4,
    frets: 20,
  },
] as const;
export type ModelId = (typeof stringModels)[number]['id'];
export type InstrumentId = ModelId | 'original';

export function highestFret(part: TabPart) {
  return part.frames.reduce((n, f) => Math.max(n, ...f.notes.map(s => s.fret + part.capo)), part.capo);
}
export function compatible(part: TabPart) {
  const max = highestFret(part);
  return stringModels.filter(m => m.kind === part.kind && m.strings === part.strings && m.frets >= max);
}

export function chooseStrings(parts: TabPart[], input?: string | null): InstrumentId[] {
  const requested = input?.split(',');
  if (requested && requested.length !== parts.length) throw Error('Set one instrument per string part.');
  let guitar = 0;
  return parts.map((part, i) => {
    const options = compatible(part);
    const slot = part.kind === 'bass' ? 0 : guitar++ % 2;
    const value = requested?.[i];
    if (value === undefined || value === 'auto') return options[slot]?.id ?? 'original';
    if (value === 'original') return value;
    const selected = options.find(m => m.id === value);
    if (!selected) throw Error('Incompatible instrument for part ' + (i + 1) + '.');
    return selected.id;
  });
}
