import { bindText, msg } from '../i18n';
import type { NotificationFeedback } from '../notification-feedback';
import type { Show } from '../band/model';
import { ink } from '../band/tab';
import { finder } from './finder';
import { changeGrip, history, restoreGrip, type Change } from './edit';
import { canPick, canStop, powerDyad, type GripEdit } from './part';
import type { StringStage } from './stage';
import { button, el, press, select, title } from './ui';

export function gripEditor(
  show: Show, stage: StringStage, feedback: NotificationFeedback, pause: () => void,
  go: (frame: number) => void, timestamp: (t: number) => string, mark: (frames: number[]) => void,
) {
  const { session } = stage;
  const stacks = session.active.map(doc => history(doc.edits));
  let index = -1, frame = -1;
  const draft = new Map<number, number>();
  function pending() {
    const on = draft.size > 0;
    el('pending').hidden = !on;
    for (const node of document.querySelectorAll<HTMLElement>(
      '.transport, #history .row, #player, #load, #save, #previous, #next, #locate, #restore, .direction, #power',
    )) node.inert = on;
  }
  function badges() {
    const stack = stacks[index];
    const edits = stack.edits;
    const current = edits.some(e => e.frame === frame);
    const changed = el('edited');
    changed.hidden = !stack.dirty;
    bindText(changed, msg('Unsaved', '저장 안 됨'));
    for (const [i, option] of Array.from(select('player').options).entries()) {
      const text = show.parts[i].name;
      option.textContent = (stacks[i].dirty ? '• ' : '') + text;
    }
    el('number').classList.toggle('edited', current);
    button('restore').disabled = !current;
    button('undo').disabled = !stack.undo;
    button('redo').disabled = !stack.redo;
    button('priorEdit').disabled = !edits.some(e => e.frame < frame);
    button('nextEdit').disabled = !edits.some(e => e.frame > frame);
    bindText(el('count'), msg('{0} edited', '{0}개 수정', edits.length));
    mark(edits.map(e => e.frame));
  }

  function apply(edits?: GripEdit[]) {
    if (!edits) return;
    pause();
    try {
      session.apply({ ...session.sources[index].original, edits });
      stacks[index].accept(edits);
      draft.clear();
      pending();
      const target = frame;
      frame = -1;
      go(target);
    } catch (e) {
      feedback.fail(e instanceof Error ? e.message : String(e));
    }
  }
  function edit(change: Change) {
    apply(changeGrip(session.sources[index].base, stacks[index].edits, frame, change));
  }
  function rows() {
    const part = show.parts[index];
    const f = part.frames[frame];
    const list = el('fingers');
    const focus = document.activeElement?.id;
    list.replaceChildren();
    const digits = [msg('Index', '검지'), msg('Middle', '중지'), msg('Ring', '약지'), msg('Pinky', '새끼')];
    for (const n of [...f.notes].sort((a, b) => b.string - a.string)) {
      const course = part.strings - n.string + 1;
      const row = document.createElement('div');
      row.className = 'fretting';
      const number = document.createElement('span'), fret = document.createElement('b');
      number.textContent = String(course);
      fret.textContent = n.dead ? '×' : String(n.fret);
      row.append(number, fret);
      const group = document.createElement('div');
      if (canStop(n)) {
        for (let k = 1; k <= 4; k++) {
          const b = document.createElement('button');
          b.id = 's' + course + 'f' + k;
          b.textContent = String(k);
          b.style.setProperty('--finger', ink[k]);
          title(b, msg('String {0} · {1}', '{0}번 줄 · {1}', course, digits[k - 1]));
          b.setAttribute('aria-pressed', String(k === n.finger));
          b.onclick = () => {
            pause();
            if (k === n.finger) draft.delete(n.string);
            else draft.set(n.string, k);
            for (const btn of group.querySelectorAll('button')) btn.setAttribute('aria-pressed', String(btn === b));
            row.classList.toggle('modified', draft.has(n.string));
            pending();
          };
          group.append(b);
        }
      } else {
        group.className = 'unfingered';
        bindText(group, n.dead ? msg('Muted', '뮤트') : n.finger === 0 ? msg('Thumb', '엄지') : msg('Open', '개방현'));
      }
      row.append(group);
      list.append(row);
    }
    if (focus) document.getElementById(focus)?.focus({ preventScroll: true });
    const dyad = powerDyad(part, f);
    el('power').hidden = !dyad;
    for (const [id, digit] of [['ring', 3], ['little', 4]] as const) {
      press(id, !!dyad && dyad[0].finger === 1 && dyad[1].finger === digit);
      button(id).onclick = () => dyad && edit({ fingers: [[dyad[0].string, 1], [dyad[1].string, digit]] });
    }
  }

  function update(track: number, at: number) {
    const changed = index !== track;
    const position = Math.max(0, at);
    const part = show.parts[track];
    button('previous').disabled = at <= 0;
    button('next').disabled = at >= part.frames.length - 1;
    if (!changed && frame === position) return;
    index = track;
    frame = position;
    const f = part.frames[frame];
    el('number').textContent = (frame + 1) + ' / ' + part.frames.length;
    press('down', f.pick > 0);
    press('up', f.pick < 0);
    button('down').disabled = button('up').disabled = !canPick(f);
    bindText(el('technique'), !f.pick ? msg('No attack', '피킹 없음') :
      !canPick(f) ? msg('Palm mute', '팜 뮤트') : '');
    if (changed) {
      const mm = (value: number) => (value * 1000).toFixed(1);
      const rig = stage.active!.player.rig;
      const span = part.powerGrip;
      const analysis = el('analysis');
      analysis.replaceChildren();
      for (const label of [
        msg('Wrist to middle knuckle {0} mm', '왼손목~중지 첫마디 {0} mm', mm(rig.handLength)),
        ...(span ? [
          msg('Index to ring {0} mm', '검지~약지 {0} mm', mm(span.ring)),
          msg('Index to pinky {0} mm', '검지~새끼 {0} mm', mm(span.little)),
        ] : []),
      ]) {
        const row = document.createElement('div');
        bindText(row, label);
        analysis.append(row);
      }
    }
    rows();
    badges();
  }

  button('locate').onclick = () => {
    pause();
    finder(show.parts[index], stacks[index].edits, frame, timestamp, go);
  };
  button('up').onclick = () => edit({ pick: -1 });
  button('down').onclick = () => edit({ pick: 1 });
  button('apply').onclick = () => edit({ fingers: [...draft] });
  button('cancel').onclick = () => {
    draft.clear();
    pending();
    rows();
  };
  button('restore').onclick = () => apply(restoreGrip(session.sources[index].base, stacks[index].edits, frame));
  button('undo').onclick = () => apply(stacks[index].undo);
  button('redo').onclick = () => apply(stacks[index].redo);
  button('priorEdit').onclick = () => go(stacks[index].edits.filter(e => e.frame < frame).at(-1)!.frame);
  button('nextEdit').onclick = () => go(stacks[index].edits.find(e => e.frame > frame)!.frame);

  return {
    update,
    loaded(i: number) {
      const stack = stacks[i];
      stack.accept(session.active[i].edits);
      stack.markSaved();
      frame = -1;
    },
    saved() {
      stacks[index].markSaved();
      badges();
    },
    get dirty() { return draft.size || stacks.some(s => s.dirty); },
    get pending() { return !!draft.size; },
  };
}
