import { ArrowRight, ArrowUpRight, BookOpen, CircleHelp, ChevronDown, FileMusic, Headphones, Heart,
  House, Import, Link2, Pause, Play, RotateCcw, Volume2, VolumeX, ZoomIn, ZoomOut, createElement, type IconNode } from 'lucide';
import { msg } from './i18n';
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
const faq = (q: string, a: string) => `<details><summary>${q}</summary><p>${a}</p></details>`;

export const landingTemplate = `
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
      <h1>${msg('Drums in 3D.', '나만의 드러머.')}</h1>
      <p class="subtitle">${msg('from a single MIDI file', '드럼 MIDI로 만드는 3D 연주')}</p>
      <p>${msg('Open a drum MIDI file to see your character play. Choose a camera angle, sync the performance to a WAV recording and export a video.', '드럼 MIDI 파일을 열면 캐릭터가 악보에 맞춰 연주합니다. 카메라 시점을 고르고 WAV 음원에 맞춰 연주 영상을 만들 수 있습니다.')}</p>
      <p class="bright">${msg('Free and open source. Runs in your browser.', '무료 오픈 소스입니다. 설치 없이 브라우저에서 바로 연주해 보세요.')}</p>
      ${actions}
      <ul class="stats">
        <li><b>VRM · FBX</b><span>${msg('Character formats','캐릭터 형식')}</span></li>
        <li><b>6</b><span>${msg('Camera views','카메라 시점')}</span></li>
        <li><b>720p</b><span>${msg('Video resolution','영상 해상도')}</span></li>
        <li><b>30 fps</b><span>${msg('Video frame rate','영상 프레임 속도')}</span></li>
      </ul>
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
      <p>${msg('Open Studio and press Play to hear the demo. Under Character, try a preset or import your own VRM or rigged FBX model.', '스튜디오에서 재생을 누르면 데모 연주가 시작됩니다. 캐릭터 메뉴에서 프리셋을 고르거나 내 VRM 또는 뼈대가 있는 FBX 모델을 불러오세요.')}</p>
      <p>${msg('Switch characters without losing the rhythm. The same drum part drives the sticks and both pedals.', '캐릭터를 바꿔도 연주하던 곡은 그대로예요. 스틱과 두 발의 페달이 같은 악보에 맞춰 움직입니다.')}</p>
      <button class="enter text-link">${msg('Try the demo', '데모로 시작')} ${icon(ArrowRight,16)}</button>
    </div>
  </section>
  <section id="import" class="feature reverse">
    <div class="copy">
      <h2>${msg('Bring your music.', '내 곡으로 연주하세요.')}</h2>
      <p>${msg('Open a MIDI file and select the drum tracks in MIDI settings. To play along with a recording, load a WAV file in Files / Audio and adjust its start time.', 'MIDI 파일을 열고 MIDI 설정에서 드럼 트랙을 선택하세요. 녹음에 맞춰 연주하려면 파일 · 오디오에서 WAV를 불러와 시작 위치를 조절하세요.')}</p>
    </div>
    <div class="intro">
      <button class="solid" id="local-midi">${icon(FileMusic)}${msg('Open MIDI', 'MIDI 파일 열기')}</button>
      <p id="file-error" role="alert" hidden>${msg('Choose a .mid or .midi file up to 10 MiB.', '10 MiB 이하의 .mid 또는 .midi 파일을 선택하세요.')}</p>
      <input hidden type="file" id="midi" accept=".mid,.midi,audio/midi">
      <div class="pending-links">
        <div inert aria-hidden="true">
          <div class="choices" role="group" aria-label="${msg('Choose a link type', '링크 종류 선택')}">
            <button disabled id="youtube" aria-pressed="true"><svg width="20" height="16" viewBox="0 0 20 16" aria-hidden="true"><rect y="1" width="20" height="14" rx="4" fill="#f13336"/><path d="M8 5L14 8L8 11Z" fill="#fff"/></svg>YouTube</button>
            <button disabled id="songsterr" aria-pressed="false">${icon(Headphones)}Songsterr</button>
          </div>
          <div class="link-box">
            ${icon(Link2,21)}
            <input type="url" disabled placeholder="https://">
            <button disabled class="solid">${icon(ArrowRight)}</button>
          </div>
        </div>
        <span>${msg('YouTube + Songsterr · In development','YouTube · Songsterr 연동 개발 중')}</span>
      </div>
    </div>
  </section>
  <section class="views">
    <h2>${msg('Find the right angle.', '시점을 바꿔 보세요.')}</h2>
    <p>${msg('Drag in any direction to rotate around the kit. Use the magnifier to zoom and scroll to move down the page.', '드래그하면 드럼을 여러 각도에서 볼 수 있어요. 돋보기로 확대·축소하고 스크롤로 페이지를 이동하세요.')}</p>
    <div class="frames">
      ${(['front','top','player'] as const).map((view,i)=>`<figure><canvas width="540" height="400" data-shot="${view}" aria-hidden="true"></canvas><figcaption>${[msg('Front','정면'),msg('Top','위'),msg('Player','연주자')][i]}</figcaption></figure>`).join('')}
    </div>
  </section>
  <section class="feature reverse">
    <div>
      <h2>${msg('Save your take.', '영상으로 남기세요.')}</h2>
      <p>${msg('Use the built-in drums or load a WAV in Files / Audio. Adjust the start time until the first hit lands on the beat.', '기본 드럼 소리를 사용하거나 파일 · 오디오에서 WAV를 불러오세요. 첫 타격이 음원과 맞도록 시작 위치를 조절하세요.')}</p>
      <p>${msg('Choose Export video to render the shot. To keep editing later, save a project and keep its original files.', '내보내기에서 영상 만들기를 선택하세요. 나중에 이어서 편집하려면 프로젝트와 원본 파일을 함께 보관하세요.')}</p>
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
    ${faq(msg('Which files can I open?', '어떤 파일을 열 수 있나요?'),msg('MIDI up to 10 MiB and five minutes, VRM or rigged FBX up to 50 MiB, and WAV up to 100 MiB and five minutes.', 'MIDI는 최대 10 MiB와 5분, VRM 또는 뼈대가 있는 FBX는 최대 50 MiB, WAV는 최대 100 MiB와 5분까지 지원합니다.'))}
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
