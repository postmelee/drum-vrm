import { toggleInspector } from './inspector';
import { msg } from '../i18n';
import type { NotificationFeedback } from '../notification-feedback';
import type { StringSession } from '../strings/session';

export function stringControls(
  parts: StringSession, names: string[], shell: HTMLElement, media: HTMLMediaElement,
  feedback: NotificationFeedback, tr: (a: string, b: string) => string, refresh: () => void,
  soloURL?: (index: number) => string,
) {
  const button = document.getElementById('stringPart') as HTMLButtonElement;
  const dialog = document.getElementById('stringsDialog') as HTMLDialogElement;
  const input = document.getElementById('stringFile') as HTMLInputElement;
  const rows = document.getElementById('stringRows')!;
  const mark = () => button.classList.toggle('selected', parts.active.some(p => p.edits.length));
  const show = () => {
    media.pause();
    rows.replaceChildren();
    parts.active.forEach((p, i) => {
      const row = document.createElement('div');
      const name = document.createElement('strong');
      const summary = document.createElement('span');
      name.textContent = names[i];
      summary.textContent = !p.edits.length ? tr('Original', '기본 연주') :
        (parts.changed(i) ? tr('Imported', '불러옴') : tr('Included', '포함됨')) +
        ' · ' + p.edits.length + tr(p.edits.length === 1 ? ' edit' : ' edits', '개 수정');
      row.append(name, summary);
      // A file opened at runtime lives in this tab. Only offer a matching
      // shortcut when the paired page contains the same revision.
      if (soloURL && !parts.changed(i)) {
        const link = document.createElement('a');
        link.href = soloURL(i);
        link.target = '_blank';
        link.rel = 'noopener';
        link.textContent = 'String Studio ↗';
        link.setAttribute('aria-label', names[i] + tr(' · Open in String Studio', ' · String Studio에서 열기'));
        row.append(link);
      }
      function action(label: string, embedded: boolean) {
        const node = document.createElement('button');
        node.textContent = label;
        node.setAttribute('aria-label', names[i] + ' · ' + label);
        node.onclick = () => void apply(() => parts.apply(embedded ? parts.embedded[i] : parts.sources[i].original), true);
        row.append(node);
      }
      if (p.edits.length) action(tr('Restore original', '기본 연주 복원'), false);
      if (parts.changed(i) && parts.embedded[i].edits.length) action(tr('Use included', '포함된 파트'), true);
      rows.append(row);
    });
    toggleInspector(dialog);
  };
  async function apply(work: () => unknown, reset = false) {
    if (shell.inert) return;
    media.pause();
    dialog.close();
    shell.inert = true;
    try {
      await feedback.run('project', msg('Fitting string parts', '기타·베이스 손 보정 중'),
        reset ? msg('String part restored', '파트를 복원했습니다') : msg('String parts loaded', '파트를 불러왔습니다'),
        { label: msg('String parts', '기타·베이스'), run: show }, async () => {
          await new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done())));
          await work();
        });
    } finally {
      shell.inert = false;
      mark();
      refresh();
      button.focus({ preventScroll: true });
    }
  }
  button.onclick = show;
  document.getElementById('chooseStrings')!.onclick = () => input.click();
  input.onchange = () => {
    const files = Array.from(input.files ?? []);
    input.value = '';
    if (files.length) void apply(() => parts.open(files));
  };
  mark();
  return mark;
}
