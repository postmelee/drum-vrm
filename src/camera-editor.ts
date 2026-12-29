import { CameraHistory } from './camera-history';
import { bindText, msg, onLocaleChange, translate } from './i18n';
import { cameraAt, frameLenses, mobileViewingScale, viewingScale } from './camera-framing';
import { boundaryStart, direct, focusForShot, lenses, minimumShot, newTake, regenerate, shotIndex, shutterTime, styles,
  type CameraTrack, type CrashFocus, type Lens, type Shot, type Style } from './camera-track';
import { outputAtSong, songAtOutput, outputDuration } from './studio-time';
import type { DrumScene, SceneViewState } from './scene';
import type { PerformancePlan } from './types';

const names: Record<Lens,string> = {
  wide:msg('Wide','전체'), hero:msg('Three-quarter','사선'), left:msg('Left angle','왼쪽 사선'),
  right:msg('Right angle','오른쪽 사선'), face:msg('Portrait','인물'), high:msg('Overhead','상단'),
  snare:msg('Hands','손'),fill:msg('Shoulder','어깨 너머'),pedal:msg('Pedal','페달'),
  down:msg('High angle','하이 앵글'),rear:msg('Rear','후면'),front:msg('Front','정면'),
  crashFocus:msg('Crash focus','크래시 초점'),
};
const presets: Record<Style,string> = {
  live:msg('Live','라이브'), cinematic:msg('Cinematic','시네마틱'), drums:msg('Drum cam','드럼 캠'), fixed:msg('Fixed','고정'),
};

const edges = ['start','end'] as const;
const steps = [-.05,.05] as const;
const adjustments = edges.map((edge,i) => `
  <div class="camera-step camera-mobile">
    <span>${i ? msg('End','끝') : msg('Start','시작')} <output id="camera-${edge}-time"></output></span>
    ${steps.map((step,j) => `<button id="camera-${edge}-${j}" aria-label="${msg('{0} boundary {1} ms','{0} 경계 {1}밀리초',i ? msg('End','끝') : msg('Start','시작'),step*1000)}">${j ? '+' : '−'}50 ms</button>`).join('')}
  </div>`).join('');

export const cameraMarkup = `
<div id="camera-editor" hidden>
  <div class="shot-row">
    <button id="camera-toggle" aria-expanded="true" aria-controls="camera-tools">${msg('Camera','카메라')}</button>
    <div id="camera-lane"><div id="camera-strip"></div><i></i></div>
  </div>
  <fieldset id="camera-tools" aria-label="${msg('Camera editing','카메라 편집')}">
    <span class="camera-history">
      <button id="camera-undo" data-glyph="undo" disabled aria-keyshortcuts="Meta+Z Control+Z"
        aria-label="${msg('Undo camera edit','카메라 실행 취소')}" title="${msg('Undo camera edit (⌘/Ctrl+Z)','카메라 실행 취소 (⌘/Ctrl+Z)')}"></button>
      <button id="camera-redo" data-glyph="redo" disabled aria-keyshortcuts="Meta+Shift+Z Control+Shift+Z Control+Y"
        aria-label="${msg('Redo camera edit','카메라 다시 실행')}" title="${msg('Redo camera edit (⌘/Ctrl+Shift+Z)','카메라 다시 실행 (⌘/Ctrl+Shift+Z)')}"></button>
    </span>
    <div id="camera-style-options" class="camera-options">
    <label>${msg('Style','스타일')} <select id="camera-style">${styles.map(s=>`<option value="${s}">${presets[s]}</option>`).join('')}</select></label>
    <label>${msg('Intensity','강도')} <input id="camera-strength" type="range" min="0" max="100"></label>
    <small class="camera-mobile">${msg('Changing style or intensity replaces all unlocked shots.','스타일이나 강도를 바꾸면 잠그지 않은 컷을 다시 만듭니다.')}</small>
    </div>
    <button id="camera-generate" title="${msg('Try a new take for all unlocked shots, including manual edits','잠근 구간만 남기고 수동 편집을 포함한 나머지를 매번 다르게 연출합니다')}">${msg('Regenerate','자동 생성')}</button>
    <button id="camera-edit" class="camera-mobile" aria-haspopup="dialog">${msg('Edit shot','컷 편집')}</button>
    <button id="camera-settings" class="camera-mobile" aria-haspopup="dialog">${msg('Style…','연출 설정')}</button>
    <div id="camera-shot-options" class="camera-options">
    <div class="camera-nav camera-mobile">
      <button id="camera-prev">${msg('Previous','이전 컷')}</button>
      <output id="camera-number"></output>
      <button id="camera-next">${msg('Next','다음 컷')}</button>
    </div>
    <label>${msg('Shot','구도')} <select id="camera-lens">
      <option value="custom" disabled>${msg('Custom','사용자 지정')}</option>
      ${lenses.map(l=>`<option value="${l}">${names[l]}</option>`).join('')}
    </select></label>
    <button id="camera-focus-toggle" popovertarget="camera-focus" hidden>${msg('Focus…','초점 설정')}</button>
    <div id="camera-focus" hidden>
      <label>${msg('Crash','크래시')} <select id="camera-piece">
        <option value="crash">${msg('Left','왼쪽')}</option>
        <option value="crashRight">${msg('Right','오른쪽')}</option>
      </select></label>
      <label>${msg('Focus at (s)','초점 시작 (초)')} <input id="camera-at" type="number" step="0.001"></label>
      <button id="camera-here">${msg('At playhead','현재 위치')}</button>
      <label>${msg('Duration (s)','전환 (초)')} <input id="camera-pull" type="number" min="0.1" max="2" step="0.05"></label>
      <label>${msg('Blur','흐림')} <input id="camera-blur" type="range" min="0" max="100"></label>
    </div>
    <button id="camera-split">${msg('Split','분할')}</button>
    <button id="camera-lock" aria-pressed="false">${msg('Lock','잠금')}</button>
    <button id="camera-delete">${msg('Delete','삭제')}</button>
    <button id="camera-save">${msg('Save view','시점 저장')}</button>
    <button id="camera-from">${msg('Set start','시작 지정')}</button>
    <button id="camera-to">${msg('Set end','끝 지정')}</button>
    ${adjustments}
    </div>
  </fieldset>
</div>`;

const get = <T extends HTMLElement = HTMLButtonElement>(name:string) =>
  document.getElementById('camera-'+name) as T;

export function mountCamera(scene: DrumScene, seek:(time:number)=>void, invalidate:()=>void, pause:()=>void, focusShot:(time:number)=>void) {
  const editor = get('editor'), tools = get<HTMLFieldSetElement>('tools');
  const lane = get('lane'), strip = get('strip'), marker = lane.querySelector('i')!;
  const preset = get<HTMLSelectElement>('style'), strength = get<HTMLInputElement>('strength');
  const lens = get<HTMLSelectElement>('lens'), auto = get('auto');
  const focusTools = get<HTMLDivElement>('focus'), piece = get<HTMLSelectElement>('piece');
  const at = get<HTMLInputElement>('at'), pull = get<HTMLInputElement>('pull'), blur = get<HTMLInputElement>('blur');
  const history = new CameraHistory();
  const context = get<HTMLDivElement>('context'), pin = get('pin'), keep = get('keep');
  const unlock = get('unlock'), revert = get('revert');
  const directed = get<HTMLInputElement>('directed'), fixed = get<HTMLInputElement>('fixed');
  const sheet = get<HTMLDialogElement>('sheet');
  const mobile = matchMedia('(max-width: 880px)');
  const focusToggle = get('focus-toggle');
  function focusLayout() {
    if (mobile.matches) focusTools.removeAttribute('popover');
    else focusTools.setAttribute('popover','auto');
  }
  focusLayout();
  mobile.addEventListener('change',focusLayout);
  focusTools.onbeforetoggle = event => {
    if (event.newState !== 'open') return;
    pause();
    const box = focusToggle.getBoundingClientRect();
    focusTools.style.left = Math.min(innerWidth-354,Math.max(8,box.left-130))+'px';
    focusTools.style.top = Math.max(8,box.top-204)+'px';
  };
  const stage = document.getElementById('stage')!;
  const roll = document.getElementById('roll-toggle')!;
  const outputPanel = document.getElementById('panel-export')!;
  let watching = false, exploring = false, previewOnly = false;
  let fixedView: SceneViewState | undefined;
  let draft: Shot | undefined;
  let track: CameraTrack | undefined, score: PerformancePlan | undefined;
  let frame: ReturnType<typeof frameLenses>;
  let time = 0, end = 0, scale = 1, scroll = 0, selected = -1;
  const until = (i:number) => track!.shots[i+1]?.start ?? end;
  const index = () => shotIndex(track!.shots,time);
  const current = () => track!.shots[index()];
  const active = () => !!track?.enabled;
  const watchScale = (shot:Shot) => active() && !shot.from
    ? (mobile.matches ? mobileViewingScale : viewingScale)[shot.lens] : 1;
  const inStudio = () => !stage.closest('#landing');
  const apply = (t:number) => {
    if (!inStudio() || !track?.enabled || exploring || scene.editingKit) {
      scene.setCrashFocus();
      return;
    }
    const i = shotIndex(track.shots,t);
    if (watching) scene.setViewingScale(watchScale(track.shots[i]));
    scene.setViewState(cameraAt(track.shots[i],until(i),t,frame));
    scene.setCrashFocus(track.shots[i].focus,t);
  };
  // A temporary orbit never becomes the saved fixed view or a shot edit.
  function projectView() {
    if (!exploring) return scene.getViewState();
    return fixedView ?? cameraAt(current(),until(index()),time,frame);
  }
  function returnToTrack() {
    if (!exploring) return;
    const original = projectView();
    exploring = false;
    scene.setViewState(original);
    if (active()) scene.setCrashFocus(current().focus,time);
    scene.setViewingScale(watchScale(current()));
    for (const button of document.querySelectorAll<HTMLButtonElement>('[data-camera]'))
      button.setAttribute('aria-pressed',String(button.dataset.camera === fixedView?.view));
  }
  let fullscreen = false;
  function updateContext() {
    context.hidden = !track || tools.disabled;
    const shot = track && current();
    if (draft !== shot) draft = undefined;
    // Directed and fixed video use the same frame, including during inspection.
    const framed = !!track && !scene.editingKit && inStudio();
    const watch = framed && (!tools.disabled || previewOnly) && outputPanel.hidden
      && (fullscreen || (mobile.matches && roll.getAttribute('aria-expanded') === 'false'));
    if (watch !== watching || stage.classList.contains('directed') !== framed) {
      returnToTrack();
      watching = watch;
      if (watch && shot) scene.setViewingScale(watchScale(shot));
      fixedView = watch && !active() ? scene.getViewState() : undefined;
      stage.classList.toggle('watching',watch);
      stage.classList.toggle('directed',framed);
      scene.resize();
    }
    directed.checked = active();
    fixed.checked = !!track && !active();
    get<HTMLFieldSetElement>('output').disabled = !track || tools.disabled;
    if (!shot) return;
    pin.hidden = watching || !draft || shot.locked;
    unlock.hidden = watching || !shot.locked;
    keep.hidden = watching || !!draft || !shot.manual || shot.locked || !active();
    revert.hidden = watching || active();
    context.toggleAttribute('data-edited',!watching && (!!draft || !keep.hidden));
    const label = watching ? msg('Viewing · View not saved','감상 모드 · 시점 저장 안 함')
      : draft ? msg('View changed','구도 변경됨')
      : !active() ? msg('Fixed view','고정 시점')
      : shot.locked ? msg('Shot locked','컷 잠김')
      : !keep.hidden ? msg('Edited shot','편집한 컷')
      : msg('Drag to frame a shot','화면을 드래그해 구도 조정');
    const state = get<HTMLSpanElement>('state');
    if (state.textContent !== translate(label)) bindText(state,label);
    const lock = get('lock');
    bindText(lock,shot.locked ? msg('Unlock','잠금 해제')
      : !active() ? msg('Pin to shot','이 컷에 고정') : msg('Lock','잠금'));
    lock.setAttribute('aria-pressed',String(shot.locked));
  }
  function mode(enabled:boolean) {
    if (enabled || !track) draft = undefined;
    if (track) track.enabled = enabled;
    if (!active()) scene.setCrashFocus();
    auto.setAttribute('aria-pressed',String(active()));
    updateContext();
    if (active()) {
      for (const button of document.querySelectorAll('[data-camera]')) button.setAttribute('aria-pressed','false');
      apply(time);
    }
  }
  function select() {
    if (!track) return;
    marker.style.left = (outputAtSong(time)*scale-scroll)+'px';
    const i = index(), shot = track.shots[i];
    get('split').disabled = shot.locked || time-shot.start < minimumShot || until(i)-time < minimumShot;
    if (selected === i) return;
    const previous = strip.children[selected] as HTMLElement | undefined;
    if (previous) { previous.removeAttribute('aria-current'); previous.tabIndex = -1; }
    strip.children[i]?.setAttribute('aria-current','true');
    (strip.children[i] as HTMLElement).tabIndex = 0;
    selected = i;
    updateContext();
    lens.value = shot.from && !shot.focus ? 'custom' : shot.lens;
    lens.disabled = shot.locked;
    focusToggle.hidden = !shot.focus;
    if (!shot.focus && focusTools.matches(':popover-open')) focusTools.hidePopover();
    focusTools.hidden = !shot.focus;
    if (shot.focus) {
      piece.value = shot.focus.piece;
      at.min = outputAtSong(Math.min(shot.focus.at,shot.start)).toFixed(3);
      at.max = outputAtSong(Math.max(shot.focus.at,until(i)-.001)).toFixed(3);
      at.value = outputAtSong(shot.focus.at).toFixed(3);
      pull.valueAsNumber = shot.focus.duration;
      blur.valueAsNumber = shot.focus.blur*100;
      for (const control of [piece,at,pull,blur,get('here')]) control.disabled = shot.locked;
    }
    for (const name of ['save','from','to']) get(name).disabled = shot.locked;
    get('delete').disabled = shot.locked || !!(track.shots[i-1] ?? track.shots[1])?.locked || track.shots.length === 1;
    get('prev').disabled = i === 0;
    get('next').disabled = i === track.shots.length-1;
    get('number').textContent = `${i+1} / ${track.shots.length}`;
    edges.forEach((edge,n) => {
      const boundary = i+n, at = track!.shots[boundary]?.start ?? end;
      get(edge+'-time').textContent = outputAtSong(at).toFixed(3)+' s';
      steps.forEach((delta,j) => {
        get(edge+'-'+j).disabled = boundaryStart(track!.shots,end,boundary,at+delta) === undefined;
      });
    });
  }
  function moveBoundary(i:number, proposed:number, side:'start'|'end'='start') {
    if (!track || tools.disabled) return;
    const shots = track.shots, start = boundaryStart(shots,end,i,proposed);
    if (start === undefined) return;
    edit(() => {
      shots[i].start = start;
      // Keep a reachable marker when trimming past a hit. A previous split
      // can intentionally carry a focus transition across both fragments.
      const left = shots[i-1].focus, right = shots[i].focus;
      if (left?.at !== right?.at) {
        if (left && left.at >= start) left.at = Math.max(shots[i-1].start,start-left.duration);
        if (right && right.at < start) right.at = start;
      }
      shots[i-1].manual = shots[i].manual = true;
      // Preview just inside the shot being edited, even at a right edge.
      time = start + (side === 'start' ? .001 : -.001);
      seek(outputAtSong(time));
    });
  }
  edges.forEach((edge,n) => steps.forEach((delta,j) => {
    get(edge+'-'+j).onclick = () => {
      const i = index()+n, shot = track?.shots[i];
      if (shot) moveBoundary(i,shot.start+delta,edge);
    };
  }));
  function adjacent(delta:number) {
    const next = strip.children[index()+delta] as HTMLButtonElement | undefined;
    next?.click();
    if (next) focusShot(outputAtSong(time));
  }
  get('prev').onclick = () => adjacent(-1);
  get('next').onclick = () => adjacent(1);
  function changeFocus(change:(focus:CrashFocus)=>void) {
    if (!track || tools.disabled || !current().focus || current().locked) return;
    edit(() => {
      const shot = current();
      change(shot.focus!);
      shot.manual = true;
    });
  }
  function setFocusTime(value:number) {
    if (!Number.isFinite(value)) { render(); return; }
    changeFocus(f => {
      f.at = Math.max(current().start, Math.min(value,until(index())-.001));
      time = f.at;
      seek(outputAtSong(time));
    });
  }
  piece.onchange = () => changeFocus(f=>{f.piece = piece.value as CrashFocus['piece'];});
  at.onchange = () => setFocusTime(songAtOutput(at.valueAsNumber));
  get('here').onclick = () => setFocusTime(time);
  pull.onchange = () => {
    if (!Number.isFinite(pull.valueAsNumber)) { render(); return; }
    changeFocus(f=>{f.duration = Math.max(.1,Math.min(2,pull.valueAsNumber));});
  };
  blur.oninput = () => {
    if (!active()) return;
    const shot = current();
    if (shot.focus && !shot.locked) scene.setCrashFocus({...shot.focus,blur:blur.valueAsNumber/100},time);
  };
  blur.onchange = () => changeFocus(f=>{f.blur = blur.valueAsNumber/100;});

  function focusMarker(button: HTMLButtonElement, shot: Shot, stop: number) {
    const focus = shot.focus;
    if (!focus || focus.at < shot.start || focus.at >= stop) return;
    const marker = document.createElement('span');
    marker.className = 'focus-point';
    if (!shot.locked) marker.title = translate(msg('Drag to move focus change','드래그해 초점 전환 시점 조절'));
    marker.style.left = (focus.at-shot.start)*scale+'px';
    button.append(marker);
    if (shot.locked) return;
    marker.onclick = e => e.stopPropagation();
    marker.onpointerdown = e => {
      if (tools.disabled) return;
      e.preventDefault();
      pause();
      marker.setPointerCapture(e.pointerId);
      const proposed = (x:number) => Math.max(shot.start,Math.min(stop-.001,focus.at+(x-e.clientX)/scale));
      marker.onpointermove = ev => { marker.style.left = (proposed(ev.clientX)-shot.start)*scale+'px'; };
      marker.onpointercancel = () => { marker.onpointermove = null; marker.style.left = (focus.at-shot.start)*scale+'px'; };
      marker.onpointerup = ev => {
        marker.onpointermove = null;
        time = focus.at;
        seek(outputAtSong(time));
        if (Math.abs(ev.clientX-e.clientX) >= 2) setFocusTime(proposed(ev.clientX));
        else {
          marker.style.left = (focus.at-shot.start)*scale+'px';
          if (!active()) { mode(true); invalidate(); }
        }
      };
    };
  }
  function render() {
    selected = -1;
    strip.replaceChildren();
    editor.hidden = !track;
    get('undo').disabled = !history.canUndo;
    get('redo').disabled = !history.canRedo;
    get('generate').disabled = !track || track.shots.every(shot => shot.locked);
    if (!track) return;
    for (const [i,shot] of track.shots.entries()) {
      const button = document.createElement('button');
      const label = translate(shot.from && !shot.focus ? msg('Custom','사용자 지정') : names[shot.lens]);
      button.tabIndex = -1;
      const width = (until(i)-shot.start)*scale;
      const mark = shot.locked ? '◆' : shot.manual ? '•' : '';
      const compact = width < label.length*8+14;
      button.textContent = compact ? mark || (width >= 19 ? label[0] : '') : mark+label;
      button.onkeydown = event => {
        if (event.altKey || !['ArrowLeft','ArrowRight'].includes(event.key)) return;
        event.preventDefault();
        const next = strip.children[i+(event.key==='ArrowRight'?1:-1)] as HTMLButtonElement | undefined;
        next?.click(); next?.focus({preventScroll:true});
      };
      button.title = `${outputAtSong(shot.start).toFixed(3)} – ${outputAtSong(until(i)).toFixed(3)} s · ${label}`;
      button.setAttribute('aria-label',button.title+(shot.locked ? translate(msg(' locked',' 잠김')) : ''));
      button.style.left = outputAtSong(shot.start)*scale+'px';
      button.style.width = (until(i)-shot.start)*scale+'px';
      button.onclick = () => {
        if (tools.disabled) return;
        time = shot.start + .001;
        seek(outputAtSong(time));
        if (!active()) { mode(true); invalidate(); }
        select();
      };
      strip.append(button);
      focusMarker(button,shot,until(i));
      if (!i || shot.locked || track.shots[i-1].locked) continue;
      const handle = document.createElement('span');
      handle.className = 'cut';
      handle.title = translate(msg('Drag boundary or use Alt + arrows','경계 드래그 또는 Alt + 방향키'));
      button.append(handle);
      button.setAttribute('aria-keyshortcuts','Alt+ArrowLeft Alt+ArrowRight');
      const before = track.shots[i-1];
      button.addEventListener('keydown', e => {
        if (!e.altKey || !['ArrowRight','ArrowLeft'].includes(e.key)) return;
        e.preventDefault();
        moveBoundary(i,shot.start+(e.key==='ArrowRight'?.05:-.05));
        (strip.children[i] as HTMLElement).focus({preventScroll:true});
      });
      handle.onpointerdown = e => {
        if (tools.disabled) return;
        e.preventDefault();
        handle.setPointerCapture(e.pointerId);
        const start = e.clientX;
        const moved = (x:number) => Math.abs(x-start) >= (e.pointerType === 'touch' ? 5 : 1);
        const prev = strip.children[i-1] as HTMLElement;
        const preview = (delta:number) => {
          const x = Math.min(until(i)-minimumShot,Math.max(before.start+minimumShot,shot.start+delta/scale));
          prev.style.width = (x-before.start)*scale+'px';
          button.style.left = outputAtSong(x)*scale+'px';
          button.style.width = (until(i)-x)*scale+'px';
        };
        handle.onpointermove = ev => preview(moved(ev.clientX) ? ev.clientX-start : 0);
        handle.onpointercancel = () => { preview(0); handle.onpointermove = null; };
        handle.onpointerup = ev => {
          handle.onpointermove = null;
          if (moved(ev.clientX)) moveBoundary(i,shot.start+(ev.clientX-start)/scale);
          else preview(0);
        };
      };
    }
    select();
  }
  function state() {
    return {track:track!, inspection:active() ? undefined : scene.getViewState()};
  }
  function edit(change: () => void, activate = true) {
    if (!track || tools.disabled) return;
    history.edit(state(), () => {
      change();
      if (activate) mode(true);
    });
    render();
    if (activate) invalidate();
  }
  function syncSettings() {
    preset.value = track!.style;
    strength.valueAsNumber = track!.strength*100;
  }
  function restore(direction: 'undo' | 'redo') {
    if (!track || tools.disabled) return;
    const saved = history.restore(state(),direction);
    if (!saved) return;
    track = saved.track;
    syncSettings();
    if (saved.inspection) {
      scene.setViewState(saved.inspection);
      for (const button of document.querySelectorAll<HTMLButtonElement>('[data-camera]'))
        button.setAttribute('aria-pressed',String(button.dataset.camera === saved.inspection.view));
    }
    mode(track.enabled);
    render();
    invalidate();
  }
  get('undo').onclick = () => restore('undo');
  get('redo').onclick = () => restore('redo');
  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.isComposing || event.altKey || !(event.metaKey || event.ctrlKey)
      || tools.disabled || !tools.getClientRects().length) return;
    const target = event.target;
    if (target instanceof HTMLElement && (target.isContentEditable || target.closest('textarea, #inspector, [role="textbox"], input:not([type="range"])'))) return;
    const key = event.key.toLowerCase();
    const direction = key === 'z' ? (event.shiftKey ? 'redo' : 'undo')
      : key === 'y' && event.ctrlKey && !event.shiftKey ? 'redo' : undefined;
    if (!direction || get(direction).disabled) return;
    event.preventDefault();
    restore(direction);
  });
  function generate(vary:boolean) {
    if (!score || !track) return;
    const style = preset.value as Style, intensity = strength.valueAsNumber/100;
    const shots = vary ? newTake(score,{...track,style,strength:intensity})
      : regenerate(direct(score,style,intensity),track.shots);
    edit(() => { Object.assign(track!, {style, strength:intensity, shots}); });
  }
  get('generate').onclick = () => generate(true);
  preset.onchange = strength.onchange = () => generate(false);
  get('toggle').onclick = () => {
    lane.hidden = tools.hidden = !tools.hidden;
    get('toggle').setAttribute('aria-expanded',String(!tools.hidden));
    updateContext();
    if (!tools.hidden) focusMobile();
  };
  function focusMobile() {
    if (mobile.matches && track && !tools.closest('[hidden]')) focusShot(outputAtSong(time));
  }
  roll.addEventListener('click', () => { updateContext(); focusMobile(); });
  function openEditor() {
    if (roll.getAttribute('aria-expanded') === 'false') roll.click();
    if (tools.hidden) get('toggle').click();
  }
  // Use the desktop controls in the modal too, keeping one set of values and handlers.
  for (const [button,options] of [['views','view'],['edit','shot'],['settings','style']]) {
    const group = get<HTMLDivElement>(options+'-options');
    const home = document.createComment(options);
    group.before(home);
    get(button).onclick = () => {
      if (button === 'edit') focusMobile();
      if (!watching || button !== 'views') pause();
      get('sheet-title').textContent = get(button).textContent;
      sheet.append(group);
      sheet.addEventListener('close',() => home.after(group),{once:true});
      sheet.showModal();
    };
  }
  sheet.onclick = e => {
    const button = (e.target as Element).closest('button');
    if (button && !button.closest('.camera-nav,.camera-step,#camera-focus')) sheet.close();
    if (e.target === sheet && e.clientY < sheet.getBoundingClientRect().top) sheet.close();
  };
  mobile.addEventListener('change',() => {
    sheet.close();
    updateContext();
    if (watching && !exploring && track) scene.setViewingScale(watchScale(current()));
  });
  directed.onchange = fixed.onchange = () => {
    pause();
    mode(directed.checked);
    invalidate();
  };
  auto.onclick = () => { mode(!active()); invalidate(); };
  function preview() {
    if (!inStudio()) return;
    if (!track || auto.disabled) return;
    scene.setCrashFocus();
    if (watching) {
      exploring = true;
      updateContext();
      return;
    }
    pause();
    draft = current();
    mode(false);
    invalidate();
  }
  scene.onOrbit(preview);
  revert.onclick = () => { mode(true); invalidate(); };
  function pinView() {
    if (!track || active() || current().locked || tools.disabled) return;
    const view = scene.getViewState();
    // Undo returns to the directed shot, before the temporary inspection.
    mode(true);
    edit(() => {
      const shot = current();
      shot.from = shot.to = view;
      shot.manual = shot.locked = true;
    });
  }
  pin.onclick = pinView;
  keep.onclick = () => edit(() => { current().locked = true; }, false);
  unlock.onclick = () => edit(() => { current().locked = false; }, false);
  get('lock').onclick = () => {
    if (!active() && !current().locked) pinView();
    else edit(() => { current().locked = !current().locked; }, false);
  };
  lens.onchange = () => edit(() => {
    const shot = current();
    shot.lens = lens.value as Lens;
    if (shot.lens === 'crashFocus') shot.focus = focusForShot(score!,shot.start,until(index()),time);
    else delete shot.focus;
    delete shot.from; delete shot.to;
    shot.manual = true;
  });
  for (const name of ['save','from','to']) get(name).onclick = () => edit(() => {
    const shot = current(), view = scene.getViewState(), stop = until(index());
    const first = cameraAt(shot,stop,shot.start,frame), last = cameraAt(shot,stop,stop,frame);
    shot.from = name === 'to' ? first : view;
    shot.to = name === 'from' ? last : view;
    shot.manual = true;
  });
  get('split').onclick = () => edit(() => {
    const i = index(), shot = current(), stop = until(i);
    const first = cameraAt(shot,stop,shot.start,frame), middle = cameraAt(shot,stop,time,frame);
    const last = cameraAt(shot,stop,stop,frame);
    shot.manual = true;
    shot.from = first; shot.to = middle;
    track!.shots.splice(i+1,0,{...structuredClone(shot),start:time,from:middle,to:last});
  });
  get('delete').onclick = () => edit(() => {
    const i = index(), shots = track!.shots;
    const [removed] = shots.splice(i,1);
    if (!i) shots[0].start = removed.start;
    shots[Math.max(0,i-1)].manual = true;
  });
  onLocaleChange(render);
  const reframe = () => {
    frame = frameLenses(scene.getCameraBody(),scene.getKitLayout(),score);
    apply(time);
  };
  return {
    apply, reframe, projectView, returnToTrack,
    openEditor,
    get watching() { return watching; },
    get exploring() { return exploring; },
    get directed() { return active(); },
    setFullscreen(value:boolean) {
      fullscreen = value;
      updateContext();
      scene.resize();
    },
    manual:preview,
    snapshot:()=>track && structuredClone(track),
    shutter:(center:number,sample:number)=>shutterTime(track,center,sample),
    setTime(output:number) { time = songAtOutput(output); select(); },
    focusMobile,
    disable(value:boolean, allowViewing=false) {
      previewOnly=allowViewing;
      if (value) sheet.close();
      get('views').disabled = value;
      auto.disabled = value || !track;
      tools.disabled = value;
      lane.inert = value;
      updateContext();
    },
    viewport(label:number, pixels:number, left:number) {
      get('toggle').style.width = label+'px';
      scroll = left;
      strip.style.transform = 'translateX('+(-left)+'px)';
      if (scale !== pixels) { scale = pixels; render(); }
      else select();
    },
    replan(plan:PerformancePlan) {
      if (!track) return false;
      history.clear();
      score = plan;
      end = songAtOutput(outputDuration(plan));
      const kept = track.shots.filter(shot => shot.start <= end-minimumShot);
      for (const shot of kept) if (shot.focus && shot.focus.at > end) shot.focus.at = end-minimumShot;
      track.shots = regenerate(direct(plan,track.style,track.strength),kept);
      reframe();
      render();
      return true;
    },
    load(plan?:PerformancePlan, saved?:CameraTrack, legacy=false) {
      history.clear();
      exploring = false;
      fixedView = undefined;
      score = plan;
      if (plan) {
        end = songAtOutput(outputDuration(plan));
        const style = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'fixed' : 'live';
        track = saved ?? {enabled:!legacy,style,strength:.7,shots:direct(plan,style,.7)};
        syncSettings();
        reframe();
      } else track = undefined;
      mode(active()); render();
    },
  };
}
