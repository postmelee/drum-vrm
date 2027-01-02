import { toggleInspector } from './inspector';
import { stageOrderCode, stageOrders } from './stage-order';
import { compatible, kitModels, type GearSelection } from './gear/catalog';
import type { Show } from './model';
import { saveCuts, type View, type Shot } from './director';

export { selectGear, type GearSelection } from './gear/catalog';

// URL cut codes predate both the fretboard close-ups and the tracking
// cameras. Keep the three original floor slots even for an empty room.
// Append the tracking shots after every grip so the old codes still fit.
function refitOrder(views: readonly View[]) {
  const tracking = (v: View) => v.lens === 'contact' || v.lens === 'dancer' || v.lens === 'rim';
  const codes: (View | undefined)[] = views.filter(v => v.lens !== 'grip' && !tracking(v));
  if (!views.some(v => v.lens === 'pit')) codes.push(undefined, undefined, undefined);
  return codes.concat(views.filter(v => v.lens === 'grip'), views.filter(tracking));
}

// A model change reloads the standalone document to refit the arms, leads,
// and supporting hardware from rest. Carry only view indices and directions
// across the reload. The existing cut importer validates the restored edit.
// Both ends use the menu's view list, including optional audience cameras.
export function shotCode(views: readonly View[], shots: Shot[]) {
  const codes = refitOrder(views);
  return shots
    .map(s => {
      const index = codes.findIndex(x => x?.lens === s.lens && x.player === s.player);
      if (index < 0) throw Error('Unsupported view');
      return String((index + 1) * s.side);
    })
    .join('.');
}

export function reapplyShots(code: string, show: Show, original: Shot[], views: readonly View[]) {
  const codes = refitOrder(views);
  const values = code.split('.');
  if (values.length !== original.length) throw Error('Invalid shot count.');
  return saveCuts(
    show,
    original.map((s, i) => {
      const n = Number(values[i]),
        view = codes[Math.abs(n) - 1];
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
  applyModels: (strings: string[], kit: string, order: string) => void,
  applyOrder: (order: string) => void,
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
  const options = stageOrders(show);
  const order = document.createElement('select');
  order.id = 'stageOrder';
  for (const indices of options) {
    const positions = indices.map(i => names[i] + (show.vocalPlayer === i ? tr(' + vocal', ' + 보컬') : ''));
    order.add(new Option(positions.join(' → '), stageOrderCode(indices)));
  }
  if (options.length > 1) {
    const label = document.createElement('label');
    label.textContent = tr('Stage order · audience left to right', '무대 배치 · 객석에서 본 왼쪽부터');
    label.append(order);
    pane.append(label);
  }
  const parts = show.parts.map((p, i) => field(names[i], choice.strings[i], compatible(p), 'instrument' + i));
  const kit = field(tr('Drums', '드럼'), choice.kit, [...kitModels], 'kitModel');
  let initialOrder: string;
  dialog.onclose = () => {
    if (dialog.returnValue === 'apply') {
      const next = parts.map(s => s.value);
      if (choice.kit !== kit.value || next.some((v, i) => v !== choice.strings[i]))
        applyModels(next, kit.value, order.value);
      else if (order.value !== initialOrder) applyOrder(order.value);
    }
  };
  return (current: string) => {
    order.value = initialOrder = current;
    parts.forEach((menu, i) => (menu.value = choice.strings[i]));
    kit.value = choice.kit;
    for (const menu of [...parts, kit]) menu.dispatchEvent(new Event('change'));
    dialog.returnValue = 'cancel';
    toggleInspector(dialog);
  };
}
