// Shared by the offline builder (Node) and the studio. Keep this free of scene imports.
import type { Show, TabPart } from '../model';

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

export const kitModels = [
  { id: 'ludwig', name: 'Ludwig Classic Maple', finish: 'Black Oyster Pearl' },
  { id: 'gretsch', name: 'Gretsch USA Custom', finish: 'Satin Burnt Orange' },
  { id: 'tama', name: 'TAMA Starclassic Walnut/Birch', finish: 'Lacquer Ocean Blue Ripple' },
  { id: 'yamaha', name: 'Yamaha Recording Custom', finish: 'Solid Black' },
  { id: 'dw', name: 'DW Collector’s Series', finish: 'Broken Glass' },
  { id: 'pearl', name: 'Pearl Crystal Beat', finish: 'Tangerine Glass' },
] as const;
export type KitId = (typeof kitModels)[number]['id'];

// Stable even when the display order changes or another model is added.
export const gearDefaults = {
  guitar: ['tl62b', 'jazzmaster'],
  bass: ['4001'],
  kit: 'ludwig',
} as const satisfies { guitar: readonly ModelId[]; bass: readonly ModelId[]; kit: KitId };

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
  const next = { guitar: 0, bass: 0 };
  return parts.map((part, i) => {
    const options = compatible(part);
    const order = gearDefaults[part.kind];
    const preferred = order[next[part.kind]++ % order.length];
    const value = requested?.[i];
    if (value === undefined || value === 'auto')
      return options.find(m => m.id === preferred)?.id ?? options[0]?.id ?? 'original';
    if (value === 'original') return value;
    const selected = options.find(m => m.id === value);
    if (!selected) throw Error('Incompatible instrument for part ' + (i + 1) + '.');
    return selected.id;
  });
}

export function selectGear(show: Pick<Show, 'parts'>, params: URLSearchParams) {
  const strings = chooseStrings(show.parts, params.get('instruments'));
  const id = params.get('kit') ?? gearDefaults.kit;
  const kit = kitModels.find(k => k.id === id)?.id ?? (id === 'original' ? 'original' : undefined);
  if (!kit) throw Error('Unknown drum model.');
  return { strings, kit: kit as KitId | 'original' };
}
export type GearSelection = ReturnType<typeof selectGear>;

// Explicit URL / renderer values override only their own field.
export function applyGearDefaults(params: URLSearchParams, gear: GearSelection) {
  if (!params.has('kit')) params.set('kit', gear.kit);
  if (!params.has('instruments')) params.set('instruments', gear.strings.join(','));
}
