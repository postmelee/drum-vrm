import { groupWindow } from '../../src/band/crowd/withdrawal.ts';
import { makeRimScene } from './rim-scene.mjs';

const el = id => document.getElementById(id);
const tr = (ko, en) => (document.documentElement.lang === 'ko' ? ko : en);
const pad = (x, n = 2) => String(x).padStart(n, '0');
function clock(t) {
  const n = Math.round(t * 1000);
  return pad(Math.floor(n / 60000)) + ':' + pad(Math.floor(n / 1000) % 60) + '.' + pad(n % 1000, 3);
}
const names = {
  title: ['모시핏 · 양손 접촉', 'Pit catches'],
  palms: ['손바닥', 'Palms'],
  side: ['옆에서', 'Side'],
  relay: ['뒷줄까지', 'Chain'],
  lang: ['EN', '한국어'],
  ghosts: ['주변 관객', 'Nearby'],
  natural: ['실제 옷 색', 'Original colors'],
  guard: ['받는 사람', 'Catcher'],
  visitor: ['밀려오는 사람', 'Visitor'],
  rear: ['뒷줄', 'Back rows'],
  start: ['두 손 접촉', 'Touch'],
  time: ['최대 압축', 'Compression'],
  end: ['손 놓기', 'Release'],
  tip: [
    '초록 구간은 양손이 닿는 시간, 주황 선은 가장 깊이 받아낸 순간, 보라 선은 뒷사람에게 힘이 전달된 순간입니다. 보라색 버튼은 양손 접촉 후 각 단계의 첫 반응까지 걸린 시간입니다.',
    'The green band marks two-hand contact. Orange marks peak compression. Purple ticks show when force reaches the next people. The purple buttons show the delay from first touch to the first response at each depth.',
  ],
  clipHelp: [
    'GLB는 이 장면에서 힘을 주고받은 사람만 현재 옷 색으로 저장합니다. 소리 없이 원래 속도로 한 번 재생하는 클립입니다.',
    'GLB saves the people involved in this catch with the current shirt colors. The silent clip plays once at the original speed.',
  ],
  keys: [
    '드래그로 회전 · 휠로 확대 · 1 2 3으로 시점 전환 · ← → 한 프레임 이동 · Shift와 ← →로 장면 변경 · 스페이스로 재생',
    'Drag to orbit · Scroll to zoom · 1 2 3 to switch views · ← → to step · Shift + ← → to switch events · Space to play',
  ],
};
const labels = {
  stage: ['양손 접촉 장면. 드래그로 회전하거나 확대할 수 있습니다.', '3D catch, drag to orbit and scroll to zoom'],
  prev: ['이전 장면', 'Previous catch'],
  next: ['다음 장면', 'Next catch'],
  event: ['장면 선택', 'Select catch'],
  clip: ['이 장면을 GLB로 저장', 'Save this catch as a GLB'],
  reset: ['카메라 초기화', 'Reset camera'],
  back: ['이전 프레임', 'Previous frame'],
  step: ['다음 프레임', 'Next frame'],
  repeat: ['선택한 장면 반복', 'Loop selected catch'],
  rate: ['재생 속도', 'Playback rate'],
  seek: ['공연 시각', 'Show time'],
  lang: ['Switch to English', '한국어로 바꾸기'],
  views: ['카메라', 'Camera'],
  transport: ['재생', 'Transport'],
  events: ['장면', 'Events'],
  actions: ['표시 설정', 'Display'],
  jumps: ['순간 이동', 'Seek to phase'],
  playback: ['재생 설정', 'Playback options'],
};
function label(node, s) {
  node.title = s;
  node.setAttribute('aria-label', s);
}
async function unpack(bytes) {
  const compressed = Uint8Array.from(atob(bytes), k => k.charCodeAt(0));
  return new Response(new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip')));
}
async function start() {
  const query = new URLSearchParams(location.hash.slice(1));
  if (query.get('lang') === 'en') document.documentElement.lang = 'en';
  const data = JSON.parse(el('data').textContent);
  el('data').remove();
  const { duration, cues } = await (await unpack(data.floor)).json();
  const paths = new Int16Array(await (await unpack(data.paths)).arrayBuffer());
  const events = cues.catches.map(event => {
    const { guard, visitor, start, time, end, nx, nz, impulse, speed, relays } = event;
    const { lo, hi } = groupWindow(event);
    return {
      guard,
      visitor,
      start,
      time,
      end,
      nx,
      nz,
      impulse,
      speed,
      relays,
      lo: Math.max(0, lo),
      hi: Math.min(duration, hi),
    };
  });
  const modes = ['palms', 'side', 'relay'];
  const options = {
    mode: modes.includes(query.get('view')) ? query.get('view') : 'palms',
    ghosts: query.get('nearby') === '1',
    natural: false,
  };
  let event,
    t,
    dirty = true,
    clean = false,
    last = 0,
    repeat = true;
  let paused = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const view = makeRimScene(el('stage'), cues, paths, () => (dirty = true));
  function pause(state = true) {
    paused = state;
    last = 0;
    label(el('play'), paused ? tr('재생', 'Play') : tr('일시 정지', 'Pause'));
    el('icon').setAttribute('d', paused ? 'M5 3 17 10 5 17Z' : 'M4 3h4v14H4zM12 3h4v14h-4z');
  }
  function camera(mode) {
    options.mode = mode;
    for (const m of modes) el(m).setAttribute('aria-pressed', String(m === mode));
    el('legend').hidden = options.natural;
    el('legend').querySelector('.rear').hidden = mode !== 'relay' || !event.relays.length;
    view.reset();
    dirty = true;
  }
  function seek(at) {
    t = Math.max(event.lo, Math.min(event.hi, at));
    dirty = true;
  }
  function jump(at) {
    pause();
    seek(at);
  }
  function select(index) {
    event = events[index];
    el('event').selectedIndex = index;
    el('seek').min = event.lo;
    el('seek').max = event.hi;
    el('marks').replaceChildren();
    const percent = duration => (100 * duration) / (event.hi - event.lo) + '%';
    function tick(cls, at, length = 0) {
      const mark = document.createElement('i');
      mark.className = cls;
      mark.style.left = percent(at - event.lo);
      if (length) mark.style.width = percent(length);
      el('marks').append(mark);
    }
    tick('hold', event.start, event.end - event.start);
    tick('peak', event.time);
    for (const hit of event.relays) tick('transfer', hit.time);
    translateEvent();
    camera(options.mode);
    seek(paused ? event.time : event.lo);
    last = 0;
  }
  function translateEvent() {
    el('duration').textContent =
      tr('양손 접촉 ', 'Contact ') + Math.round((event.end - event.start) * 1000) + ' ms';
    el('impulse').textContent = tr('충격량 ', 'Impulse ') + Math.round(event.impulse) + ' N·s';
    el('relays').replaceChildren();
    const first = new Map();
    for (const h of event.relays) first.set(h.depth, Math.min(first.get(h.depth) ?? Infinity, h.time));
    for (const [depth, at] of [...first].sort(([a], [b]) => a - b)) {
      const b = document.createElement('button');
      const delay = '+' + Math.round(1000 * (at - event.start)) + ' ms';
      b.textContent = tr(depth + '차 ', ['1st ', '2nd ', '3rd '][depth - 1] ?? depth + ' ') + delay;
      b.dataset.at = at;
      label(b, tr(depth + '차 전달 ', 'Transfer ' + depth + ' ') + delay + ' · ' + clock(at));
      b.onclick = () => {
        camera('relay');
        jump(at);
      };
      el('relays').append(b);
    }
  }
  function translate() {
    document.title = tr(...names.title);
    for (const node of document.querySelectorAll('[data-label]'))
      node.textContent = tr(...names[node.dataset.label]);
    for (const [id, pair] of Object.entries(labels)) label(el(id), tr(...pair));
    label(el('more').querySelector('summary'), tr('사용법', 'Help'));
    if (event) translateEvent();
    pause(paused);
    dirty = true;
  }
  function cycle(delta) {
    select((el('event').selectedIndex + delta + events.length) % events.length);
  }
  const step = delta => jump(t + delta / 60);
  el('prev').onclick = () => cycle(-1);
  el('next').onclick = () => cycle(1);
  el('event').onchange = () => select(el('event').selectedIndex);
  el('play').onclick = () => {
    if (paused && t >= event.hi) seek(event.lo);
    pause(!paused);
  };
  el('seek').oninput = () => jump(Number(el('seek').value));
  el('back').onclick = () => step(-1);
  el('step').onclick = () => step(1);
  el('repeat').onclick = () => el('repeat').setAttribute('aria-pressed', String((repeat = !repeat)));
  el('lang').onclick = () => {
    document.documentElement.lang = tr('en', 'ko');
    translate();
  };
  el('reset').onclick = () => camera(options.mode);
  const save = el('clip');
  save.onclick = async () => {
    if (save.disabled) return;
    const current = event,
      natural = options.natural,
      index = events.indexOf(current) + 1;
    const text = save.querySelector('span');
    save.disabled = true;
    save.setAttribute('aria-busy', 'true');
    text.textContent = '…';
    try {
      const binary = await view.clip(current, natural);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([binary], { type: 'model/gltf-binary' }));
      a.download = 'Catch-' + pad(index) + '.glb';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      text.textContent = 'GLB';
    } catch (error) {
      console.error(error);
      text.textContent = tr('재시도', 'Retry');
    } finally {
      save.removeAttribute('aria-busy');
      save.disabled = false;
      last = 0;
    }
  };
  for (const id of ['start', 'time', 'end']) el(id).onclick = () => jump(event[id]);
  for (const mode of modes) el(mode).onclick = () => camera(mode);
  for (const id of ['natural', 'ghosts'])
    el(id).onclick = () => {
      options[id] = !options[id];
      el(id).setAttribute('aria-pressed', String(options[id]));
      el('legend').hidden = options.natural;
      dirty = true;
    };
  document.addEventListener('keydown', e => {
    if (clean || e.altKey || e.ctrlKey || e.metaKey || e.target.closest('select')) return;
    if (e.key === 'Escape') el('more').open = false;
    else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      const delta = e.key === 'ArrowRight' ? 1 : -1;
      if (e.shiftKey) cycle(delta);
      else step(delta);
    } else if (['1', '2', '3'].includes(e.key)) camera(modes[Number(e.key) - 1]);
    else if (e.code === 'Space' && !e.target.closest('button,summary') && !e.repeat) el('play').click();
    else return;
    e.preventDefault();
  });
  function draw() {
    dirty = false;
    view.draw(event, t, options);
    el('seek').value = t;
    el('seek').setAttribute('aria-valuetext', clock(t));
    el('clock').textContent = clock(t);
    el('phase').textContent =
      t < event.start
        ? tr('접근', 'Approach')
        : t < event.time
          ? tr('받기', 'Catch')
          : t <= event.end
            ? tr('밀기', 'Push')
            : t < event.end + 0.48
              ? tr('손 거두기', 'Withdraw')
              : tr('회복', 'Recover');
    el('phase').classList.toggle('active', t >= event.start && t <= event.end);
    for (const id of ['start', 'time', 'end']) {
      if (Math.abs(t - event[id]) < 1e-5) el('phase').textContent = tr(...names[id]);
    }
    for (const node of el('relays').children) {
      const dt = t - Number(node.dataset.at);
      node.classList.toggle('on', dt >= 0 && dt < 0.16);
    }
  }
  function loop(now) {
    if (clean) return;
    if (!paused && last) {
      const next = t + Math.min(0.12, (now - last) / 1000) * Number(el('rate').value);
      seek(next > event.hi && repeat ? event.lo + (next - event.hi) : next);
      if (!repeat && t >= event.hi) pause();
    }
    last = now;
    if (dirty) draw();
    requestAnimationFrame(loop);
  }
  new ResizeObserver(() => {
    if (!clean) {
      view.resize();
      dirty = true;
    }
  }).observe(el('stage'));
  events.forEach((e, i) => el('event').add(new Option(pad(i + 1) + '  ·  ' + clock(e.time))));
  const at = query.get('at')?.trim() ? Number(query.get('at')) : NaN;
  const requested = query.get('t')?.trim() ? Number(query.get('t')) : at;
  // Open on the longest chain with the fewest forks. Break ties by
  // normal impulse, leaving the event menu in recording order.
  const depth = e => Math.max(0, ...e.relays.map(h => h.depth));
  function compare(a, b) {
    if (Number.isFinite(requested)) return Math.abs(a.time - requested) - Math.abs(b.time - requested);
    return depth(b) - depth(a) || a.relays.length - b.relays.length || b.impulse - a.impulse;
  }
  translate();
  select(events.reduce((best, e, i) => (compare(e, events[best]) < 0 ? i : best), 0));
  el('ghosts').setAttribute('aria-pressed', String(options.ghosts));
  if (Number.isFinite(at)) jump(at);
  view.resize();
  draw();
  el('loading').hidden = true;
  requestAnimationFrame(loop);
  // This offline page can be driven synchronously for a clean film. Time is
  // absolute on the recording clock. Never inherit the interactive orbit.
  window.rimStudy = {
    events,
    frame(index, seconds, mode, ghosts = false, natural = false) {
      if (
        !Number.isInteger(index) ||
        !events[index] ||
        !modes.includes(mode) ||
        !Number.isFinite(seconds) ||
        seconds < 0 ||
        seconds > duration
      )
        throw RangeError('Invalid catch frame');
      if (!clean) {
        clean = true;
        document.body.classList.add('clean');
        view.resize(true);
      }
      const canvas = el('stage');
      if (canvas.width !== canvas.clientWidth || canvas.height !== canvas.clientHeight) view.resize(true);
      view.draw(events[index], seconds, { mode, ghosts, natural, clean: true });
    },
  };
}
start().catch(error => {
  el('loading').textContent =
    '3D 화면을 열 수 없습니다. WebGL 2를 지원하는 브라우저에서 여세요. / Could not load the scene. Use a browser with WebGL 2.';
  console.error(error);
});
