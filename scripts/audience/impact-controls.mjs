import { makeScene } from './impact-scene.mjs';

const el = id => document.getElementById(id);
const tr = (ko, en) => (document.documentElement.lang === 'ko' ? ko : en);
const say = (id, ...s) => {
  el(id).textContent = tr(...s);
};
const label = (id, ...s) => {
  el(id).setAttribute('aria-label', tr(...s));
  el(id).title = tr(...s);
};
const pad = (x, n = 2) => String(x).padStart(n, '0');
function clock(s) {
  const n = Math.round(s * 100);
  return pad(Math.floor(n / 6000)) + ':' + pad(Math.floor(n / 100) % 60) + '.' + pad(n % 100);
}
const plain = n => String(n).padStart(3, '0');
async function unpack(key) {
  const bytes = Uint8Array.from(atob(key), k => k.charCodeAt(0));
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')));
}
async function main() {
  const search = new URLSearchParams(location.hash.slice(1));
  if (search.get('lang') === 'en') document.documentElement.lang = 'en';
  const data = JSON.parse(el('data').textContent);
  const { cues, duration, pairs, visits } = await (await unpack(data.scores)).json();
  const paths = new Int16Array(await (await unpack(data.paths)).arrayBuffer());
  el('data').remove();
  const subsets = {
    featured: pairs.filter(p => p.highlight),
    visits,
    pit: pairs.filter(p => p.pit),
    follow: pairs.filter(p => p.around.length),
    all: pairs,
  };
  const view = makeScene(el('view'), cues, paths);
  const options = { guides: true, bones: false, neighbours: false };
  let current,
    shown,
    records,
    from,
    to,
    frame = 0,
    paused = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let last = 0,
    dirty = true;
  function translate() {
    for (const [id, ko, en] of [
      ['play', paused ? '재생' : '일시 정지', paused ? 'Play' : 'Pause'],
      ['lang', 'EN', '한국어'],
      ['bones', '뼈대', 'Joints'],
      ['guides', '접지·경로', 'Footwork'],
      ['neighboursLabel', '주변 관객', 'Nearby'],
      ['side', '옆에서', 'Side'],
      ['top', '위에서', 'Above'],
      ['jump', '충돌 순간', 'Impact'],
      ['speedLabel', '접근 속도', 'Closing speed'],
      ['impulseLabel', '충격량', 'Impulse'],
      ['timeLabel', '공연 시각', 'Show time'],
      ['help', '보기 도움말', 'Help'],
      [
        'note',
        '화살표는 서로 밀려나는 방향, 원은 신발이 바닥에 닿은 위치입니다. 주변 관객은 두 사람 중 한 명과 이 순간 전후에 부딪힌 사람만 표시합니다. 인물 색은 구분을 위해 바꿨습니다.',
        'Arrows show the normal impulse on each body. Rings mark shoe contact. Nearby shows others who hit either person around this moment. Shirt colors identify the pair.',
      ],
      [
        'tip',
        '드래그로 회전 · 휠로 확대 · ← → 한 프레임 이동 · 스페이스로 재생',
        'Drag to orbit · Wheel to zoom · ← → step one frame · Space to play',
      ],
    ])
      say(id, ko, en);
    for (const [id, ko, en] of [
      ['speed', '재생 속도', 'Playback rate'],
      ['filter', '충돌 범위', 'Event group'],
      ['clip', '충돌 선택', 'Select impact'],
      ['prev', '이전 충돌', 'Previous impact'],
      ['next', '다음 충돌', 'Next impact'],
      ['time', '충돌 기준 시간', 'Time from impact'],
      ['view', '마우스로 회전하거나 확대할 수 있는 관객 충돌 장면', '3D audience impact, drag or zoom'],
      ['back', '한 프레임 뒤로', 'Previous frame'],
      ['step', '한 프레임 앞으로', 'Next frame'],
      ['lang', 'Switch to English', '한국어로 바꾸기'],
    ])
      label(id, ko, en);
    for (const [key, ko, en] of [
      ['featured', '추천', 'Featured'],
      ['visits', '입장·복귀', 'Visits'],
      ['pit', '핏 중앙', 'Center'],
      ['follow', '연속 충돌', 'Other contacts'],
      ['all', '전체', 'All'],
    ]) {
      const op = el(key);
      op.disabled = !subsets[key].length;
      op.textContent = tr(ko, en) + ' · ' + subsets[key].length;
    }
    if (el('filter').value === 'visits') {
      say(
        'note',
        '민트색 관객을 따라갑니다. 주황색은 가장 큰 충격을 주고받은 상대입니다. 시간 막대의 민트색 선은 타원 안에 머문 구간, 회색 눈금은 나머지 충돌입니다. 주변 관객을 켜면 이 동선에서 부딪힌 다른 사람도 보입니다.',
        'Follow the mint shirt. Orange identifies the strongest impact. Mint spans mark time inside the ellipse. Grey ticks show other impacts. Nearby adds everyone else who hit this visitor on the trip.',
      );
      say('jump', '주요 충돌', 'Main hit');
      label('clip', '관객 동선 선택', 'Select a visit');
      label('prev', '이전 동선', 'Previous visit');
      label('next', '다음 동선', 'Next visit');
    }
    dirty = true;
  }
  function pause(value = true) {
    paused = value;
    last = 0;
    say('play', paused ? '재생' : '일시 정지', paused ? 'Play' : 'Pause');
  }
  function select(pair) {
    current = pair;
    el('clip').selectedIndex = shown.indexOf(current);
    const trip = current.trip;
    from = Math.max(trip ? trip.start - current.time - 0.45 : -1.2, -current.time);
    to = Math.min(trip ? trip.end - current.time + 0.65 : 1.6, duration - current.time);
    records = view.select(current, from, to);
    el('time').min = from;
    el('time').max = to;
    el('track').style.setProperty('--fraction', String(-from / (to - from)));
    const spans = el('spans');
    spans.replaceChildren();
    if (trip) {
      const at = t => (100 * (t - current.time - from)) / (to - from) + '%';
      for (const [start, end] of trip.spans) {
        const segment = document.createElement('i');
        segment.style.left = at(start);
        segment.style.width = (100 * (end - start)) / (to - from) + '%';
        spans.append(segment);
      }
      for (const other of trip.events) {
        if (other.time === current.time && other.other === current.b) continue;
        const tick = document.createElement('b');
        tick.style.left = at(other.time);
        spans.append(tick);
      }
    }
    el('speedValue').textContent = records[0].speed.toFixed(2);
    el('impulseValue').textContent = records[0].impulse.toFixed(1);
    el('neighbours').disabled = current.around.length === 0;
    el('cA').textContent = '#' + plain(current.a + 1);
    el('cB').textContent = '#' + plain(current.b + 1);
    el('extra').textContent = current.around.length ? ' +' + current.around.length : '';
    seek(paused ? 0 : trip ? from : Math.max(from, -0.69));
    last = 0;
  }
  function filter() {
    const group = el('filter').value;
    const change = (shown === visits) !== (group === 'visits');
    shown = subsets[group];
    if (change) {
      options.neighbours = group === 'visits';
      el('neighbours').setAttribute('aria-pressed', String(options.neighbours));
    }
    translate();
    el('clip').replaceChildren(
      ...shown.map(
        (p, i) =>
          new Option(
            clock(p.time) + ' · ' + (p.trip ? '#' + plain(p.a + 1) : plain(p.a + 1) + '/' + plain(p.b + 1)),
            i,
          ),
      ),
    );
    select(shown.includes(current) ? current : shown[0]);
  }
  function next(delta) {
    select(shown[(el('clip').selectedIndex + delta + shown.length) % shown.length]);
  }
  function seek(value) {
    frame = Math.max(from, Math.min(to, value));
    el('time').value = frame;
    dirty = true;
  }
  function step(delta) {
    pause();
    seek((Math.round(frame * 60) + delta) / 60);
  }
  function draw() {
    dirty = false;
    const masks = view.draw(current.time + frame, options);
    const left = tr('왼발', 'Left'),
      right = tr('오른발', 'Right');
    const stance = [tr('공중', 'Air'), left, right, tr('양발', 'Both')];
    for (const [i, id] of ['a', 'b'].entries()) el(id).textContent = stance[masks[i]];
    const dt = Math.round(1000 * frame);
    el('phase').textContent =
      dt < -50
        ? tr('접근', 'Approach')
        : dt < 75
          ? tr('충돌', 'Impact')
          : dt < 560
            ? tr('버티기', 'Catch')
            : tr('회복', 'Recover');
    if (current.trip && (dt < -50 || dt >= 560)) {
      const { events, spans } = current.trip;
      const now = frame + current.time;
      const hit = events.some(h => now >= h.time && now < h.time + 0.25);
      el('phase').textContent = hit
        ? tr('다른 충돌', 'Other hit')
        : spans.some(([lo, hi]) => now >= lo && now < hi)
          ? tr('핏 안', 'Inside')
          : now < spans[0][0]
            ? tr('진입', 'Entering')
            : now >= spans.at(-1)[1]
              ? tr('복귀', 'Leaving')
              : tr('가장자리', 'Edge');
    }
    const delta = (dt < 0 ? '−' : dt > 0 ? '+' : '') + (Math.abs(dt) / 1000).toFixed(3) + ' s';
    el('offset').textContent = delta;
    el('time').setAttribute('aria-valuetext', delta);
    el('clock').textContent = clock(current.time + frame);
  }
  function loop(now) {
    if (!paused && last && !document.hidden) {
      const next = frame + Math.min(0.075, (now - last) / 1000) * Number(el('speed').value);
      seek(next > to ? from + next - to : next);
    }
    last = now;
    if (dirty) draw();
    requestAnimationFrame(loop);
  }
  view.controls.addEventListener('change', () => {
    dirty = true;
  });
  const resize = () => {
    view.resize();
    dirty = true;
  };
  new ResizeObserver(resize).observe(el('view'));
  el('filter').value =
    search.get('group') === 'visits' && visits.length ? 'visits' : subsets.featured.length ? 'featured' : 'all';
  el('filter').onchange = filter;
  el('clip').onchange = () => select(shown[el('clip').selectedIndex]);
  el('prev').onclick = () => next(-1);
  el('next').onclick = () => next(1);
  el('play').onclick = () => pause(!paused);
  el('jump').onclick = () => {
    pause();
    seek(0);
  };
  el('step').onclick = () => step(1);
  el('back').onclick = () => step(-1);
  el('time').oninput = () => {
    pause();
    seek(Number(el('time').value));
  };
  el('lang').onclick = () => {
    document.documentElement.lang = tr('en', 'ko');
    translate();
  };
  for (const id of Object.keys(options))
    el(id).onclick = () => {
      options[id] = !options[id];
      el(id).setAttribute('aria-pressed', String(options[id]));
      dirty = true;
    };
  for (const id of ['side', 'top'])
    el(id).onclick = () => {
      view.reset(id === 'top');
      dirty = true;
    };
  document.addEventListener('keydown', e => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.target.closest('select') || (e.repeat && e.code === 'Space'))
      return;
    if (e.code === 'Space' && !e.target.closest('button,summary')) pause(!paused);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') step(e.key === 'ArrowLeft' ? -1 : 1);
    else if (e.key === 'Escape') el('more').open = false;
    else return;
    e.preventDefault();
  });
  resize();
  if (search.has('t') && Number.isFinite(Number(search.get('t')))) {
    const t = Number(search.get('t'));
    const group = subsets[el('filter').value];
    current = group.reduce((best, row) => (Math.abs(t - row.time) < Math.abs(t - best.time) ? row : best));
  }
  filter();
  el('message').hidden = true;
  draw();
  requestAnimationFrame(loop);
}
main().catch(e => {
  el('message').hidden = false;
  el('message').textContent =
    '3D 화면을 열 수 없습니다. WebGL 2가 지원되는 브라우저를 사용하세요. / Could not load the scene. Use a browser with WebGL 2.';
  console.error(e);
});
