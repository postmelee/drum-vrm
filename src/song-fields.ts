import { CircleHelp, FileMusic, Headphones, Link2, X, type IconNode } from 'lucide';
import { msg } from './i18n';

const icon = (node: IconNode, size = 18) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${node
    .map(([tag, attrs]) => `<${tag}${Object.entries(attrs).filter(([, v]) => v !== undefined).map(([k, v]) => ` ${k}="${String(v).replaceAll('"', '&quot;')}"`).join('')}/>`)
    .join('')}</svg>`;

export const songFields = (prefix:string) => `
    <div class="choices" role="group" aria-label="${msg('Choose a link type', '링크 종류 선택')}">
      <button type="button" id="${prefix}youtube" aria-pressed="true"><svg width="20" height="16" viewBox="0 0 20 16" aria-hidden="true"><rect y="1" width="20" height="14" rx="4" fill="#f13336"/><path d="M8 5L14 8L8 11Z" fill="#fff"/></svg>YouTube</button>
      <button type="button" id="${prefix}songsterr" aria-pressed="false">${icon(Headphones)}Songsterr</button>
    </div>
    <div class="link-box">
      ${icon(Link2,20)}
      <input id="${prefix}song-link" type="url" inputmode="url" dir="ltr" required autocomplete="off" aria-label="${msg('YouTube or Songsterr link','YouTube 또는 Songsterr 링크')}">
      <button id="${prefix}go" class="solid song-next" type="submit"></button>
    </div>
`;

export const songActions = (studio:boolean) => `
  <div class="song-actions">
    <button type="button" class="song-help" aria-haspopup="dialog">${icon(CircleHelp,17)} ${msg('How to play','사용 방법')}</button>
    <button type="button" id="${studio?'link-midi':'local-midi'}">${icon(FileMusic,17)} ${msg('Open MIDI','MIDI 파일 열기')}</button>
  </div>`;

export const helpClose = () => `<button class="help-close" type="button" aria-label="${msg('Close','닫기')}">${icon(X,20)}</button>`;
