import { bindAttribute, bindText, msg } from './i18n';
import { setButtonIcon } from './icons';
import type { StudioTransport } from './studio-transport';
import type { mountCamera } from './camera-editor';

export const playerMarkup = `
  <div id="cinema">
    <div class="upper">
      <button class="glass" id="wide"></button>
      <button class="glass" id="track-info" popovertarget="song-file">
        <span id="track-name" dir="auto"></span><small id="track-clock"></small>
      </button>
      <button class="glass" id="angles" data-glyph="camera" aria-controls="actions" aria-expanded="false"
        aria-label="${msg('Choose view','시점 선택')}" title="${msg('Choose view','시점 선택')}"></button>
      <div id="actions" class="glass" role="group" aria-label="${msg('Camera view','카메라 시점')}" hidden>
        <button id="go-auto"></button>
      </div>
    </div>
    <div class="deck glass">
      <button id="toggle-play"></button>
      <input type="range" id="scrub" min="0" step="0.001" value="0" aria-label="${msg('Playback position','재생 위치')}">
      <button id="mute"></button>
    </div>
  </div>`;

export function scrubFraction(x: number, left: number, width: number) {
  return Math.max(0, Math.min(1, (x - left) / Math.max(1, width)));
}

const idleDelay = 3200;
export function mountViewingPlayer(app: HTMLElement, camera: ReturnType<typeof mountCamera>, audio: () => StudioTransport | null) {
  const get = <T extends HTMLElement = HTMLButtonElement>(id:string) => document.getElementById(id) as T;
  const mobile = matchMedia('(max-width: 880px)');
  const layer = get<HTMLDivElement>('cinema'), stage = get<HTMLCanvasElement>('stage');
  const play = get('play'), menu = get<HTMLDivElement>('actions'), angles = get('angles');
  const expand = get('expand-view'), wide = get('wide'), roll = get('roll-toggle');
  const volume = get<HTMLInputElement>('volume'), range = get<HTMLInputElement>('scrub');
  const seek = get<HTMLInputElement>('seek'), clock = get<HTMLElement>('track-clock');
  let idle = false, full = false, active = false, playing = false, hover = false;
  let editing: boolean | undefined;
  let previousVolume = Number(volume.value) || .6;
  let timer: number | undefined, held: number | undefined, tap: PointerEvent | undefined;
  let drag: { id:number; transport:StudioTransport; resume:boolean } | undefined;

  function closeMenu() {
    menu.hidden = true;
    angles.setAttribute('aria-expanded','false');
  }
  function hide() {
    clearTimeout(timer);
    layer.classList.add('quiet');
  }
  function show() {
    clearTimeout(timer);
    layer.classList.remove('quiet');
    if (active && (full || playing) && menu.hidden && held === undefined && !drag && !hover)
      timer = window.setTimeout(hide, idleDelay);
  }
  function fullscreen(next:boolean) {
    if (full === next) return;
    full = next;
    hover = false;
    closeMenu();
    app.classList.toggle('theater',full);
    camera.setFullscreen(full);
    if (full) {
      // Embedded previews and browsers without element fullscreen use the same viewport layout.
      if (window === window.top && document.fullscreenEnabled) void app.requestFullscreen?.().catch(() => {});
    } else if (document.fullscreenElement === app) void document.exitFullscreen().catch(() => {});
    setButtonIcon(wide,full ? 'back' : 'expand');
    const label = full ? msg('Exit full screen','전체화면 닫기') : msg('Full screen','전체화면');
    bindAttribute(wide,'aria-label',label);
    bindAttribute(wide,'title',label);
    sync();
    show();
    (full || mobile.matches ? wide : expand).focus({preventScroll:true});
  }
  setButtonIcon(wide,'expand');
  bindAttribute(wide,'aria-label',msg('Full screen','전체화면'));
  bindAttribute(wide,'title',msg('Full screen','전체화면'));
  wide.onclick = () => fullscreen(!full);
  expand.onclick = () => fullscreen(true);
  document.addEventListener('fullscreenchange',() => {
    if (full && !document.fullscreenElement) fullscreen(false);
  });
  document.addEventListener('keydown',e => {
    if ((!active && !idle) || document.querySelector('dialog[open]')) return;
    if (e.key === 'Tab') show();
    if (e.key !== 'Escape' || (CSS.supports('selector(:popover-open)') && get('song-file').matches(':popover-open'))) return;
    if (!menu.hidden) { closeMenu(); angles.focus(); show(); }
    else fullscreen(false);
  });
  get('view-mode').onclick = () => { if (roll.getAttribute('aria-expanded') === 'true') roll.click(); };
  get('edit-mode').onclick = () => { if (camera.watching) camera.openEditor(); };

  // Use the editor's preset actions. In viewing mode they only affect the temporary camera.
  const presets = [...app.querySelectorAll<HTMLButtonElement>('[data-camera]')].map(source => {
    const option = document.createElement('button');
    option.id = 'go-' + source.dataset.camera;
    option.onclick = () => { source.click(); closeMenu(); show(); };
    menu.append(option);
    return {source,option};
  });
  get('go-auto').onclick = () => { camera.returnToTrack(); closeMenu(); show(); };
  angles.onclick = () => {
    if (!menu.hidden) closeMenu();
    else {
      const original = get('go-auto');
      original.hidden = idle;
      bindText(original,camera.directed ? msg('Director','자동 연출') : msg('Fixed view','고정 시점'));
      original.setAttribute('aria-pressed',String(!camera.exploring));
      for (const {source,option} of presets) {
        option.disabled = source.disabled;
        option.textContent = source.textContent;
        option.setAttribute('aria-pressed',String((idle || camera.exploring) && source.getAttribute('aria-pressed') === 'true'));
      }
      menu.hidden = false;
      angles.setAttribute('aria-expanded','true');
    }
    show();
  };
  get('toggle-play').onclick = () => { play.click(); show(); };
  get('edit-mute').onclick = get('mute').onclick = () => {
    if (volume.valueAsNumber > 0) previousVolume = volume.valueAsNumber;
    volume.valueAsNumber = volume.valueAsNumber ? 0 : previousVolume;
    volume.dispatchEvent(new Event('input'));
    show();
  };

  // Scrubbing owns the pointer through release, even over the separate MIDI overview.
  // Suspend the source once rather than rebuilding it on every movement.
  function fill() {
    const percent = 100 * range.valueAsNumber / (Number(range.max) || 1);
    range.style.setProperty('--pct',percent + '%');
  }
  function slide(x:number) {
    if (!drag || drag.transport !== audio()) return;
    const box = range.getBoundingClientRect();
    range.valueAsNumber = Number(range.max) * scrubFraction(x,box.left,box.width);
    drag.transport.seek(range.valueAsNumber);
    fill();
  }
  range.oninput = () => {
    if (!drag) { audio()?.seek(range.valueAsNumber); fill(); show(); }
  };
  range.onpointerdown = e => {
    const transport = audio();
    if (!e.isPrimary || e.button !== 0 || !transport || drag) return;
    e.preventDefault();
    range.setPointerCapture(e.pointerId);
    drag = {id:e.pointerId,transport,resume:transport.playing};
    if (drag.resume) transport.pause();
    layer.classList.add('scrubbing');
    slide(e.clientX);
  };
  range.onpointermove = e => {
    if (drag?.id === e.pointerId) { e.preventDefault(); slide(e.clientX); }
  };
  function finish(e:PointerEvent) {
    if (!drag || e.pointerId !== drag.id) return;
    const {resume,transport} = drag;
    if (e.type === 'pointerup') slide(e.clientX);
    drag = undefined;
    held = undefined;
    layer.classList.remove('scrubbing');
    if (resume && transport === audio() && !transport.playing && transport.currentTime < Number(range.max) - .01) play.click();
    show();
  }
  range.onpointerup = range.onpointercancel = range.onlostpointercapture = finish;

  layer.onpointerdown = e => {
    if (!menu.hidden && !menu.contains(e.target as Node) && !angles.contains(e.target as Node)) closeMenu();
    held = e.pointerId;
    show();
  };
  function release(e:PointerEvent) {
    if (held === e.pointerId) { held = undefined; show(); }
  }
  window.addEventListener('pointerup',release);
  window.addEventListener('pointercancel',release);
  stage.addEventListener('pointerdown',e => {
    tap = active && e.isPrimary && e.button === 0 ? e : undefined;
  });
  stage.addEventListener('pointermove',e => {
    if (tap && Math.hypot(e.clientX-tap.clientX,e.clientY-tap.clientY) > 6) tap = undefined;
  });
  stage.addEventListener('pointercancel',() => { tap = undefined; });
  stage.addEventListener('pointerup',e => {
    if (idle && !menu.hidden) closeMenu();
    if (active && tap?.pointerId === e.pointerId) {
      hover = false;
      if (!menu.hidden) { closeMenu(); show(); }
      else if (layer.classList.contains('quiet')) show();
      else hide();
    }
    tap = undefined;
  });
  window.addEventListener('pointermove',e => {
    if (!active || e.pointerType !== 'mouse' || e.buttons) return;
    const box = stage.getBoundingClientRect();
    const near = e.clientY > box.bottom-95 || e.clientY < box.top+84;
    if (near !== hover) { hover = near; show(); }
  });
  document.addEventListener('mouseleave',() => { if (hover) { hover = false; show(); } });

  let muted: boolean | undefined, lastTime = '';
  function sync(reviewPlaying=false) {
    const empty = mobile.matches && !get('stage-empty').hidden;
    if (idle !== empty) {
      idle = empty;
      app.classList.toggle('idle-view',idle);
      closeMenu();
      show();
    }
    const unavailable = idle && presets.every(({source}) => source.disabled);
    if (angles.disabled !== unavailable) angles.disabled = unavailable;
    const ready = !play.disabled && stage.classList.contains('directed') && get('panel-export').hidden;
    const compact = ready && mobile.matches && camera.watching && !full;
    if (expand.disabled === ready) expand.disabled = !ready;
    if (app.classList.contains('loaded') !== (ready && mobile.matches))
      app.classList.toggle('loaded',ready && mobile.matches);
    if (app.classList.contains('compact') !== compact) app.classList.toggle('compact',compact);
    if (muted !== (volume.valueAsNumber === 0)) {
      muted = volume.valueAsNumber === 0;
      for (const button of [get('mute'),get('edit-mute')]) {
        setButtonIcon(button,muted ? 'mute' : 'sound');
        bindAttribute(button,'aria-label',muted ? msg('Unmute','소리 켜기') : msg('Mute','소리 끄기'));
      }
    }
    if (active !== (full || compact)) {
      active = full || compact;
      hover = false;
      closeMenu();
      show();
    }
    if (editing !== !camera.watching) {
      editing = !camera.watching;
      get('view-mode').setAttribute('aria-pressed',String(!editing));
      get('edit-mode').setAttribute('aria-pressed',String(editing));
    }
    if (!active) return;
    const next = drag?.resume ?? (reviewPlaying || !!audio()?.playing);
    const toggle = get('toggle-play');
    if (playing !== next || !toggle.dataset.icon) {
      playing = next;
      setButtonIcon(toggle,playing ? 'pause' : 'play');
      bindAttribute(toggle,'aria-label',playing ? msg('Pause','일시정지') : msg('Play','재생'));
      show();
    }
    if (range.max !== seek.max || (!drag && range.value !== seek.value)) {
      range.max = seek.max;
      range.value = seek.value;
      fill();
    }
    const time = get('current-time').textContent + ' / ' + get('duration').textContent;
    if (lastTime !== time) {
      clock.textContent = lastTime = time;
      range.setAttribute('aria-valuetext',time);
    }
  }
  return {sync, get mobile() { return mobile.matches; }};
}
