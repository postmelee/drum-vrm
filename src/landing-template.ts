import { languageControl } from './language-control';
import { guideVideo } from './guide-video';
import { songFields, songActions, helpClose } from './song-fields';
import { songStartMarkup } from './song-start';
import { ArrowRight, ArrowUpRight, BookOpen, CircleHelp, ChevronDown, Heart,
  House, Import, Pause, Play, RotateCcw, Volume2, VolumeX, ZoomIn, ZoomOut, createElement, type IconNode } from 'lucide';
import { getLocale, msg } from './i18n';
import { version } from '../package.json';
import coffeeIcon from './landing-assets/buy-me-a-coffee.png';
import fairyIcon from './landing-assets/fairy.png';
import brandSources from './landing-assets/brand-sources.txt?url&no-inline';
import fontLicense from './landing-assets/Geist-LICENSE.txt?url';

const appIcon = import.meta.env.BASE_URL + 'icons/headphones.png';
export const icon = (node: IconNode, size = 18) => createElement(node, {
  width: size, height: size, 'stroke-width': 1.65, 'aria-hidden': 'true',
}).outerHTML;
export const transportIcons = { Play, Pause, Volume2, VolumeX };
const repository = 'https://github.com/postmelee/drum-vrm';
const github = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M12 1a11 11 0 0 0-3.48 21.44c.55.1.75-.24.75-.53v-2.05c-3.06.66-3.71-1.3-3.71-1.3-.5-1.27-1.22-1.61-1.22-1.61-1-.68.08-.67.08-.67 1.1.08 1.68 1.13 1.68 1.13.98 1.68 2.57 1.2 3.2.92.1-.7.38-1.2.7-1.47-2.44-.28-5.01-1.22-5.01-5.44 0-1.2.43-2.18 1.13-2.95-.12-.28-.49-1.4.11-2.91 0 0 .93-.3 3.03 1.13a10.6 10.6 0 0 1 5.5 0c2.1-1.43 3.02-1.13 3.02-1.13.6 1.51.23 2.63.11 2.91.71.77 1.13 1.75 1.13 2.95 0 4.23-2.57 5.16-5.02 5.43.4.34.75 1.01.75 2.04v3.02c0 .29.2.64.76.53A11 11 0 0 0 12 1Z"/></svg>';
const brandIcon = (src: string) => `<img src="${src}" width="18" height="18" alt="">`;
const instagram = 'https://www.instagram.com/drum.vrm/';
const socials = [
  { name: 'Instagram', url: instagram, label: msg('Watch performances', '연주 영상 보기') },
  { name: 'X', url: 'https://x.com/drum_vrm', label: msg('Development updates', '개발 소식 보기') },
];
const socialLinks = `<div class="socials">
  ${socials.map(({ name, url, label }) => `<a href="${url}" target="_blank" rel="noreferrer" aria-label="${name}">
    <i aria-hidden="true"></i><span>${label}</span>
  </a>`).join('')}
</div>`;
const community = [
  { name: 'Discord', url: 'https://discord.gg/Gm77T4MU3d', glyph: '<span class="discord-logo" aria-hidden="true"></span>',
    description: msg('Help and bug reports', '사용 질문과 버그 제보') },
];
const sponsors = [
  { name: 'GitHub Sponsors', glyph: github, url: 'https://github.com/sponsors/postmelee' },
  { name: 'Buy Me a Coffee', glyph: brandIcon(coffeeIcon), url: 'https://buymeacoffee.com/postmelee' },
  { name: 'Fairy', glyph: brandIcon(fairyIcon), url: 'https://fairy.hada.io/@drum-vrm#support' },
];
const navigation = `
  <a href="#home" aria-current="location">${icon(House,16)}<span>${msg('Home','홈')}</span></a>
  <a href="#guide">${icon(BookOpen,16)}<span>${msg('Guide','가이드')}</span></a>
  <a href="#import">${icon(Import,16)}<span>${msg('Import','곡 불러오기')}</span></a>
  <a href="#faq">${icon(CircleHelp,16)}<span>FAQ</span></a>`;
const studioLabel = msg('Open studio', '스튜디오 열기');
const actions = `<div class="actions">
  <button class="enter solid"><span>${studioLabel}</span><small>v${version}</small></button>
  <a class="secondary" href="#guide">${msg('Read the guide','가이드 보기')}</a>
</div>`;
const demoPage = new URLSearchParams(location.search).get('demo') === '1';
const localSong = import.meta.env.DEV && import.meta.env.LOCAL_SONGS;
const songForm = (prefix:string) => `
  <form id="${prefix}song-form" class="song-form">
    ${songFields(prefix)}
    <button type="button" class="text-link" id="${prefix}pair" hidden>${msg('Play both links together', '두 링크로 함께 연주하기')} ${icon(ArrowRight,16)}</button>
  </form>`;
const hero = demoPage ? `
  <h1>${msg('Play a demo.', '데모 연주')}</h1>
  <p>${msg('Choose a song, then drag the stage to look around.', '곡을 선택한 뒤 무대를 드래그해 연주를 둘러보세요.')}</p>
  <div class="demo-list">
    ${localSong ? `<button id="song-play"><span>Enter Sandman<small>Metallica · ${msg('Local preview','로컬 미리듣기')}</small></span>${icon(Play)}</button>` : ''}
    <button id="groove-play"><span>Studio Groove<small>${msg('30 seconds · Studio drums','30초 · 스튜디오 드럼')}</small></span>${icon(Play)}</button>
    <button id="transparent-play"><span>${msg('Transparent Girl 1','투명소녀1')}<small>${msg('3 min 13 s · Studio drums','3분 13초 · 스튜디오 드럼')}</small></span>${icon(Play)}</button>
  </div>
  <a class="text-link" href="?lang=${getLocale()}#import">${msg('Paste a link','링크로 시작')} ${icon(ArrowRight,16)}</a>` : `
  <h1>${msg('Drums in 3D.', '나만의 드러머.')}</h1>
  <p class="subtitle">${msg('A 3D drum studio in your browser', '브라우저에서 만나는 3D 드럼 스튜디오')}</p>
  <p>${msg('Watch your avatar play a song you love. Frame the shot and export a video.', '좋아하는 곡을 내 캐릭터로 연주하고 원하는 각도에서 영상으로 남겨 보세요.')}</p>
  <div class="actions">
    <button class="enter solid">${studioLabel}</button>
    <a class="secondary" href="#import">${msg('Play your song','내 곡으로 연주하기')} ${icon(ArrowRight,16)}</a>
  </div>`;
const faq = (q: string, a: string) => `<details><summary>${q}</summary><p>${a}</p></details>`;

export const landingTemplate = `
${languageControl('landing-language')}
<aside>
  <div class="side-content">
    <a class="brand" href="#home"><img src="${appIcon}" width="48" height="48" alt="">
      <span><b>Drum VRM</b><small>${msg('3D drum studio', '3D 드럼 스튜디오')}</small></span>
    </a>
    <nav class="sections">${navigation}</nav>
    <div class="launch">
      <button class="enter solid">${studioLabel}</button>
      <p><span>${msg('Web browser','웹 브라우저')}</span> <small>v${version}</small></p>
    </div>
    <div class="resources">
      <a href="${repository}" target="_blank" rel="noreferrer"><i>${github}</i><span><b>GitHub</b><small>${msg('Source and issues','소스 코드와 이슈')}</small></span></a>
      ${community.map(({ name, url, glyph, description }) =>
        `<a href="${url}" target="_blank" rel="noreferrer"><i>${glyph}</i><span><b>${name}</b><small>${description}</small></span></a>`
      ).join('')}
      <button class="support" popovertarget="support-links">
        <i>${icon(Heart,16)}</i><span><b>${msg('Support','후원하기')}</b><small>${msg('Choose a platform','후원 플랫폼 선택')}</small></span>${icon(ChevronDown,16)}
      </button>
      <div id="support-links" popover>
        ${sponsors.map(({ name, url, glyph }) => `<a href="${url}" target="_blank" rel="noreferrer"><i>${glyph}</i>${name} ${icon(ArrowUpRight,14)}</a>`).join('')}
      </div>
    </div>
  </div>
  ${socialLinks}
  <p>Drum VRM · MIT License</p>
</aside>
<main>
  <section id="home" class="hero">
    <div class="hero-copy">
      ${hero}
    </div>
    <div class="stage-wrap">
      <div id="orbit" title="${msg('Drag to rotate · Use the magnifier to zoom', '드래그로 회전 · 돋보기로 확대·축소')}"></div>
      <div id="loading" role="status">${msg('Preparing the drummer…', '연주 준비 중…')}</div>
      <div class="deck">
        <div class="track"><button id="landing-toggle" disabled></button><button id="sound" disabled></button></div>
        <button disabled id="closer" aria-pressed="false" aria-label="${msg('Close-up', '확대 보기')}">${icon(ZoomIn,17)}${icon(ZoomOut,17)}</button>
        <button disabled id="recenter" aria-label="${msg('Reset view', '시점 초기화')}">${icon(RotateCcw,16)}</button>

      </div>
    </div>
  </section>
  <section id="guide" class="feature">
    <canvas width="900" height="740" data-shot="wide" aria-hidden="true"></canvas>
    <div>
      <h2>${msg('Choose your drummer.', '캐릭터를 고르세요.')}</h2>
      <p>${msg('Try a preset or open your own VRM or rigged FBX in Character. Switch drummers without interrupting the song.', '캐릭터 메뉴에서 프리셋을 고르거나 내 VRM 또는 뼈대가 있는 FBX를 불러오세요. 연주 중에도 바꿀 수 있어요.')}</p>
      <a class="text-link" href="?demo=1&lang=${getLocale()}">${msg('Try the demo', '데모로 시작')} ${icon(ArrowRight,16)}</a>
    </div>
  </section>
  <section id="import">
    <h2>${msg('Play your song.', '내 곡으로 연주하세요.')}</h2>
    <div class="intro">
      ${import.meta.env.BOOKMARK_STUDY ? `<form id="start-song" novalidate>${songStartMarkup()}</form>` : `
        ${songForm('import-')}
        ${songActions(false)}
        <dialog class="song-guide" aria-labelledby="link-guide-title">
          ${helpClose()}
          <h3 id="link-guide-title">${msg('How to play','사용 방법')}</h3>
          ${guideVideo('midi')}
          <div class="guide-steps">
            <p id="link-help">${msg('Paste a YouTube or Songsterr link and check the matching score or video in Studio.', 'YouTube 또는 Songsterr 링크를 넣고 스튜디오에서 악보나 영상을 확인하세요.')}</p>
            <ol>
              <li><button type="button" class="guide-step">${msg('Open a drum MIDI','드럼 MIDI 열기')}</button>
                ${msg('Drop your MIDI on the link section or choose Open MIDI.', '링크 입력 영역에 MIDI 파일을 끌어 놓거나 MIDI 파일 열기를 누르세요.')}</li>
              <li><button type="button" class="guide-step">${msg('Start playing', '연주 시작')}</button>
                ${msg('Press Play in Studio.', '스튜디오에서 재생을 누르세요.')}</li>
            </ol>
          </div>
        </dialog>`}
      <p id="file-error" role="alert" hidden>${msg('Choose a .mid or .midi file up to 10 MiB.', '10 MiB 이하의 .mid 또는 .midi 파일을 선택하세요.')}</p>
      <input hidden type="file" id="midi" accept=".mid,.midi,audio/midi">
    </div>
  </section>
  <section class="views">
    <h2>${msg('Find the right angle.', '시점을 바꿔 보세요.')}</h2>
    <p>${msg('Drag to rotate the camera. Use the magnifier to zoom.', '드래그로 시점을 돌리고 돋보기로 확대해 보세요.')}</p>
    <div class="frames">
      ${(['front','top','player'] as const).map((view,i)=>`<figure><canvas width="540" height="400" data-shot="${view}" aria-hidden="true"></canvas><figcaption>${[msg('Front','정면'),msg('Top','위'),msg('Player','연주자')][i]}</figcaption></figure>`).join('')}
    </div>
  </section>
  <section class="feature reverse">
    <div>
      <h2>${msg('Save your take.', '영상으로 남기세요.')}</h2>
      <p>${msg('Export a video to share your performance. Save the project to keep editing.', '연주를 영상으로 내보내 공유하세요. 나중에 이어서 편집하려면 프로젝트를 저장해 두세요.')}</p>
      <a class="instagram-link" href="${instagram}" target="_blank" rel="noreferrer">
        ${msg('Watch more performances on Instagram', 'Instagram에서 더 많은 연주 보기')} ${icon(ArrowUpRight,16)}
      </a>
    </div>
    <video class="concert" aria-label="${msg('Almond Eye playing Transparent Girl 1', '아몬드 아이의 투명소녀1 연주')}"
      controls muted loop playsinline preload="metadata" src="${import.meta.env.BASE_URL}demos/transparent-girl-1-excerpt.mp4"></video>
  </section>
  <section id="faq">
    <h2>${msg('Common questions.', '자주 묻는 질문.')}</h2>
    ${faq(msg('Do I need a character model?', '캐릭터 파일이 꼭 필요한가요?'),msg('No. Try a built-in character or the reference skeleton with the demo first.', '기본 캐릭터나 기본 스켈레톤으로 데모를 바로 연주할 수 있습니다.'))}
    ${faq(msg('Where do my files go?', '내 파일은 어디에 저장되나요?'),msg('Studio reads local files in your browser. Save a project and keep the files to reopen it.', '스튜디오는 내 파일을 브라우저에서 처리합니다. 다시 열려면 프로젝트를 저장하고 원본 파일도 보관하세요.'))}
    ${import.meta.env.BOOKMARK_STUDY ? faq(msg('How do I play a song from Songsterr?', 'Songsterr에서 어떻게 연주를 시작하나요?'),
      msg('Drag Drum VRM to the bookmarks bar once. On a drum tab you can export, click that bookmark. The studio opens with drums. Choose Add recording to sync an audio file.', 'Drum VRM을 북마크바에 한 번만 끌어 놓으세요. 내보낼 수 있는 드럼 악보를 열고 저장한 북마크를 누르면 새 탭에서 드럼을 연주합니다. 원곡 추가를 눌러 음원을 넣으면 자동으로 박자를 맞춰요.'))
      : import.meta.env.STUDIO_BETA ? faq(msg('How does Songsterr work?', 'Songsterr는 어떻게 연결하나요?'),msg('Songsterr limits note access to tabs you created. Approve the connection in a new tab and return here. If timing is uncertain, only the drums play. You can adjust sync in Files / Audio.', 'Songsterr는 직접 만든 악보의 음표만 앱에 제공합니다. 처음에는 새 탭에서 승인한 뒤 돌아오세요. 싱크가 불확실하면 드럼만 연주합니다. 파일 · 오디오에서 싱크를 조절할 수 있어요.')) : ''}
    ${faq(msg('Which files can I open?', '어떤 파일을 열 수 있나요?'),msg('MIDI up to 10 MiB and seven minutes, VRM (including ZIP) up to 256 MiB if optimized to 50 MiB, rigged FBX up to 50 MiB, and WAV up to 100 MiB and five minutes.', 'MIDI는 최대 10 MiB와 7분, VRM(ZIP 지원)은 최적화 후 50 MiB 이하일 때 최대 256 MiB, 뼈대가 있는 FBX는 최대 50 MiB, WAV는 최대 100 MiB와 5분까지 지원합니다.'))}
  </section>
  <section class="outro">
    <h2>${msg('Ready to play?', '연주를 시작해 볼까요?')}</h2>
    <p>${msg('Start with the demo or open your own MIDI.', '데모로 먼저 둘러보거나 내 MIDI를 열어 보세요.')}</p>
    ${actions}
  </section>
</main>
<footer>
  ${socialLinks}
  <div><a href="#home">Drum VRM</a><a href="#import">${msg('Import','곡 불러오기')}</a><a href="${repository}" target="_blank" rel="noreferrer">GitHub ${icon(ArrowUpRight,14)}</a>
  ${[...community, ...sponsors].map(({ name, url }) => `<a href="${url}" target="_blank" rel="noreferrer">${name} ${icon(ArrowUpRight,14)}</a>`).join('')}
  <a href="${fontLicense}" target="_blank" rel="noreferrer">Geist · OFL</a>
  <a href="${brandSources}" target="_blank" rel="noreferrer">${msg('Brand credits', '아이콘 출처')}</a></div>
  <p>${msg('Drum VRM is open source under MIT. Characters and music belong to their respective owners.', 'Drum VRM 코드는 MIT 라이선스로 공개합니다. 캐릭터와 음악의 권리는 각 권리자에게 있습니다.')}</p>
</footer>`;
