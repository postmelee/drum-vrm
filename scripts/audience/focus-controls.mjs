import { focusScene } from './focus-scene.mjs';
import { momentAt } from '../../src/band/crowd/moments.ts';
import { motionLabels } from './motion-labels.mjs';
const $ = id => document.getElementById(id);
const params = () => new URLSearchParams(location.hash.slice(1));
const locale = () => (params().get('lang') ?? new URLSearchParams(location.search).get('lang')) === 'en';
let en = locale();
const tr = (ko, eng) => (en ? eng : ko);
const pad = (v, n = 2) => String(v).padStart(n, '0');
const person = id => 'P' + pad(id + 1, 3);
function clock(t) {
  const m = Math.round(1000 * t);
  return pad(Math.floor(m / 60000)) + ':' + pad(Math.floor(m / 1000) % 60) + '.' + pad(m % 1000, 3);
}
const labels = {
  title: ['관객 한 사람 보기', 'Follow a listener'],
  who: ['관객', 'Person'],
  what: ['구간', 'Moment'],
  speed: ['속도', 'Speed'],
  nearby: ['주변', 'Others'],
  ghost: ['반투명', 'Faded'],
  natural: ['원래 모습', 'Solid'],
  hide: ['숨김', 'Hidden'],
  lang: ['EN', '한국어'],
  stage: ['관객 3D 화면', 'Listener in 3D'],
  seek: ['녹음 시각', 'Recording time'],
  back: ['이전 프레임', 'Previous frame'],
  next: ['다음 프레임', 'Next frame'],
  play: ['재생', 'Play'],
  pause: ['정지', 'Pause'],
  bones: ['뼈대', 'Bones'],
  upper: ['상체 확대', 'Upper body'],
  reset: ['시점 초기화', 'Reset view'],
  fit: ['팔 보정', 'Arm fit'],
  elbows: ['팔꿈치 굽힘', 'Elbow bend'],
  compare: ['나란히 비교', 'Compare'],
  before: ['보정 전', 'Before'],
  after: ['보정 후', 'After'],
  full: ['공연 전체', 'Full performance'],
  catch: ['양손으로 받기', 'Catch'],
  arrival: ['밀려왔다가 돌아가기', 'Rebound at edge'],
  support: ['한 손으로 받치기', 'Brace behind'],
  step: ['균형 잡기', 'Recover balance'],
  solo: ['피트 중심', 'Center'],
  visit: ['피트 출입', 'Passing'],
  crowd: ['주변 관객', 'Surrounding row'],
  more: ['조작과 표시 기준', 'Controls and measurements'],
  help: [
    '드래그로 회전하고 휠이나 두 손가락으로 확대합니다. 다른 관객을 누르면 시각을 유지한 채 그 사람을 따라갑니다. 스페이스바로 재생하거나 멈추고 ← →로 한 프레임씩 이동합니다.\n구간은 배정된 동작입니다. 실제 움직임은 주변 공간에 따라 작아질 수 있습니다. 민트색 선은 동작 구간입니다. 팔을 곧게 펴면 굽힘은 0°입니다.\n팔 보정을 끄면 받기 전후의 팔과 몸통 경로, 춤과 대기 자세의 팔 보정을 제외합니다. 사람의 이동과 손을 대는 위치는 유지합니다. 나란히 비교는 시각과 카메라를 맞춰 보정 전후를 보여 줍니다. 두 화면 모두에서 관객을 선택할 수 있습니다. 반투명일 때는 선택한 관객이 가려지지 않습니다. 실제로 가려지는 부분은 주변에서 ‘원래 모습’을 선택해 확인하세요.',
    'Drag to orbit, scroll or pinch to zoom. Select a neighbour to follow them at the same time. Space toggles playback. Step one frame with the left and right arrows.\nThe list shows scheduled actions. Crowding can limit their amplitude. The mint line marks the action interval. A straight arm has zero bend.\nDisabling Arm fit removes fitted approaches, returns, torso turns and arm corrections during gestures and idle motion. It retains the paths on the floor and the planned palm seats. Compare shows both versions at the same time from one camera. Pick a person in either view. Faded keeps the selected person visible through the crowd. Choose Solid to check occlusion.',
  ],
};
const text = k => tr(...labels[k]);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
function describe(m) {
  const clip = m.clip && motionLabels.get(m.clip);
  return (
    text(m.kind) + (m.number ? ' ' + pad(m.number) : '') + (m.clip ? ' · ' + (clip ? tr(...clip) : m.clip) : '')
  );
}
async function decode(bytes) {
  const compressed = Uint8Array.from(atob(bytes), x => x.charCodeAt(0));
  return new Response(new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip')));
}
async function start() {
  const data = JSON.parse($('data').textContent);
  $('data').remove();
  const { duration, cues } = await (await decode(data.floor)).json();
  const paths = new Int16Array(await (await decode(data.paths)).arrayBuffer());
  const canvas = $('stage'),
    view = focusScene(canvas, { duration, cues, paths });
  const { rows } = view;
  const fallback =
    cues.catches?.[0]?.guard ??
    Math.max(
      0,
      rows.findIndex(row => row.length),
    );
  let id = fallback,
    seconds = 0,
    index = -1,
    playing = false,
    stamp = 0,
    dirty = true,
    pointer;
  const options = { compare: false, fit: view.enabled, bones: false, nearby: 'ghost', upper: false };
  const windowFor = () => rows[id][index] ?? { lo: 0, hi: duration };
  for (let i = 0; i < rows.length; i++) $('person').add(new Option(person(i), String(i)));
  function transport() {
    $('play').textContent = text(playing ? 'pause' : 'play');
    $('play').setAttribute('aria-pressed', String(playing));
    $('compare').setAttribute('aria-pressed', String(options.compare));
    $('compare').disabled = !view.enabled;
    $('fit').setAttribute('aria-pressed', String(options.compare || options.fit));
    $('bones').setAttribute('aria-pressed', String(options.bones));
    $('upper').setAttribute('aria-pressed', String(options.upper));
    $('fit').disabled = !view.enabled || options.compare;
  }
  function update() {
    $('actor').textContent = person(id);
    $('person').value = String(id);
    $('moment').replaceChildren(new Option(text('full'), '-1'));
    rows[id].forEach((m, i) =>
      $('moment').add(new Option(clock(m.at).slice(0, 5) + ' · ' + describe(m), String(i))),
    );
    $('moment').value = String(index);
    const { lo, hi } = windowFor(),
      m = rows[id][index];
    $('seek').min = String(lo);
    $('seek').max = String(hi);
    $('end').textContent = clock(hi);
    const bar = $('span');
    bar.hidden = !m;
    if (m) {
      bar.style.left = (100 * (m.start - lo)) / (hi - lo) + '%';
      bar.style.width = (100 * (m.end - m.start)) / (hi - lo) + '%';
    }
    transport();
    dirty = true;
  }
  function draw() {
    const { angles, before } = view.draw(id, seconds, options);
    const current = rows[id][index] ?? rows[id].find(m => m.start <= seconds && seconds <= m.end);
    $('caption').textContent = current ? describe(current) : text('full');
    const separator = $('view').dataset.layout === 'down' ? '\n' : ' · ';
    const bend = pair => tr('왼쪽 ', 'L ') + pair[0] + '°' + separator + tr('오른쪽 ', 'R ') + pair[1] + '°';
    $('angles').textContent = bend(angles);
    if (before) $('beforeAngles').textContent = bend(before);
    $('seek').value = String(seconds);
    $('position').textContent = clock(seconds);
    $('seek').setAttribute('aria-valuetext', clock(seconds));
    dirty = false;
  }
  function language() {
    document.documentElement.lang = en ? 'en' : 'ko';
    document.title = text('title');
    for (const node of document.querySelectorAll('[data-label]')) node.textContent = text(node.dataset.label);
    for (const name of ['stage', 'seek', 'back', 'next']) {
      $(name).setAttribute('aria-label', text(name));
      $(name).title = text(name);
    }
    update();
  }
  function face() {
    view.reset(id, seconds, options.upper);
    dirty = true;
  }
  function setPerson(next) {
    if (rows[next] && next !== id) {
      id = next;
      index = momentAt(rows[id], seconds);
      playing = false;
      update();
      face();
    }
  }
  function tick(now) {
    if (playing) {
      const { lo, hi } = windowFor();
      const dt = (now - stamp) / 1000;
      if (hi > lo) seconds = lo + ((seconds - lo + dt * Number($('speed').value)) % (hi - lo));
      stamp = now;
      dirty = true;
    }
    if (dirty) draw();
    requestAnimationFrame(tick);
  }
  function toggle() {
    if (!playing && seconds >= windowFor().hi) seconds = windowFor().lo;
    playing = !playing;
    stamp = performance.now();
    transport();
  }
  function seek(t) {
    playing = false;
    const { lo, hi } = windowFor();
    seconds = clamp(t, lo, hi);
    transport();
    dirty = true;
  }
  const step = k => seek(seconds + k / 60);
  $('play').onclick = toggle;
  $('back').onclick = () => step(-1);
  $('next').onclick = () => step(1);
  $('seek').oninput = e => seek(+e.target.value);
  $('nearby').onchange = e => {
    options.nearby = e.target.value;
    dirty = true;
  };
  $('reset').onclick = face;
  $('compare').onclick = () => {
    options.compare = !options.compare;
    resize();
    transport();
  };
  $('person').onchange = e => setPerson(+e.target.value);
  $('moment').onchange = e => {
    index = +e.target.value;
    if (index !== -1) seconds = playing ? windowFor().lo : rows[id][index].at;
    update();
    stamp = performance.now();
    face();
  };
  $('lang').onclick = () => {
    en = !en;
    language();
  };
  for (const k of ['bones', 'fit', 'upper'])
    $(k).onclick = () => {
      options[k] = !options[k];
      if (k === 'upper') face();
      transport();
      dirty = true;
    };
  canvas.onpointerdown = e => {
    pointer = e.isPrimary && e.button === 0 ? [e.clientX, e.clientY] : undefined;
  };
  canvas.onpointercancel = () => {
    pointer = undefined;
  };
  canvas.onpointerup = e => {
    if (pointer && Math.hypot(e.clientX - pointer[0], e.clientY - pointer[1]) < 4)
      setPerson(view.pick(e.clientX, e.clientY));
    pointer = undefined;
  };
  document.addEventListener('keydown', e => {
    if (e.target.closest('input,select,summary') || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === ' ' && !e.target.closest('button')) toggle();
    else if (e.key === 'ArrowLeft') step(-1);
    else if (e.key === 'ArrowRight') step(1);
    else return;
    e.preventDefault();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && playing) toggle();
  });
  view.observer(() => {
    dirty = true;
  });
  const resize = () => {
    const layout = view.resize(options.compare);
    $('view').dataset.layout = layout;
    const pair = layout !== 'single';
    $('before').hidden = $('after').hidden = !pair;
    $('elbows').hidden = pair;
    dirty = true;
  };
  new ResizeObserver(resize).observe(canvas);
  function openMoment() {
    const query = params();
    en = locale();
    options.compare = view.enabled && query.get('compare') === '1';
    if (query.has('upper')) options.upper = query.get('upper') === '1';
    if (query.has('bones')) options.bones = query.get('bones') === '1';
    resize();
    const asked = Number(query.get('p')) - 1;
    id = Number.isInteger(asked) && rows[asked] ? asked : fallback;
    const time = query.get('t');
    const opening = id === fallback ? cues.catches?.[0]?.end : undefined;
    seconds = time && Number.isFinite(+time) ? clamp(+time, 0, duration) : (opening ?? rows[id][0]?.at ?? 0);
    index = momentAt(rows[id], seconds);
    playing = false;
    language();
    face();
    draw();
  }
  // A link can also replace the current fragment without a page load.
  window.addEventListener('hashchange', openMoment);
  openMoment();
  $('loading').hidden = true;
  requestAnimationFrame(tick);
}
start().catch(error => {
  $('loading').textContent = tr(
    'WebGL 2와 gzip 압축 해제를 지원하는 브라우저에서 여세요.',
    'Open in a browser that supports WebGL 2 and gzip decoding.',
  );
  console.error(error);
});
