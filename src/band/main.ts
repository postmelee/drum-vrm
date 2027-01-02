import { mountStudioHeader, mountStudioSound, isStudioWeb } from './studio-home';
import './band.css';
import { setupInspectors, toggleInspector } from './inspector';
import {
  Camera, ChartNoAxesColumn, ChevronUp, Clapperboard, createElement, Download, Drum, Guitar,
  Maximize, Pause, Play, SkipBack, SkipForward, SlidersHorizontal, StepBack, StepForward,
} from 'lucide';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { msg, setLocale, translate } from '../i18n';
import { NotificationStore } from '../notification-store';
import { NotificationFeedback } from '../notification-feedback';
import { mountNotifications } from '../notifications';
import { tempoTime } from '../tempo-sync';
import { prepareStage, type BandStage } from './stage';
import { bytes, stored } from './embedded';
import { stringControls } from './string-controls';
import { before, type Show } from './model';
import { viewsFor, restoreCuts, saveCuts, type View, type Shot } from './director';
import { applyGearDefaults } from './gear/catalog';
import { gearPicker, shotCode, reapplyShots } from './selection';
import { drumModeLabel, partControls } from './part-controls';
import { tabStrip } from './tab';
import { studioMovie } from './movie';
import { EXPORT_WIDTH, EXPORT_HEIGHT } from '../export';

const params = new URL(location.href).searchParams;
const ko = params.get('lang') !== 'en';
setLocale(ko ? 'ko' : 'en', { persist: false, updateUrl: false });
const tr = (en: string, kr: string) => translate(msg(en, kr));
const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id)! as T;
const button = (id: string) => el<HTMLButtonElement>(id);
const select = (id: string) => el<HTMLSelectElement>(id);
const input = (id: string) => el<HTMLInputElement>(id);
const show: Show = JSON.parse(stored('project'));
applyGearDefaults(params, JSON.parse(stored('gear-defaults')));
const notices = stored('notices');
const mix = new Blob([bytes('mix')], { type: show.audioType });
const media = new Audio(URL.createObjectURL(mix));
media.preload = 'auto';
document.title = show.title + ' · Band Studio';
const shell = el('app');
const language = tr('Switch to Korean', '영어로 전환');
shell.innerHTML = `
<header class="studio-toolbar">
  <div class="studio-project"></div>
  <div class="studio-transport" role="group" aria-label="${tr('Playback controls', '재생 제어')}">
    <button id="previous"></button>
    <button id="play"></button>
    <button id="next"></button>
    <div class="time"><time id="clock"></time><span id="end"></span></div>
    <div class="sound"><button id="mute"></button><input id="volume" type="range" min="0" max="1" value=".7" step=".01"></div>
  </div>
  <div class="studio-utilities">
    <button id="bell"></button>
    <button id="lang" title="${language}" aria-label="${language}">${ko ? 'KO' : 'EN'}</button>
    <button id="movie" class="studio-export" aria-haspopup="dialog">${tr('Export video', '영상 저장')}</button>
    <button id="cancelMovie" class="studio-export" hidden>${tr('Cancel export', '저장 취소')}</button>
  </div>
</header>
<div class="workspace">
  <nav class="studio-rail" aria-label="${tr('Tools', '도구')}">
    <button id="gear" aria-controls="gearDialog">${tr('Stage & gear', '악기·배치')}</button>
    <button id="stringPart" aria-controls="stringsDialog">${tr('String parts', '기타·베이스')}</button>
    <button id="drumPart" aria-controls="partDialog">${tr('Drum part', '드럼 파트')}</button>
    <button id="edit" aria-controls="editPanel">${tr('Edit cuts', '컷 편집')}</button>
    <button id="info" aria-controls="analysis">${tr('Analysis', '분석')}</button>
  </nav>
  <section class="preview">
    <div class="view-bar">
      <span id="current"></span><span id="bar"></span>
      <div class="views"><label for="lens" title="${tr('Camera','카메라')}"></label>
        <select id="lens" aria-label="${tr('Camera','카메라')}"></select>
        <button id="fullscreen"></button>
      </div>
    </div>
    <div id="stage">
      <canvas id="screen" tabindex="0" aria-label="${tr('Band stage', '밴드 무대')}"></canvas>
      <div id="open"><progress></progress>${tr('Preparing the stage', '무대 준비 중')}</div>
    </div>
  </section>
  <dialog id="editPanel">
    <h2>${tr('Edit cuts', '컷 편집')}</h2>
    <div class="stepper">
      <button id="back"></button><label id="shotTime" for="editor"></label><button id="step"></button>
    </div>
    <select id="editor" aria-label="${tr('Shot', '촬영 시점')}"></select>
    <div class="actions">
      <button id="flip">${tr('Reverse move', '이동 반전')}</button>
      <button id="undo">${tr('Reset cut', '이 컷 복원')}</button>
    </div>
    <button id="loop" aria-pressed="false">${tr('Loop cut', '이 컷 반복')}</button>
    <div class="actions files">
      <button id="load">${tr('Load cuts', '컷 열기')}</button>
      <button id="save">${tr('Save cuts', '컷 저장')}</button>
      <input type="file" id="cuts" accept=".json" hidden>
    </div>
  </dialog>
  <dialog id="gearDialog">
    <h2>${tr('Stage & instruments', '악기와 무대 배치')}</h2>
    <form method="dialog"><div id="gearFields"></div>
     <div class="actions"><button value="cancel">${tr('Cancel', '취소')}</button>
     <button value="apply">${tr('Apply', '적용')}</button></div>
    </form>
  </dialog>
  <dialog id="stringsDialog" aria-labelledby="stringsTitle">
    <h2 id="stringsTitle">${tr('String parts', '기타·베이스')}</h2>
    <div id="stringRows"></div>
    <input id="stringFile" type="file" accept=".stringpart.json,.json" multiple hidden>
    <button id="chooseStrings" type="button">${tr('Open parts…', '파트 열기…')}</button>
    <details><summary>${tr('From String Studio', 'String Studio에서 가져오기')}</summary>
    <p>${tr('Choose one .stringpart.json file per edited track from this take. Each part follows its TAB track when players move.',
      '이 곡의 트랙마다 String Studio에서 저장한 .stringpart.json 파일을 하나씩 선택하세요. 무대 배치를 바꿔도 파트는 원래 타브 트랙을 따라갑니다.')}</p></details>
  </dialog>
  <dialog id="partDialog" aria-labelledby="partTitle">
    <h2 id="partTitle">${tr('Drum part', '드럼 파트')}</h2>
    <p id="partName"></p>
    <p id="partSummary"></p>
    ${isStudioWeb ? `<a class="drum-studio-link" href="../?studio=1&amp;sample=side-street&amp;lang=${ko ? 'ko' : 'en'}" target="_blank" rel="noopener">Drum Studio ↗</a>` : ''}
    <input id="drumFile" type="file" accept=".drumpart.json,.drumvrm.json,.json" hidden>
    <div class="drum-actions">
      <button id="choosePart" type="button">${tr('Open part or project…', '파트 또는 프로젝트 열기…')}</button>
      <button id="includedPart" type="button">${tr('Use embedded part', '포함된 파트 사용')}</button>
      <button id="resetPart" type="button">${tr('Restore original', '기본 연주 복원')}</button>
    </div>
    <details><summary>${tr('From Drum Studio', 'Drum Studio에서 가져오기')}</summary>
    <p>${tr('Use the same MIDI and engine. Open a saved .drumvrm.json project or export a .drumpart.json part in Files / Audio. The band keeps its recording, timing and cuts.', '같은 MIDI와 엔진을 사용하세요. 저장한 .drumvrm.json 프로젝트나 파일 · 오디오에서 내보낸 .drumpart.json 파트를 열 수 있습니다. 합주 음원과 싱크, 컷은 유지됩니다.')}</p>
    </details>
  </dialog>
  <dialog id="analysis">
    <h2>${tr('Performance analysis', '연주 분석')}</h2><p id="facts"></p>
    <details><summary>${tr('TAB & shortcuts', '타브와 단축키')}</summary><p id="key"></p></details>
    <details><summary>${tr('Model & software credits', '모델과 소프트웨어 출처')}</summary><pre id="credits"></pre></details>
  </dialog>
</div>
<section class="bottom">
  <div class="overview">
    <button id="tab" aria-expanded="false" aria-controls="tabPanel">${tr('TAB', '타브')}</button>
    <div class="lane" id="timeline">
      <div id="marker"></div>
      <input id="seek" aria-label="${tr('Recording time in seconds', '음원 위치 (초)')}" type="range" value="0" min="0" step="any">
    </div>
    <select id="rate" aria-label="${tr('Playback speed', '재생 속도')}">
      <option value=".25">0.25×</option><option value=".5">0.5×</option>
      <option value=".75">0.75×</option><option value="1" selected>1×</option>
    </select>
  </div>
  <div id="tabPanel" hidden>
    <div class="tabs" id="parts">
      <small id="partInfo"></small>
      <span id="fingers"></span>
      <span id="technique"></span>
      <button id="follow" aria-pressed="false">${tr('Follow fretboard', '지판 따라가기')}</button>
    </div>
    <canvas id="notation" role="img"></canvas>
  </div>
</section>
<dialog id="partWait" aria-label="${tr('Drum part', '드럼 파트')}">
  <h2 id="partFileName"></h2>
  <ol id="partSteps">
    <li data-step="check">${tr('Check score', '악보 확인')}</li>
    <li data-step="restore">${tr('Restore motion', '동작 복원')}</li>
    <li data-step="install">${tr('Apply to stage', '무대 적용')}</li>
  </ol>
  <button id="cancelPart">${tr('Cancel import', '가져오기 취소')}</button>
</dialog>
<dialog id="movieDialog">
  <h2>${tr('Export video', '영상 저장')}</h2>
  <p id="movieView"></p>
  <form method="dialog">
    <button value="cancel">${tr('Cancel', '취소')}</button>
    <button value="cut" id="movieCut"></button>
    <button value="all" id="movieAll">${tr('Full song', '전곡')}</button>
  </form>
</dialog>
<dialog id="errorDialog"><p id="errorText"></p><form method="dialog"><button>${tr('Close', '닫기')}</button></form></dialog>`;
const home = mountStudioHeader(shell.querySelector('header')!, 'band', show.title);
setupInspectors(shell.querySelector('.studio-rail')!);
const tools = { gear: SlidersHorizontal, stringPart: Guitar, drumPart: Drum, edit: Clapperboard, info: ChartNoAxesColumn };
for (const [id, glyph] of Object.entries({ ...tools, movie: Download, tab: ChevronUp })) {
  button(id).prepend(createElement(glyph, { width: 17, height: 17, 'aria-hidden': 'true' }));
}
mountStudioSound(media);
shell.querySelector('.views label')!.append(createElement(Camera, { width: 17, height: 17, 'aria-hidden': 'true' }));
el('credits').textContent = notices;
const frame = el('stage'),
  screen = el<HTMLCanvasElement>('screen');
const store = new NotificationStore();
mountNotifications(store, frame, button('bell'));
const feedback = new NotificationFeedback(store, detail => ({
  label: msg('Details', '상세 보기'),
  run() {
    el('errorText').textContent = translate(detail);
    el<HTMLDialogElement>('errorDialog').showModal();
  },
}));
// Stage setup consumes the embedded model tags after the menus are built.
const hasAudience = !!document.getElementById('audience-cues');
const viewOptions = viewsFor(show, hasAudience);
const key = ({ lens, player }: View) => lens + '-' + player;
const partNames = show.parts.map((p, i) => {
  const name = p.kind === 'bass' ? tr('Bass', '베이스') : tr('Guitar', '기타');
  if (show.parts.filter(q => q.kind === p.kind).length === 1) return name;
  return name + ' ' + show.parts.slice(0, i + 1).filter(q => q.kind === p.kind).length;
});
const shotName = ({ lens, player }: View) =>
  ({
    wide: tr('Full band', '전체 무대'),
    room: tr('Side view', '사이드'),
    pit: tr('Pit overview', '모시핏 전경'),
    floor: tr('In the crowd', '관객 시점'),
    rim: tr('Follow catches', '양손 받기 따라가기'),
    dancer: tr('Follow dancer', '동작 따라가기'),
    contact: tr('Follow collisions', '충돌 따라가기'),
    rail: tr('From the stage', '무대에서 본 피트'),
    drums: tr('Drums', '드럼'),
    hands: tr('Snare & hats', '스네어 · 하이햇'),
    pedal: tr('Bass drum pedal', '킥 페달'),
    pair: tr('Two-shot', '두 연주자'),
    overhead: tr('Overhead', '드럼 위'),
    vocal: show.vocalPlayer === undefined ? tr('Vocal', '보컬') : partNames[show.vocalPlayer] + tr(' · Vocal', ' · 보컬'),
    portrait: partNames[player],
    fret: partNames[player] + tr(' · Frets', ' · 지판'),
    pick: partNames[player] + tr(' · Picking', ' · 피킹'),
    grip: partNames[player] + tr(' · Pick grip', ' · 피크 그립'),
  })[lens];
const lens = select('lens'),
  editor = select('editor');
lens.add(new Option(tr('Director', '자동 연출'), 'auto'));
for (const v of viewOptions) for (const menu of [lens, editor]) menu.add(new Option(shotName(v), key(v)));
lens.add(new Option(tr('All fretboards', '지판 모아보기'), 'boards'));
lens.add(new Option(tr('Orbit · drag', '자유 시점 · 드래그'), 'orbit'));
function icon(id: string, art: Parameters<typeof createElement>[0], label: string) {
  const b = button(id);
  b.title = label;
  b.setAttribute('aria-label', label);
  b.replaceChildren(createElement(art, { width: 17, height: 17, 'stroke-width': 1.8, 'aria-hidden': 'true' }));
}
icon('previous', SkipBack, tr('Previous cut', '이전 컷'));
icon('next', SkipForward, tr('Next cut', '다음 컷'));
icon('back', StepBack, tr('Previous frame', '이전 프레임'));
icon('step', StepForward, tr('Next frame', '다음 프레임'));
icon('fullscreen', Maximize, tr('Fullscreen', '전체 화면'));
icon('play', Play, tr('Play', '재생'));
const clock = (t: number, precise = false) => {
  const ticks = Math.floor(Math.max(0, t) * 1000 + 0.00001);
  const two = (n: number) => String(Math.floor(n)).padStart(2, '0');
  return (
    two(ticks / 60000) + ':' + two((ticks / 1000) % 60) + (precise ? '.' + String(ticks % 1000).padStart(3, '0') : '')
  );
};
const videoTime = (t: number) => Math.min(show.duration, Math.max(0, tempoTime(t, show.sync, 'midi')));
const activeView = (value: string) => viewOptions.find(v => key(v) === value);
const color = (s: View) =>
  s.lens === 'vocal'
    ? '#c16c83'
    : ['drums', 'overhead', 'hands', 'pedal'].includes(s.lens)
      ? '#577eb9'
      : ['room', 'wide', 'pair', 'pit', 'rail', 'floor', 'contact', 'dancer', 'rim'].includes(s.lens)
        ? '#738092'
        : ['#bc794f', '#4c998a', '#9c7fbb'][s.player];
const setPressed = (id: string, on: boolean) => button(id).setAttribute('aria-pressed', String(on));
const analysis = el<HTMLDialogElement>('analysis');
button('info').onclick = () => toggleInspector(analysis);

for (const c of shell.querySelectorAll<HTMLButtonElement | HTMLSelectElement | HTMLInputElement>(
  'button,select,input',
)) {
  if (!['theme', 'info', 'bell'].includes(c.id) && !c.closest('dialog')) c.disabled = true;
}

async function start(stage: BandStage) {
  const { shots, original } = stage;
  const orbit = new OrbitControls(stage.camera, screen);
  orbit.enabled = false;
  orbit.minDistance = 0.12;
  orbit.maxDistance = 12;
  orbit.addEventListener('change', () => {
    if (orbit.enabled) stage.draw();
  });
  const strip = tabStrip(el<HTMLCanvasElement>('notation'), show);
  const seek = input('seek');
  seek.max = String(show.duration);
  let part = 0,
    follow = false,
    loop = -1;
  let index = -1,
    now = Math.min(show.duration, Math.max(0, Number(params.get('time')) || 0)),
    animation = 0;
  const end = clock(show.duration);
  el('end').textContent = ' / ' + end;
  const markers = shots.map(() => {
    const mark = document.createElement('span');
    el('timeline').insertBefore(mark, el('marker'));
    return mark;
  });
  function updateCuts() {
    shots.forEach((s, i) => {
      const marker = markers[i],
        start = i === 0 ? 0 : videoTime(s.time);
      const end = i + 1 === shots.length ? show.duration : videoTime(shots[i + 1].time);
      marker.style.left = (100 * start) / show.duration + '%';
      marker.style.width = (100 * (end - start)) / show.duration + '%';
      marker.style.backgroundColor = color(s);
      marker.classList.toggle('now', index === i);
    });
    index = -1;
  }
  updateCuts();
  const tabs = partNames.map((name, i) => {
    const node = document.createElement('button');
    node.textContent = name;
    node.value = String(i);
    node.onclick = () => {
      part = i;
      refreshPart();
      if (follow) changeView('fret-' + i);
      else render();
    };
    el('parts').insertBefore(node, el('partInfo'));
    return node;
  });
  function refreshPart() {
    tabs.forEach((n, i) => n.setAttribute('aria-pressed', String(i === part)));
    el('partInfo').textContent = tr('String·fret(finger)', '줄·프렛(손가락)');
  }
  refreshPart();
  function paintTab(t: number) {
    if (el('tabPanel').hidden) return;
    const result = strip.draw(show.parts[part], t);
    if (result) {
      el('fingers').textContent = result.summary;
      el('technique').textContent = result.technique;
    }
  }
  let encoding: AbortController | undefined;
  function render() {
    const { t, shot, aim } = stage.render(now);
    const current = shots[shot];
    if (index !== shot) {
      index = shot;
      markers.forEach((m, i) => m.classList.toggle('now', i === index));
      el('shotTime').textContent =
        '#' + (index + 1) + '  ' + clock(videoTime(current.time)) + ' – ' + clock(videoTime(current.end));
      editor.value = key(current);
    }
    el('current').textContent = '#' + (index + 1) + (lens.value === 'auto' ? '  ' + shotName(current) : '');
    const bar = Math.max(
      0,
      before(show.bars, t, x => x),
    );
    el('bar').textContent = tr('Bar ', '마디 ') + (bar + 1) + '/' + show.bars.length;
    const position = clock(now, true);
    el('clock').textContent = position;
    seek.value = String(now);
    seek.setAttribute('aria-valuetext', position + ' / ' + end);
    el('marker').style.left = (100 * now) / show.duration + '%';
    paintTab(t);
    return aim;
  }
  function changeView(value: string) {
    lens.value = value;
    const view = activeView(value);
    if (value === 'orbit') {
      if (stage.canvas === stage.monitor) stage.setView();
      orbit.target.copy(render());
      orbit.enabled = true;
      stage.setOrbit(true);
      orbit.update();
    } else {
      orbit.enabled = false;
      stage.setView(view, value === 'boards');
    }
    if (view && ['portrait', 'pick', 'fret'].includes(view.lens)) {
      part = view.player;
      refreshPart();
    }
    follow = follow && view?.lens === 'fret';
    setPressed('follow', follow);
    render();
  }
  function loopCut(id: number) {
    loop = id;
    setPressed('loop', loop !== -1);
  }
  function jump(sec: number) {
    const t = Math.min(show.duration, Math.max(0, sec));
    if (loop !== -1 && (t < videoTime(shots[loop].time) || t >= videoTime(shots[loop].end))) loopCut(-1);
    media.currentTime = now = t;
    render();
  }
  function tick() {
    now = Math.min(show.duration, media.currentTime);
    if (loop !== -1 && now >= videoTime(shots[loop].end)) jump(videoTime(shots[loop].time));
    else render();
    if (!media.paused) animation = requestAnimationFrame(tick);
  }
  const toggle = async () => {
    if (!media.paused) {
      media.pause();
      return;
    }
    if (now >= show.duration - 0.005) jump(0);
    try {
      await media.play();
    } catch (e) {
      feedback.fail(String(e));
    }
  };
  media.onplay = () => {
    icon('play', Pause, tr('Pause', '일시 정지'));
    cancelAnimationFrame(animation);
    tick();
  };
  media.onpause = () => {
    icon('play', Play, tr('Play', '재생'));
    cancelAnimationFrame(animation);
  };
  media.onended = () => {
    if (loop !== -1) {
      jump(videoTime(shots[loop].time));
      void toggle();
    } else {
      now = show.duration;
      render();
    }
  };
  media.onerror = () =>
    feedback.fail(
      media.error?.message || tr('Cannot decode this recording.', '이 음원을 재생할 수 없습니다.'),
    );
  function step(by: number) {
    media.pause();
    jump((Math.round(now * 60) + by) / 60);
  }
  function cut(by: number) {
    const next = Math.max(0, Math.min(shots.length - 1, index + by));
    jump(videoTime(shots[next].time) + 0.00001);
  }
  function change(edit: Partial<Shot>) {
    Object.assign(shots[index], edit);
    updateCuts();
    changeView('auto');
  }
  function restore(doc: unknown) {
    const changed = restoreCuts(doc, show, original, hasAudience);
    shots.splice(0, shots.length, ...changed);
    updateCuts();
    changeView('auto');
  }
  function currentURL(options: Record<string, string> = {}) {
    const url = new URL(location.href);
    url.searchParams.set('time', String(now));
    url.searchParams.set('view', lens.value);
    url.searchParams.set('stage-order', stage.stageOrder);
    url.searchParams.delete('edits');
    const edits = shotCode(viewOptions, shots);
    if (edits !== shotCode(viewOptions, original)) url.searchParams.set('edits', edits);
    for (const [k, v] of Object.entries(options)) url.searchParams.set(k, v);
    return url;
  }
  const refresh = () => { updateAnalysis(); render(); };
  function soloURL(index: number) {
    const url = new URL(isStudioWeb ? '../strings/' : 'String Studio.html', location.href);
    url.search = new URLSearchParams({
      time: String(now), player: String(index + 1), view: 'grip',
      instruments: stage.gear.strings.join(','), 'stage-order': stage.stageOrder,
      lang: ko ? 'ko' : 'en',
    }).toString();
    return url.href;
  }
  const paired = !!document.querySelector('meta[name="string-studio"]');
  const markStrings = stringControls(
    stage.strings, partNames, shell, media, feedback, tr, refresh, paired ? soloURL : undefined,
  );
  const drums = partControls(stage, shell, media, feedback, tr, refresh);
  function reopen(options: Record<string, string>) {
    drums.reopen(currentURL(options));
  }
  const pickModels = gearPicker(
    show, partNames, stage.gear, tr,
    (strings, kit, order) => reopen({ instruments: strings.join(','), kit, 'stage-order': order }),
    order => void feedback.run(
      'layout',
      msg('Moving players and routing cables', '연주자와 케이블 배치 중'),
      msg('Stage order updated', '무대 배치를 변경했습니다'),
      { label: msg('Full band', '전체 무대'), run: () => changeView('wide-0') },
      async () => {
        await new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done())));
        stage.setStageOrder(order);
        render();
        history.replaceState(history.state, '', currentURL());
      },
    ),
  );
  button('gear').onclick = () => {
    media.pause();
    pickModels(stage.stageOrder);
  };
  button('lang').onclick = () => reopen({ lang: ko ? 'en' : 'ko' });
  button('play').onclick = toggle;
  button('previous').onclick = () => cut(-1);
  button('next').onclick = () => cut(1);
  button('back').onclick = () => step(-1);
  button('step').onclick = () => step(1);
  button('fullscreen').onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await frame.requestFullscreen();
    } catch (e) {
      feedback.fail(String(e));
    }
  };
  screen.ondblclick = stage.monitor.ondblclick = () => button('fullscreen').click();
  button('loop').onclick = () => loopCut(loop === -1 ? index : -1);
  seek.oninput = () => jump(seek.valueAsNumber);
  select('rate').onchange = () => {
    media.playbackRate = Number(select('rate').value);
  };
  lens.onchange = () => changeView(lens.value);
  el('timeline').onpointermove = e => {
    const r = el('timeline').getBoundingClientRect(),
      t = ((e.clientX - r.left) / r.width) * show.duration;
    const i = Math.max(
      0,
      before(shots, tempoTime(t, show.sync, 'video'), s => s.time),
    );
    seek.title = clock(t) + ' · ' + shotName(shots[i]);
  };
  function showTab(visible: boolean) {
    el('tabPanel').hidden = !visible;
    button('tab').setAttribute('aria-expanded', String(visible));
    if (visible) render();
  }
  button('tab').onclick = () => showTab(!!el('tabPanel').hidden);
  button('follow').onclick = () => {
    follow = !follow;
    changeView(follow ? 'fret-' + part : 'auto');
  };
  el('notation').onclick = e => {
    const at = strip.closest(e.clientX - el('notation').getBoundingClientRect().left);
    if (at !== undefined) {
      media.pause();
      jump(videoTime(at) + 0.000001);
    }
  };
  const editPanel = el<HTMLDialogElement>('editPanel');
  button('edit').onclick = () => toggleInspector(editPanel);
  editor.onchange = () => change(activeView(editor.value)!);
  button('flip').onclick = () => change({ side: -shots[index].side });
  button('undo').onclick = () => change(original[index]);
  button('save').onclick = () => {
    const blob = new Blob([JSON.stringify(saveCuts(show, shots), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'band-cuts-' + show.midiHash.slice(0, 8) + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  };
  button('load').onclick = () => input('cuts').click();
  input('cuts').onchange = async () => {
    const file = input('cuts').files?.[0];
    if (!file) return;
    input('cuts').value = '';
    await feedback.run(
      'project',
      msg('Reading cuts', '컷 읽는 중'),
      msg('Loaded cuts', '컷을 불러왔습니다'),
      { label: msg('Review', '확인'), run: () => { if (!editPanel.open) toggleInspector(editPanel); editor.focus(); } },
      async () => {
        if (file.size > 512 * 1024)
          throw Error(tr('Choose a cuts file smaller than 512 KiB.', '512 KiB 이하의 컷 파일을 선택하세요.'));
        restore(JSON.parse(await file.text()));
      },
    );
  };
  document.addEventListener('keydown', e => {
    if (shell.inert) return;
    if (encoding) {
      if (e.key === 'Escape') encoding.abort();
      return;
    }
    if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('dialog:modal')) {
      shell.querySelector<HTMLButtonElement>('.workspace dialog[open] .panel-heading button')?.click();
      return;
    }
    const node = e.target as Element;
    if (e.altKey || e.ctrlKey || e.metaKey || node.closest('dialog:modal,select,input,textarea')) return;
    if (e.code === 'Space' && !node.closest('button,summary')) {
      e.preventDefault();
      void toggle();
    }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      const by = e.key === 'ArrowRight' ? 1 : -1;
      if (e.shiftKey) cut(by);
      else step(by);
    }
  });
  function resize() {
    if (encoding) return;
    const w = Math.max(16, Math.min(frame.clientWidth, (frame.clientHeight * 16) / 9));
    const scale = Math.min(2, devicePixelRatio || 1);
    const units = Math.max(1, Math.min(120, Math.round((w * scale) / 16)));
    for (const panel of [screen, stage.monitor]) {
      panel.style.width = w + 'px';
      panel.style.height = (w * 9) / 16 + 'px';
    }
    stage.resize(units * 16, units * 9);
    render();
  }
  const movieDialog = el<HTMLDialogElement>('movieDialog');
  const movie = button('movie'),
    cancelMovie = button('cancelMovie');
  movie.onclick = () => {
    media.pause();
    el('movieView').textContent =
      lens.selectedOptions[0].text +
      ' · 1280 × 720 · 30 fps · ' +
      tr('Original audio at 1×', '원본 음원 1배속');
    el('movieCut').textContent = tr('Cut #', '현재 컷 #') + (index + 1);
    movieDialog.returnValue = 'cancel';
    movieDialog.showModal();
  };
  cancelMovie.onclick = () => encoding?.abort();
  movieDialog.onclose = async () => {
    const action = movieDialog.returnValue;
    if (encoding || !['cut', 'all'].includes(action)) return;
    const single = action === 'cut';
    const start = single && index > 0 ? videoTime(shots[index].time) : 0;
    const end = single && index < shots.length - 1 ? videoTime(shots[index + 1].time) : show.duration;
    const cancel = new AbortController();
    encoding = cancel;
    const wasOrbit = orbit.enabled;
    orbit.enabled = false;
    movie.hidden = true;
    cancelMovie.hidden = false;
    cancelMovie.focus();
    if (home) home.inert = true;
    const panel = shell.querySelector<HTMLDialogElement>('.workspace dialog[open]');
    if (panel) panel.inert = true;
    const controls = shell.querySelectorAll<HTMLButtonElement | HTMLSelectElement | HTMLInputElement>(
      'button:not(#cancelMovie):not(#bell):not(dialog *):not(.notification *),select,input',
    );
    for (const node of controls) node.disabled = true;
    stage.resize(EXPORT_WIDTH, EXPORT_HEIGHT);
    let file: Blob, filename: string;
    const save = () => {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(file);
      link.download = filename;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    };
    try {
      await feedback.run(
        'export',
        tr('Checking encoders', '인코더 확인 중'),
        tr('Video ready', '영상 준비 완료'),
        { label: tr('Save again', '다시 저장'), run: save },
        async () => {
          try {
            const result = await studioMovie(stage, mix, start, end, cancel.signal, n =>
              feedback.progress(tr('Rendering', '영상 만드는 중') + ' ' + n + '%'),
            );
            file = result.blob;
            filename = 'Band-' + (single ? 'cut-' + (index + 1) : 'Live') + '.' + result.extension;
            save();
          } catch (error) {
            if (cancel.signal.aborted) feedback.cancel();
            else throw error;
          }
        },
      );
    } finally {
      encoding = undefined;
      orbit.enabled = wasOrbit;
      for (const node of controls) node.disabled = false;
      if (home) home.inert = false;
      if (panel) panel.inert = false;
      movie.hidden = false;
      cancelMovie.hidden = true;
      resize();
      movie.focus();
    }
  };
  for (const control of shell.querySelectorAll<HTMLButtonElement | HTMLInputElement | HTMLSelectElement>(':disabled'))
    control.disabled = false;
  function updateAnalysis() {
    const part = stage.drumPart;
    el('facts').textContent = [
      show.title + ' · ' + show.bars.length + tr(' bars', '마디') + ' · ' + shots.length + tr(' cuts', '컷'),
      ...show.parts.map(
        (p, i) => partNames[i] + (show.vocalPlayer === i ? tr(' + vocal', ' + 보컬') : '') + ' · ' + p.frames.length + tr(' grips', '개 운지') + ' · ' + stage.names[i + 1],
      ),
      ...stage.strings.active.flatMap((doc, i) => doc.edits.length
        ? ['String Studio · ' + partNames[i] + ' · ' + doc.edits.length + tr(doc.edits.length === 1 ? ' edit' : ' edits', '개 수정')] : []),
      tr('Drums', '드럼') + ' · ' + stage.plan.hits.length + tr(' hits', '회') + ' · ' + stage.names[0],
      ...(show.voice.length && show.vocalPlayer === undefined ? [tr('Vocal', '보컬') + ' · ' + stage.names.at(-1)] : []),
      ...(part ? [
        'Drum Studio · ' + translate(drumModeLabel(part.motionMode)) + ' · ' + part.sha256.slice(0, 12),
        [
          [tr('Hands', '손 지정'), part.hands], [tr('Omissions', '제외'), part.omissions],
          [tr('Strokes', '스트로크'), part.strokes], [tr('Accents', '강세'), part.accents],
          [tr('Moves', '추가 동작'), part.moves], [tr('Ending', '엔딩'), part.ending],
        ].map(([name, count]) => name + ' ' + count).join(' · '),
      ] : []),
      '',
      tr('Mix attacks within ±25 ms', '±25ms 안의 음원 어택') + '   ' + show.coverage + ' / ' + show.groups,
      tr('These peaks can come from any instrument.', '다른 악기의 소리도 검출될 수 있습니다.'),
      ...stage.plan.diagnostics.map(d => d.code),
      ...show.parts.flatMap(p => p.warnings),
    ].join('\n');
  }
  updateAnalysis();
  el('key').textContent = tr(
    'Select a number to seek. Rows run high to low. Open strings show 0. × means muted. The values in parentheses are the proposed fingers, from index (1) to little finger (4). The arrows indicate picking direction. Space plays or pauses. ← / → steps one frame. Shift + ← / → jumps between cuts.',
    '숫자를 누르면 해당 음으로 이동합니다. 위에서 아래로 가는 줄부터 굵은 줄 순입니다. 0은 개방현, ×는 뮤트입니다. 괄호는 검지(1)부터 새끼손가락(4)까지 추정한 운지입니다. 화살표는 피킹 방향입니다. Space로 재생하거나 멈춥니다. ← / →는 한 프레임, Shift + ← / →는 한 컷씩 이동합니다.',
  );
  el('open').hidden = true;
  if (params.has('render')) {
    stage.resize(1280, 720);
    stage.render(0);
  } else {
    if (now > 0) media.currentTime = now;
    // Use the room below a 16:9 shot on a portrait phone for the live TAB.
    if (isStudioWeb && matchMedia('(max-width: 625px) and (min-height: 750px)').matches &&
        frame.clientHeight - frame.clientWidth * 9 / 16 >= 190) showTab(true);
    resize();
    const edits = params.get('edits'),
      view = params.get('view');
    if (edits) {
      try {
        restore(reapplyShots(edits, show, original, viewOptions));
      } catch (e) {
        feedback.fail(String(e));
      }
    }
    if (view && Array.from(lens.options).some(o => o.value === view)) changeView(view);
    await drums.resume();
    markStrings();
    new ResizeObserver(resize).observe(frame);
    new MutationObserver(() => paintTab(tempoTime(now, show.sync, 'video')))
      .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  }
  Object.assign(window, { band: { show, stage, restore, jump } });
}
prepareStage(screen, show, partNames, params)
  .then(start)
  .catch(e => {
    el('open').hidden = true;
    feedback.fail(String(e));
    Object.assign(window, { err: String(e) });
  });
