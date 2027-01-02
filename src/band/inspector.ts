import { createElement, X } from 'lucide';
import { msg, translate } from '../i18n';

/** Use a single modeless side panel. Keep the native dialog form submission
 * for gear changes, so dismissing or switching tools never applies a draft. */
export function toggleInspector(panel: HTMLDialogElement) {
  const active = document.querySelector<HTMLDialogElement>('.workspace dialog[open]');
  active?.close('cancel');
  if (active === panel) return;
  panel.show();
  panel.scrollTop = 0;
  document.querySelector(`.studio-rail [aria-controls="${panel.id}"]`)!.setAttribute('aria-expanded', 'true');
}

export function setupInspectors(rail: HTMLElement) {
  for (const tool of rail.querySelectorAll<HTMLButtonElement>('button[aria-controls]')) {
    const panel = document.getElementById(tool.getAttribute('aria-controls')!) as HTMLDialogElement;
    const heading = panel.querySelector('h2')!;
    heading.id ||= panel.id + 'Title';
    panel.setAttribute('aria-labelledby', heading.id);
    tool.setAttribute('aria-expanded', 'false');
    const close = document.createElement('button');
    close.type = 'button';
    close.title = translate(msg('Close panel', '패널 닫기'));
    close.setAttribute('aria-label', close.title);
    close.append(createElement(X, { width: 16, height: 16, 'aria-hidden': 'true' }));
    const row = document.createElement('div');
    row.className = 'panel-heading';
    heading.before(row);
    row.append(heading, close);
    close.onclick = () => {
      panel.close('cancel');
      tool.focus({ preventScroll: true });
    };
    panel.addEventListener('close', () => tool.setAttribute('aria-expanded', String(panel.open)));
  }
}
