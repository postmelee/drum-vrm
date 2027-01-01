import { createElement, House } from 'lucide';
import { bindAttribute, msg } from '../i18n';
import './studio-home.css';

export const isStudioWeb = typeof document !== 'undefined' && document.documentElement.hasAttribute('data-studio-web');

export function addStudioHome(header: Element) {
  if (!isStudioWeb) return;
  const link = document.createElement('a');
  link.className = 'studio-home';
  const label = msg('Home', '홈');
  bindAttribute(link, 'title', label);
  bindAttribute(link, 'aria-label', label);
  bindAttribute(link, 'href', msg('../?lang=en', '../?lang=ko'));
  link.append(createElement(House, { width: 18, height: 18, 'stroke-width': 1.8, 'aria-hidden': 'true' }));
  header.prepend(link);
  return link;
}
