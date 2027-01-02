import {
  ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, CircleHelp, createElement, ChartNoAxesColumn, ChevronUp, Hand, X,
  Download, Focus, FolderOpen, Minus, Plus, Redo2, Repeat2, RotateCcw, Search, SkipBack, Undo2,
} from 'lucide';
import { bindAttribute, bindText, msg } from '../i18n';
import { mountStudioHeader } from '../band/studio-home';
import { NotificationFeedback } from '../notification-feedback';
import { NotificationStore } from '../notification-store';
import { mountNotifications } from '../notifications';

export const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id)! as T;
export const button = (id: string) => el<HTMLButtonElement>(id);
export const select = (id: string) => el<HTMLSelectElement>(id);
export const input = (id: string) => el<HTMLInputElement>(id);
export const press = (id: string, state: boolean) => button(id).setAttribute('aria-pressed', String(state));
export function title(node: HTMLElement, label: string) {
  bindAttribute(node, 'aria-label', label);
  bindAttribute(node, 'title', label);
}
export function icon(id: string, glyph: Parameters<typeof createElement>[0], label: string) {
  const node = button(id);
  node.querySelector('svg')?.remove();
  node.prepend(createElement(glyph, { width: 17, height: 17, 'stroke-width': 1.85, 'aria-hidden': 'true' }));
  title(node, label);
}

type Panel = 'parts' | 'grip' | 'analysis';

const tools = {
  parts: [FolderOpen, msg('Part', '파트')],
  grip: [Hand, msg('Fingering', '운지')],
  analysis: [ChartNoAxesColumn, msg('Analysis', '분석')],
} as const;

export function showPanel(panel?: Panel) {
  const inspector = el('inspector');
  if (!panel) document.querySelector<HTMLButtonElement>('.studio-rail [aria-expanded="true"]')?.focus({ preventScroll: true });
  inspector.hidden = !panel;
  for (const key of Object.keys(tools)) button(key + '-tool').setAttribute('aria-expanded', String(panel === key));
  if (!panel) return;
  bindText(el('panel-heading'), tools[panel][1]);
  el('parts').hidden = panel !== 'parts';
  el('measurements').hidden = panel !== 'analysis';
  el('grip').hidden = el('history').hidden = panel !== 'grip';
  inspector.scrollTop = 0;
}

function setupPanels() {
  for (const [key, [symbol, label]] of Object.entries(tools)) {
    const tool = key + '-tool';
    icon(tool, symbol, label);
    button(tool).onclick = () => showPanel(button(tool).getAttribute('aria-expanded') === 'true' ? undefined : key as Panel);
  }
  icon('close-panel', X, msg('Close panel', '패널 닫기'));
  button('close-panel').onclick = () => showPanel();
  showPanel(matchMedia('(max-width: 880px)').matches ? undefined : 'grip');
  const toggle = button('tab-toggle');
  const tab = el('tab');
  icon('tab-toggle', ChevronUp, msg('Tablature', '타브 악보'));
  toggle.onclick = () => {
    tab.hidden = !tab.hidden;
    toggle.setAttribute('aria-expanded', String(!tab.hidden));
  };
}

export function layout(song: string, credits: string) {
  const shell = el('app');
  const texts: string[] = [];
  const t = (en: string, ko: string) => '<span data-text="' + (texts.push(msg(en, ko)) - 1) + '"></span>';
  shell.innerHTML = `
    <header class="studio-toolbar">
      <div class="studio-project"></div>
      <div class="studio-transport" role="group">
        <button id="start"></button>
        <button id="play"></button>
        <button id="loop" aria-pressed="false"></button>
        <div class="time"><time id="clock"></time><span id="end"></span></div>
        <div class="sound"><button id="mute"></button><input id="volume" type="range" min="0" max="1" step="0.01" value="1"></div>
      </div>
      <div class="studio-utilities">
        <button id="guide"></button>
        <button id="bell"></button>
        <button id="lang"><span id="locale"></span></button>
        <button id="save" class="studio-export">${t('Save part', '파트 저장')}</button>
      </div>
    </header>
    <div class="workspace">
      <nav class="studio-rail">
        <button id="parts-tool" aria-controls="inspector">${t('Part', '파트')}</button>
        <button id="grip-tool" aria-controls="inspector">${t('Fingering', '운지')}</button>
        <button id="analysis-tool" aria-controls="inspector">${t('Analysis', '분석')}</button>
      </nav>
      <section class="preview">
        <div class="views">
          <div id="angles" class="group">
            <button data-angle="full" aria-pressed="true">${t('Player', '전신')}</button>
            <button data-angle="hands">${t('Both hands', '양손')}</button>
            <button data-angle="frets">${t('Frets', '왼손')}</button>
            <button data-angle="pick">${t('Picking', '오른손')}</button>
            <button data-angle="grip">${t('Pick grip', '피크 그립')}</button>
          </div>
          <div class="group" id="zoom">
            <button class="square" id="out"></button><button class="square" id="reset"></button><button class="square" id="in"></button>
          </div>
        </div>
        <div id="viewport">
          <canvas id="stage" tabindex="0"></canvas>
          <div id="loading" role="status"><i></i>${t('Preparing hands', '손 위치 보정 중')}</div>
        </div>
      </section>
      <aside id="inspector" aria-labelledby="panel-heading">
        <div class="inspector-heading">
          <h2 id="panel-heading"></h2><button class="plain square" id="close-panel"></button>
        </div>
        <section class="track-select">
          <div class="row">
            <label for="player">${t('Track', '연주 파트')}</label>
            <span class="tail" id="edited"></span>
          </div>
          <select id="player"></select>
        </section>
        <section id="parts">
          <button id="load">${t('Open part', '파트 열기')}</button>
          <input id="file" type="file" accept=".json,application/json" hidden>
          <dl>
            <dt>${t('Instrument', '악기')}</dt><dd id="instrument"></dd>
            <dt>${t('Model', '모델')}</dt><dd id="model"></dd>
          </dl>
        </section>
        <section id="measurements">
          <h3>${t('Hand measurements', '손 측정값')}</h3>
          <div id="analysis"></div>
        </section>
        <section id="grip">
          <div class="row">
            <button id="locate" class="plain" aria-haspopup="dialog"><span id="number"></span></button>
            <div class="tail steps">
              <button class="square" id="previous"></button><button class="square" id="next"></button>
            </div>
          </div>
          <div class="row sub"><h3>${t('Stroke', '피킹 방향')}</h3><span id="technique" class="tail"></span></div>
          <div class="group direction">
            <button id="down">${t('Down', '다운')}</button><button id="up">${t('Up', '업')}</button>
          </div>
          <div class="row sub">
            <h3>${t('Fretting', '왼손 운지')}</h3>
            <button class="plain tail" id="restore">${t('Reset grip', '운지 복원')}</button>
          </div>
          <div class="fretting keys"><span>${t('String', '줄')}</span><span>${t('Fret', '프렛')}</span><span>${t('Finger', '손가락')}</span></div>
          <div id="fingers"></div>
          <div class="pending row" id="pending" hidden>
            <button id="cancel">${t('Cancel', '취소')}</button>
            <button class="primary" id="apply">${t('Apply fingers', '운지 적용')}</button>
          </div>
          <div id="power" hidden>
            <h3>${t('Power chord', '파워 코드')}</h3>
            <div class="group">
              <button id="ring">${t('Index + ring', '검지 + 약지')}</button>
              <button id="little">${t('Index + pinky', '검지 + 새끼')}</button>
            </div>
          </div>
        </section>
        <section id="history">
          <div class="row">
            <button id="undo" class="plain square"></button><button id="redo" class="plain square"></button>
            <div class="tail steps">
              <button id="priorEdit" class="plain square"></button>
              <span id="count"></span>
              <button id="nextEdit" class="plain square"></button>
            </div>
          </div>
        </section>
      </aside>
    </div>
    <section class="transport">
      <div class="row">
        <button id="tab-toggle" aria-controls="tab" aria-expanded="true">${t('TAB', '타브')}</button>
        <div class="track"><canvas id="overview" aria-hidden="true"></canvas><input id="time" type="range" min="0" step="any" value="0"><div id="flags"></div></div>
        <div class="steps">
          <button class="plain square" id="barBack"></button><b id="bar"></b><button class="plain square" id="barNext"></button>
        </div>
        <select id="speed">${[0.25, 0.5, 0.75, 1].map(s => '<option value="' + s + '"' + (s === 1 ? ' selected' : '') + '>' + s + '×</option>').join('')}</select>
      </div>
      <canvas id="tab"></canvas>
    </section>
    <dialog id="finder" aria-labelledby="finderTitle">
      <h2 id="finderTitle">${t('Find a grip', '운지 찾기')}</h2>
      <form id="findForm">
        <div class="row">
          <label for="ordinal">${t('Grip number', '운지 번호')}</label>
          <input id="ordinal" type="number" step="1" min="1" required>
          <button class="tail primary" id="jump">${t('Go', '이동')}</button>
        </div>
      </form>
      <div class="row">
        <label for="tech">${t('Filter', '찾을 구간')}</label>
        <select id="tech" class="tail"></select>
      </div>
      <select id="matches" size="8"></select>
      <form method="dialog" class="row">
        <button>${t('Close', '닫기')}</button>
        <button id="choose" class="tail primary">${t('Show grip', '선택 운지로 이동')}</button>
      </form>
    </dialog>
    <dialog id="help" aria-labelledby="helpTitle">
      <h2 id="helpTitle">${t('Working with a track', '파트 보정 방법')}</h2>
      <p>${t('Choose a part and a camera. Drag to rotate, scroll to zoom and double-click to reset. Audio stays with the original mix.', '파트와 시점을 고르세요. 드래그로 회전하고 휠로 확대하며 두 번 클릭하면 초기화됩니다. 소리는 원본 합주 음원입니다.')}</p>
      <p>${t('Click a TAB note or use ← and → to step through grips. Press G to find a technique or grip number. Space plays or pauses. Shift + ← or → steps one frame at 60 fps.', '타브에서 음을 클릭하거나 ← → 키로 운지를 옮기세요. G 키나 운지 번호를 눌러 주법과 운지 번호를 찾으세요. 스페이스바로 재생하고 멈춥니다. Shift + ← → 키로 1/60초씩 움직입니다.')}</p>
      <p>${t('1 is index, 2 middle, 3 ring, 4 pinky. Edit a chord as a group and apply once. A tied or sliding finger changes along the whole chain. Palm mutes use downstrokes.', '1은 검지, 2는 중지, 3은 약지, 4는 새끼손가락입니다. 코드는 여러 손가락을 고른 뒤 한 번에 적용하세요. 붙임줄과 연결 슬라이드는 함께 바뀝니다. 팜 뮤트는 다운으로 연주합니다.')}</p>
      <p>${t('Save each track separately. Open its .stringpart.json under String parts in Band Studio for the same prepared take. Pitch and timing stay fixed.', '수정한 파트마다 따로 저장하세요. 같은 연주로 만든 Band Studio의 기타·베이스에서 .stringpart.json을 열면 음높이와 타이밍을 유지하며 합주합니다.')}</p>
      <details><summary>${t('Credits and licenses', '모델 및 라이선스')}</summary><pre id="notices"></pre></details>
      <form method="dialog"><button>${t('Close', '닫기')}</button></form>
    </dialog>
    <dialog id="problem"><pre id="detail"></pre><form method="dialog"><button>${t('Close', '닫기')}</button></form></dialog>`;
  shell.querySelectorAll<HTMLElement>('[data-text]').forEach(n => bindText(n, texts[Number(n.dataset.text)]));
  mountStudioHeader(shell.querySelector<HTMLElement>('.studio-toolbar')!, 'strings', song);
  setupPanels();
  bindAttribute(shell.querySelector('.studio-rail')!, 'aria-label', msg('Tools', '도구'));
  bindAttribute(shell.querySelector('.studio-transport')!, 'aria-label', msg('Playback controls', '재생 제어'));
  icon('start', SkipBack, msg('Back to start', '처음으로'));
  title(el('speed'), msg('Speed', '속도'));
  document.title = song + ' · String Studio';
  el('notices').textContent = credits;
  bindAttribute(el('stage'), 'aria-label', msg('Instrument camera', '악기 카메라'));
  bindAttribute(el('time'), 'aria-label', msg('Recording time in seconds', '음원 위치 (초)'));
  icon('guide', CircleHelp, msg('Guide and credits', '도움말과 출처'));
  icon('load', FolderOpen, msg('Open part', '파트 열기'));
  icon('save', Download, msg('Save part', '파트 저장'));
  icon('reset', Focus, msg('Reset view', '시점 초기화'));
  icon('in', Plus, msg('Zoom in', '확대'));
  icon('out', Minus, msg('Zoom out', '축소'));
  icon('locate', Search, msg('Find a grip (G)', '운지 찾기 (G)'));
  bindAttribute(el('matches'), 'aria-label', msg('Matching grips', '해당 운지 목록'));
  icon('next', ChevronRight, msg('Next grip', '다음 운지'));
  icon('previous', ChevronLeft, msg('Previous grip', '이전 운지'));
  icon('nextEdit', ChevronsRight, msg('Next edited grip', '수정한 다음 운지'));
  icon('priorEdit', ChevronsLeft, msg('Previous edited grip', '수정한 이전 운지'));
  icon('barNext', ChevronRight, msg('Next bar', '다음 마디'));
  icon('barBack', ChevronLeft, msg('Previous bar', '이전 마디'));
  icon('loop', Repeat2, msg('Loop bar', '마디 반복'));
  icon('down', ArrowDown, msg('Downstroke', '다운스트로크'));
  icon('up', ArrowUp, msg('Upstroke', '업스트로크'));
  icon('undo', Undo2, msg('Undo', '실행 취소'));
  icon('redo', Redo2, msg('Redo', '다시 실행'));
  icon('restore', RotateCcw, msg('Restore original grip and stroke', '기본 운지와 피킹 복원'));
  const store = new NotificationStore();
  mountNotifications(store, shell.querySelector<HTMLElement>('.workspace')!, button('bell'));
  return new NotificationFeedback(store, detail => ({
    label: msg('Details', '상세 보기'),
    run() {
      bindText(el('detail'), detail);
      el<HTMLDialogElement>('problem').showModal();
    },
  }));
}
