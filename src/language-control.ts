import { getLocale, isLocale, localizedUrl, msg, onLocaleChange, setLocale } from './i18n';

export function languageControl(id: 'language' | 'landing-language') {
  return `<label class="language-control">
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="10"/><ellipse cx="12" cy="12" rx="4.5" ry="10"/><path d="M2 12h20"/></svg>
    <span aria-hidden="true" data-no-localize></span>
    <select id="${id}" aria-label="${msg('Language', '언어')}">
      <option value="en" lang="en">English</option>
      <option value="ko" lang="ko">한국어</option>
      <option value="ja" lang="ja">日本語</option>
    </select>
  </label>`;
}

export function mountLanguageControl(root: HTMLElement) {
  const select = root.querySelector<HTMLSelectElement>('.language-control select')!;
  const label = select.previousElementSibling!;
  const links = root.querySelectorAll<HTMLAnchorElement>('a[href^="?"][href*="lang="], a[data-studio-link]');
  const update = () => {
    select.value = getLocale();
    label.textContent = root.id === 'landing' ? select.selectedOptions[0].text : select.value.toUpperCase();
    for (const link of links) link.href = localizedUrl(link.href, getLocale());
  };
  select.onchange = () => { if (isLocale(select.value)) setLocale(select.value); };
  update();
  return onLocaleChange(update);
}
