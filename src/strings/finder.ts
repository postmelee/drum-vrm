import { msg, translate } from '../i18n';
import type { TabPart } from '../band/model';
import type { GripEdit } from './part';
import { canPick, powerDyad } from './part';
import { button, el, input, select } from './ui';

export function finder(
  part: TabPart, edits: GripEdit[], current: number,
  timestamp: (time: number) => string, go: (i: number) => void,
) {
  const dialog = el<HTMLDialogElement>('finder');
  const ordinal = input('ordinal'), filter = select('tech'), list = select('matches');
  const { frames } = part;
  const indices = frames.map((_, i) => i);
  const groups = [
    { name: msg('All grips', '모든 운지'), indices },
    { name: msg('Power chords', '파워 코드'), indices: indices.filter(i => powerDyad(part, frames[i])) },
    { name: msg('Palm mutes', '팜 뮤트'), indices: indices.filter(i => frames[i].pick && !canPick(frames[i])) },
    { name: msg('Legato and ties', '레가토·붙임줄'), indices: indices.filter(i => !frames[i].pick) },
    { name: msg('Edited grips', '수정한 운지'), indices: edits.map(e => e.frame) },
  ];
  const previous = Number(filter.value);
  filter.replaceChildren(...groups.map(({ name, indices }, i) => {
    const option = new Option(translate(name) + ' · ' + indices.length, String(i));
    option.disabled = !indices.length;
    return option;
  }));
  filter.selectedIndex = groups[previous]?.indices.length ? previous : 0;
  function matches() {
    const { indices } = groups[filter.selectedIndex];
    list.replaceChildren(...indices.map(i => {
      const f = frames[i];
      const digits = f.notes.filter(n => n.finger > 0).map(n => n.finger).sort().join('+');
      const pick = f.pick > 0 ? '↓' : f.pick < 0 ? '↑' : '⌒';
      return new Option('#' + (i + 1) + '   ' + timestamp(f.time) + '    ' + pick + '  ' + digits, String(i));
    }));
    list.value = String(indices.find(i => i >= current) ?? indices.at(-1));
    list.selectedOptions[0]?.scrollIntoView({ block: 'nearest' });
  }
  function accept(i: number) {
    dialog.close();
    go(i);
  }
  filter.onchange = matches;
  list.ondblclick = () => accept(Number(list.value));
  list.onkeydown = e => { if (e.key === 'Enter') accept(Number(list.value)); };
  button('choose').onclick = e => { e.preventDefault(); accept(Number(list.value)); };
  ordinal.max = String(frames.length);
  ordinal.value = String(current + 1);
  el('findForm').onsubmit = e => { e.preventDefault(); accept(ordinal.valueAsNumber - 1); };
  dialog.showModal();
  matches();
  ordinal.select();
}
