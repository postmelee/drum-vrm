import { createElement, Globe, Moon, Sun, Volume2, VolumeX } from 'lucide';
import { bindAttribute, bindText, msg } from '../i18n';
import { applyTheme, preferredTheme, type Theme } from '../studio-theme';
import './studio-home.css';

export const isStudioWeb = typeof document !== 'undefined' && document.documentElement.hasAttribute('data-studio-web');

const symbol = (glyph: Parameters<typeof createElement>[0]) =>
  createElement(glyph, { width: 16, height: 16, 'stroke-width': 1.8, 'aria-hidden': 'true' });

/** The standalone documents have no site or external asset dependencies. */
export function mountStudioHeader(header: HTMLElement, kind: 'strings' | 'band' | 'gallery', title: string) {
  const root = document.documentElement;
  root.dataset.studio = kind;
  const project = header.querySelector<HTMLElement>('.studio-project')!;
  let home: HTMLAnchorElement | undefined;
  if (isStudioWeb) {
    home = document.createElement('a');
    home.className = 'studio-home';
    const label = msg('Home', '홈');
    bindAttribute(home, 'title', label);
    bindAttribute(home, 'aria-label', label);
    bindAttribute(home, 'href', msg('../?lang=en', '../?lang=ko'));
    const logo = new Image(27, 27);
    logo.src = '../icons/headphones.png';
    logo.alt = '';
    home.append(logo);
    project.append(home);
  }
  const name = document.createElement('h1');
  if (kind === 'gallery') bindText(name, msg('Instrument Gallery', '악기 갤러리'));
  else name.textContent = kind === 'band' ? 'Band Studio' : 'String Studio';
  project.append(name);
  if (title) {
    const song = document.createElement('span');
    song.dir = 'auto';
    song.textContent = song.title = title;
    project.append(song);
  }
  const lang = header.querySelector('#lang')!;
  lang.prepend(symbol(Globe));
  const toggle = document.createElement('button');
  toggle.id = 'theme';
  lang.before(toggle);
  const showTheme = (theme: Theme) => {
    root.dataset.theme = theme;
    const light = theme === 'light';
    toggle.replaceChildren(symbol(light ? Moon : Sun));
    const label = light ? msg('Switch to dark mode', '다크 모드로 전환') : msg('Switch to light mode', '라이트 모드로 전환');
    bindAttribute(toggle, 'title', label);
    bindAttribute(toggle, 'aria-label', label);
    document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.setAttribute('content', light ? '#f5f5f5' : '#141414');
  };
  toggle.onclick = () => {
    const next = root.dataset.theme === 'light' ? 'dark' : 'light';
    applyTheme(next);
    showTheme(next);
  };
  showTheme(preferredTheme());
  return home;
}

/** Both players use the same native volume scale, including after unmuting. */
export function mountStudioSound(media: HTMLMediaElement) {
  const mute = document.querySelector<HTMLButtonElement>('.studio-transport #mute')!;
  const volume = document.querySelector<HTMLInputElement>('.studio-transport #volume')!;
  bindAttribute(volume, 'aria-label', msg('Volume', '음량'));
  function update() {
    mute.replaceChildren(symbol(media.muted ? VolumeX : Volume2));
    const label = media.muted ? msg('Unmute recording', '원곡 소리 켜기') : msg('Mute recording', '원곡 소리 끄기');
    bindAttribute(mute, 'aria-label', label);
    bindAttribute(mute, 'title', label);
  }
  volume.oninput = () => {
    media.volume = volume.valueAsNumber;
    media.muted = !media.volume;
    update();
  };
  mute.onclick = () => {
    media.muted = !media.muted;
    if (!media.muted && !media.volume) {
      media.volume = 1;
      volume.value = '1';
    }
    update();
  };
  media.volume = volume.valueAsNumber;
  update();
}
