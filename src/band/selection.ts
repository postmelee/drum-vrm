import { compatible, chooseStrings } from './gear/catalog';
import { kitModels, type KitId } from './kits';
import type { Show } from './model';
import { saveCuts, type View, type Shot } from './director';

export function selectGear(show: Pick<Show, 'parts'>, params: URLSearchParams) {
  const strings = chooseStrings(show.parts, params.get('instruments'));
  const id = params.get('kit') ?? 'ludwig';
  const kit = kitModels.find(k => k.id === id)?.id ?? (id === 'original' ? 'original' : undefined);
  if (!kit) throw Error('Unknown drum model.');
  return { strings, kit: kit as KitId | 'original' };
}
export type GearSelection = ReturnType<typeof selectGear>;

// A model change reloads the standalone document to refit the arms, leads,
// and supporting hardware from rest. Carry only view indices and directions
// across the reload. The existing cut importer validates the restored edit.
// Both ends use the menu's view list. The optional audience inserts three
// camera angles ahead of the drums, changing all later indices.
export function shotCode(views: readonly View[], shots: Shot[]) {
  return shots
    .map(s => {
      const index = views.findIndex(x => x.lens === s.lens && x.player === s.player);
      if (index < 0) throw Error('Unsupported view');
      return String((index + 1) * s.side);
    })
    .join('.');
}

export function reapplyShots(code: string, show: Show, original: Shot[], views: readonly View[]) {
  const values = code.split('.');
  if (values.length !== original.length) throw Error('Invalid shot count.');
  return saveCuts(
    show,
    original.map((s, i) => {
      const n = Number(values[i]),
        view = views[Math.abs(n) - 1];
      if (!view) throw Error('Unknown shot.');
      return { ...s, ...view, side: Math.sign(n) };
    }),
  );
}

export function gearPicker(
  show: Show,
  names: string[],
  choice: GearSelection,
  tr: (a: string, b: string) => string,
  apply: (strings: string[], kit: string) => void,
) {
  const dialog = document.getElementById('gearDialog') as HTMLDialogElement;
  const pane = document.getElementById('gearFields')!;
  const original = { name: tr('Original', '기존 모델'), id: 'original', finish: '' };
  function field(
    label: string,
    selected: string,
    options: { name: string; finish: string; id: string }[],
    id: string,
  ) {
    const node = document.createElement('label');
    node.textContent = label;
    const menu = document.createElement('select');
    menu.id = id;
    for (const item of [...options, original]) menu.add(new Option(item.name, item.id));
    const finish = document.createElement('small');
    finish.id = id + 'Finish';
    menu.setAttribute('aria-describedby', finish.id);
    const showFinish = () => {
      finish.textContent = options.find(o => o.id === menu.value)?.finish ?? '';
      finish.hidden = !finish.textContent;
    };
    menu.addEventListener('change', showFinish);
    menu.value = selected;
    showFinish();
    node.append(menu, finish);
    pane.append(node);
    return menu;
  }
  const parts = show.parts.map((p, i) => field(names[i], choice.strings[i], compatible(p), 'instrument' + i));
  const kit = field(tr('Drums', '드럼'), choice.kit, [...kitModels], 'kitModel');
  dialog.onclose = () => {
    if (dialog.returnValue === 'apply') {
      const next = parts.map(s => s.value);
      if (choice.kit !== kit.value || next.some((v, i) => v !== choice.strings[i])) apply(next, kit.value);
    }
  };
  return () => {
    parts.forEach((menu, i) => (menu.value = choice.strings[i]));
    kit.value = choice.kit;
    for (const menu of [...parts, kit]) menu.dispatchEvent(new Event('change'));
    dialog.returnValue = 'cancel';
    dialog.showModal();
  };
}
