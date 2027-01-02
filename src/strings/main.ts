import { Play, Pause } from 'lucide';
import { mountStudioSound } from '../band/studio-home';
import { bindText, getLocale, msg, setLocale } from '../i18n';
import { tempoTime } from '../tempo-sync';
import { bytes, stored } from '../band/embedded';
import { applyGearDefaults, stringModels } from '../band/gear/catalog';
import { at, before, type Show } from '../band/model';
import { tabStrip } from '../band/tab';
import { gripEditor } from './editor';
import { stringStage, type Angle } from './stage';
import { button, el, icon, input, layout, press, select, showPanel, title } from './ui';
import './style.css';

const params = new URL(location.href).searchParams;
setLocale(params.get('lang') === 'en' ? 'en' : 'ko', { persist: false, updateUrl: false });
const show: Show = JSON.parse(stored('project'));
applyGearDefaults(params, JSON.parse(stored('gear-defaults')));
const feedback = layout(show.title, stored('notices'));
const media = new Audio(URL.createObjectURL(new Blob([bytes('mix')], { type: show.audioType })));
media.preload = 'auto';
const time = input('time'), canvas = el<HTMLCanvasElement>('stage');
const tab = el<HTMLCanvasElement>('tab');
const notation = tabStrip(tab, show);
const player = select('player');
const shell = el('app');
const recording = (t: number) => tempoTime(t, show.sync, 'midi');
const score = (s: number) => tempoTime(s, show.sync, 'video');
const clock = (s: number) => {
  const ms = Math.floor(s * 1000);
  const two = (n: number) => String(Math.floor(n)).padStart(2, '0');
  return two(ms / 60000) + ':' + two((ms / 1000) % 60) + '.' + ('' + ms % 1000).padStart(3, '0');
};

function wait(on: boolean) {
  shell.inert = on;
  el('loading').hidden = !on;
}
const paint = () => new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done())));

async function start() {
  wait(true);
  const stage = await stringStage(canvas, show, params);
  const { session } = stage;
  for (const p of show.parts) player.add(new Option(p.name));
  const start = Number(params.get('player')) - 1;
  const fallback = Number(stored('opening-player'));
  let index = Number.isInteger(start) && show.parts[start] ? start : fallback;
  let now = Math.min(show.duration, Math.max(0, Number(params.get('time')) || 0));
  let bar = 0, grip = -1, loop = -1, raf = 0;
  media.currentTime = now;
  const frames = () => show.parts[index].frames;
  const go = (i: number) => {
    const f = frames()[Math.max(0, Math.min(frames().length - 1, i))];
    pause();
    jump(recording(f.time));
  };
  // The overview is static between track switches. Seeking only moves the native range thumb.
  const overview = el<HTMLCanvasElement>('overview');
  function drawOverview() {
    const width = overview.clientWidth, height = overview.clientHeight;
    if (!width || !height) return;
    const scale = Math.min(2, devicePixelRatio);
    overview.width = Math.round(width * scale);
    overview.height = Math.round(height * scale);
    const ctx = overview.getContext('2d')!;
    ctx.scale(scale, scale);
    const style = getComputedStyle(overview);
    const x = (t: number) => Math.round(recording(t) * width / show.duration);
    ctx.fillStyle = style.getPropertyValue('--soft-border');
    for (const t of show.bars) ctx.fillRect(x(t), 0, 1, height);
    ctx.fillStyle = style.getPropertyValue('--accent');
    ctx.globalAlpha = .72;
    const part = show.parts[index];
    for (const frame of part.frames) {
      const left = x(frame.time);
      for (const note of frame.notes) {
        const y = (part.strings - note.string + .5) * height / part.strings;
        ctx.fillRect(left, Math.round(y - 1), Math.max(1, x(frame.end) - left - 1), 2);
      }
    }
  }
  let markerKey = '';
  function marks(list: number[]) {
    const key = index + '/' + list.join(',');
    if (key === markerKey) return;
    markerKey = key;
    el('flags').replaceChildren(...list.map(i => {
      const mark = document.createElement('i');
      mark.style.left = 100 * recording(frames()[i].time) / show.duration + '%';
      return mark;
    }));
  }
  const editor = gripEditor(show, stage, feedback, pause, go, t => clock(recording(t)), marks);

  async function choose(i: number) {
    const name = await stage.select(i);
    index = i;
    player.selectedIndex = index;
    const gear = stringModels.find(m => m.id === stage.gear.strings[i]);
    el('instrument').textContent = gear?.name ?? show.parts[i].name;
    el('model').textContent = name;
    stage.resize();
    drawOverview();
    render();
  }
  player.onchange = async () => {
    const next = player.selectedIndex;
    pause();
    wait(true);
    await paint();
    try { await choose(next); }
    catch (e) {
      player.selectedIndex = index;
      feedback.fail(String(e));
    } finally {
      wait(false);
      player.focus({ preventScroll: true });
    }
  };

  function render() {
    const t = score(now);
    // Clamp round-off at a score attack after an inverse clock lookup.
    const k = before(frames(), t + 1e-8, at);
    const sample = k >= 0 ? Math.max(t, frames()[k].time) : t;
    grip = k;
    bar = Math.max(0, before(show.bars, t + 1e-8, x => x));
    stage.draw(sample);
    notation.draw(show.parts[index], sample);
    editor.update(index, grip);
    time.value = String(now);
    el('clock').textContent = clock(now);
    bindText(el('bar'), msg('Bar {0}', '{0}마디', bar + 1));
    button('barBack').disabled = bar === 0;
    button('barNext').disabled = bar === show.bars.length - 1;
  }
  function loopBar(i: number) {
    loop = i;
    press('loop', loop >= 0);
  }
  function loopStart() { return Math.max(0, recording(show.bars[loop])); }
  function loopEnd() {
    return loop + 1 === show.bars.length ? show.duration : Math.min(show.duration, recording(show.bars[loop + 1]));
  }
  function jump(s: number) {
    if (editor.pending || !Number.isFinite(s)) return;
    now = Math.max(0, Math.min(show.duration, s));
    if (loop >= 0 && (now < loopStart() || now >= loopEnd())) loopBar(-1);
    media.currentTime = now;
    render();
  }
  function tick() {
    if (media.paused) return;
    now = Math.min(media.currentTime, show.duration);
    if (loop >= 0 && now >= loopEnd()) media.currentTime = now = loopStart();
    render();
    raf = requestAnimationFrame(tick);
  }
  function pause() {
    media.pause();
    cancelAnimationFrame(raf);
    icon('play', Play, msg('Play', '재생'));
  }
  async function play() {
    if (!media.paused) return pause();
    if (now >= show.duration || media.ended) jump(loop >= 0 ? loopStart() : 0);
    try {
      await media.play();
      if (media.paused) return;
      icon('play', Pause, msg('Pause', '일시 정지'));
      cancelAnimationFrame(raf);
      tick();
    } catch (e) {
      if ((e as Error).name !== 'AbortError') feedback.fail(msg('Check audio playback.', '음원 재생을 확인하세요.'));
    }
  }
  media.onended = () => {
    pause();
    if (loop >= 0) {
      jump(loopStart());
      void play();
    } else jump(show.duration);
  };
  mountStudioSound(media);
  pause();
  time.max = String(show.duration);
  el('end').textContent = ' / ' + clock(show.duration).slice(0, -4);
  time.oninput = () => { pause(); jump(time.valueAsNumber); };
  button('start').onclick = () => { pause(); jump(0); };
  button('play').onclick = play;
  select('speed').onchange = () => { media.playbackRate = Number(select('speed').value); };
  button('loop').onclick = () => {
    loopBar(loop < 0 ? bar : -1);
    if (loop >= 0) jump(loopStart());
  };
  button('barBack').onclick = () => jump(recording(show.bars[bar - 1]));
  button('barNext').onclick = () => jump(recording(show.bars[bar + 1]));
  button('next').onclick = () => go(grip + 1);
  button('previous').onclick = () => go(grip - 1);
  tab.onclick = e => {
    const t = notation.closest(e.clientX - tab.getBoundingClientRect().left);
    if (t !== undefined) { pause(); jump(recording(t)); showPanel('grip'); }
  };
  function redraw() { if (media.paused) render(); }
  const angles = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-angle]'));
  function angle(item: HTMLButtonElement) {
    for (const b of angles) b.setAttribute('aria-pressed', String(b === item));
    stage.view(item.dataset.angle as Angle);
  }
  for (const item of angles) item.onclick = () => { angle(item); redraw(); };
  const preset = angles.find(item => item.dataset.angle === params.get('view'));
  angle(preset ?? angles[0]);
  const orbit = (dx: number, dy: number, zoom?: number) => { stage.orbit(dx, dy, zoom); redraw(); };
  const reset = () => { stage.view(); redraw(); };
  canvas.ondblclick = reset;
  button('reset').onclick = reset;
  button('in').onclick = () => orbit(0, 0, 1.18);
  button('out').onclick = () => orbit(0, 0, 1 / 1.18);
  let x = 0, y = 0;
  canvas.onpointerdown = e => {
    if (!e.isPrimary) return;
    canvas.setPointerCapture(e.pointerId);
    x = e.clientX;
    y = e.clientY;
  };
  canvas.onpointermove = e => {
    if (!canvas.hasPointerCapture(e.pointerId)) return;
    orbit(e.clientX - x, e.clientY - y);
    x = e.clientX;
    y = e.clientY;
  };
  canvas.onwheel = e => {
    e.preventDefault();
    orbit(0, 0, Math.exp(-0.0015 * e.deltaY));
  };
  const resize = new ResizeObserver(() => { stage.resize(); redraw(); });
  button('guide').onclick = () => { pause(); el<HTMLDialogElement>('help').showModal(); };
  const lang = button('lang');
  const language = () => {
    el('locale').textContent = getLocale().toUpperCase();
    title(lang, msg('Switch to Korean', '영어로 전환'));
  };
  lang.onclick = () => {
    setLocale(getLocale() === 'en' ? 'ko' : 'en', { persist: false });
    language();
    redraw();
  };
  language();

  button('save').onclick = () => {
    pause();
    const part = session.active[index];
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify(part)], { type: 'application/json' }));
    link.download = show.title.replace(/[^\p{L}\p{N} _.-]/gu, '_') + '-' + part.kind + '-' + part.track + '.stringpart.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    editor.saved();
    feedback.store.post('project', 'success', { title: msg('String part exported', '파트를 내보냈습니다') });
  };
  button('load').onclick = () => { pause(); input('file').click(); };
  input('file').onchange = async () => {
    const file = input('file').files?.[0];
    if (!file) return;
    input('file').value = '';
    pause();
    shell.inert = true;
    try {
      await feedback.run('project', msg('Fitting hands', '손 보정 중'), msg('String part opened', '파트를 열었습니다'),
        { label: msg('Review grip', '운지 확인'), run: () => { showPanel('grip'); go(grip); } }, async () => {
          await paint();
          const [track] = await session.open([file]);
          editor.loaded(track);
          await choose(track);
          const first = session.active[track].edits[0];
          if (first) go(first.frame);
        });
    } finally { shell.inert = false; }
  };

  window.addEventListener('beforeunload', e => {
    if (!editor.dirty) return;
    e.preventDefault();
    e.returnValue = true;
  });
  document.addEventListener('keydown', e => {
    if (shell.inert || document.querySelector('dialog[open]') || e.altKey) return;
    if (editor.pending) {
      if (e.key === 'Escape') button('cancel').click();
      return;
    }
    if (e.key === 'Escape' && !e.defaultPrevented && !el('inspector').hidden) {
      showPanel();
    } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      button(e.shiftKey ? 'redo' : 'undo').click();
    } else if (e.ctrlKey || e.metaKey || (e.target as HTMLElement).matches('input, select')) return;
    else if (e.key.toLowerCase() === 'g') { showPanel('grip'); button('locate').click(); }
    else if (e.code === 'Space' && !(e.target as HTMLElement).closest('button, summary')) {
      e.preventDefault();
      if (!e.repeat) void play();
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      pause();
      const step = e.key === 'ArrowLeft' ? -1 : 1;
      if (e.shiftKey) jump(now + step / 60);
      else go(grip + step);
    }
  });
  await choose(index);
  new MutationObserver(() => { drawOverview(); redraw(); })
    .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  new ResizeObserver(drawOverview).observe(overview);
  resize.observe(canvas);
  resize.observe(tab);
  wait(false);
  Object.assign(window, { strings: { show, stage, media, jump, get now() { return now; } } });
}

start().catch(error => {
  wait(false);
  Object.assign(window, { err: String(error) });
  for (const node of document.querySelectorAll<HTMLButtonElement>('button, input, select')) {
    if (node.id !== 'bell' && !node.closest('dialog')) node.disabled = true;
  }
  feedback.fail(String(error));
});
