import './style.css';
import { addStudioHome } from '../studio-home';
import { drumFloor, drumView } from './drum-view';
import * as T from 'three';
import { createElement, Download, Rotate3d, Plus, Minus, Focus, CircleHelp } from 'lucide';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { msg, setLocale } from '../../i18n';
import { NotificationStore } from '../../notification-store';
import { NotificationFeedback } from '../../notification-feedback';
import { mountNotifications } from '../../notifications';
import { stringModels } from '../gear/catalog';
import { createModel } from '../gear/model-instrument';
import { bronzeFamilies } from '../kits/alloy';
import { kitModels } from '../kits';
import { buildKit, light, read } from './scene';

const params = new URLSearchParams(location.search);
const ko = params.get('lang') !== 'en';
document.documentElement.lang = ko ? 'ko' : 'en';
const tr = (en: string, korean: string) => (ko ? korean : en);
setLocale(ko ? 'ko' : 'en', { persist: false, updateUrl: false });
const all = [...stringModels, ...kitModels];
const tabNames = [
  'TL62B-75TX',
  'Jazzmaster',
  '4001',
  ...kitModels.map(k => (k.id === 'tama' ? 'Starclassic' : k.name.slice(k.name.indexOf(' ') + 1))),
];
const labels = ['Fender Japan', 'Fender', 'Rickenbacker', ...kitModels.map(k => k.name.split(' ')[0])];
const choices = [tr('Electric guitars', '일렉트릭 기타'), '', tr('Bass', '베이스'), tr('Drums', '드럼 세트')];
const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id)! as T;
const btn = (id: string) => el<HTMLButtonElement>(id);
const main = document.querySelector('main')!;
main.innerHTML = `
<div class="bar">
  <div class="brand"><i></i><i></i><i></i></div><strong>Band Studio</strong>
  <span class="label">${tr('Instruments', '악기 라이브러리')}</span>
  <button id="lang" class="push">${ko ? 'English' : '한국어'}</button>
  <button id="help"></button><button id="bell" class="notification-bell"></button>
</div>
<nav aria-label="${tr('Instruments', '악기')}"></nav>
<section id="stage">
  <div id="heading"><div class="copy">
    <span id="make"></span>
    <h1></h1><div id="spec"></div><label id="board" hidden>${tr('Fingerboard', '지판')} <select><option value="rosewood">${tr('Rosewood', '로즈우드')}</option><option value="maple">${tr('Gloss maple · custom', '유광 메이플 · 커스텀')}</option></select></label></div>
    <button id="download" disabled>GLB</button>
  </div>
  <div id="viewport"><canvas tabindex="0" aria-label="${tr('Drag to rotate the instrument', '드래그해서 악기 회전')}"></canvas></div>
  <div class="controls"><div id="views"></div>
   <div id="tools"><button id="spin" aria-pressed="false"></button><button id="out"></button><button id="in"></button><button id="home"></button></div>
  </div>
</section>
<dialog><h2>${tr('Viewing the instruments', '악기 살펴보기')}</h2>
  <p>${tr('Drag to rotate, right-drag to pan and scroll to zoom. On touchscreens, pinch to zoom and use two fingers to pan.', '드래그로 회전하고 마우스 오른쪽 버튼으로 이동합니다. 휠이나 두 손가락으로 확대하고 두 손가락으로 이동하세요.')}</p>
  <p>${tr('Save the selected model as a static GLB in metres. The instruments are independently modeled interpretations. The drum kits use a common five-piece layout and calibrated hardware.', '선택한 모델을 미터 단위의 정적 GLB로 저장할 수 있습니다. 실물 자료를 참고해 직접 제작한 모델입니다. 드럼 세트는 같은 5기통 배치와 보정된 스탠드를 사용합니다.')}</p>
  <details><summary>${tr('Credits and licenses', '출처 및 라이선스')}</summary><pre></pre></details>
  <form method="dialog"><button>${tr('Close', '닫기')}</button></form>
</dialog><dialog id="failure"><p></p><form method="dialog"><button>${tr('Close', '닫기')}</button></form></dialog>`;
addStudioHome(main.querySelector('.bar')!);
const help = document.querySelector('dialog')!;
btn('help').onclick = () => {
  help.querySelector('pre')!.textContent = new TextDecoder().decode(read('credits'));
  help.showModal();
};
const notices = new NotificationStore();
mountNotifications(notices, el('stage'), btn('bell'));
const feedback = new NotificationFeedback(notices, detail => ({
  label: msg('Details', '상세'),
  run() {
    const d = el<HTMLDialogElement>('failure');
    d.querySelector('p')!.textContent = detail;
    d.showModal();
  },
}));
function icon(id: string, shape: Parameters<typeof createElement>[0], title: string) {
  const b = btn(id);
  b.title = title;
  b.setAttribute('aria-label', title);
  b.prepend(createElement(shape, { width: 18, height: 18, 'stroke-width': 1.7, 'aria-hidden': 'true' }));
}
icon('spin', Rotate3d, tr('Rotate automatically', '자동 회전'));
icon('download', Download, tr('Save 3D model as GLB', '3D 모델 GLB 저장'));
icon('help', CircleHelp, tr('Controls & credits', '조작 방법과 출처'));
icon('home', Focus, tr('Fit instrument', '전체 보기'));
icon('out', Minus, tr('Zoom out', '축소'));
icon('in', Plus, tr('Zoom in', '확대'));

const nav = document.querySelector('nav')!;
const buttons = all.map((item, i) => {
  if (choices[i]) {
    const label = document.createElement('h2');
    label.textContent = choices[i];
    nav.append(label);
  }
  const b = document.createElement('button');
  b.id = item.id;
  b.innerHTML = `<i class="sample"></i><span><small>${labels[i]}</small>${tabNames[i]}</span>`;
  b.onclick = () => void select(i);
  nav.append(b);
  return b;
});
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(31, 1, 0.006, 35);
const canvas = el('viewport').querySelector('canvas')!;
const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
const relight = light(scene, renderer);
const control = new OrbitControls(camera, canvas);
control.minDistance = 0.055;
control.maxDistance = 10;
control.zoomToCursor = true;
const v = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
let current = -1,
  view = 0,
  generation = 0;
const materialChoice = el('board').querySelector('select')!;
const rig = new T.Group();
scene.add(rig);
let active: T.Group | undefined;
const bank = new Map<number, T.Group>();
const floor = drumFloor(scene);
const draw = () => renderer.render(scene, camera);
control.addEventListener('change', draw);
const facing = [
  tr('Front', '정면'),
  tr('Body', '바디'),
  tr('Headstock', '헤드'),
  tr('Bridge', '브리지'),
  tr('Back', '뒷면'),
  tr('Tuners', '헤드머신'),
  tr('Frets', '지판'),
];
const kitViews = [
  tr('Full kit', '전체'),
  tr('Toms', '탐'),
  tr('Kick', '킥'),
  tr('Overhead', '상단'),
  tr('Player', '연주자'),
  tr('Snare', '스네어'),
  tr('Cymbal', '심벌'),
  tr('Wires', '스내피'),
  tr('Pedal', '페달'),
];

function stop() {
  control.autoRotate = false;
  btn('spin').setAttribute('aria-pressed', 'false');
  renderer.setAnimationLoop(null);
}
function frame(i: number) {
  if (current < 0) return;
  stop();
  view = i;
  const item = all[current],
    root = active!;
  rig.rotation.z = 0;
  rig.position.setScalar(0);
  rig.updateMatrixWorld(true);
  const drums = !('scale' in item);
  const bounds = new T.Box3().setFromObject(root, true);
  const center = bounds.getCenter(v()),
    size = bounds.getSize(v());
  let target = center,
    dir = v(0.001, 0.001, 1),
    width = size.x * 1.12,
    height = size.y * 1.17;
  if (!drums) {
    const bass = item.id === '4001';
    if (i === 1) {
      target = v(bass ? 0.14 : 0.048, -0.004, -0.02);
      dir = v(-0.26, 0.35, 1);
      width = bass ? 0.62 : 0.56;
      height = 0.41;
    }
    if (i === 2) {
      target = v(item.scale + 0.085, -0.006, -0.02);
      width = 0.274;
      height = 0.17;
      dir = v(-0.12, -0.16, 1);
    }
    if (i === 3) {
      target = v(0.035, -0.022, -0.01);
      width = 0.27;
      height = 0.175;
      dir = v(-0.57, 0.51, 1);
    }
    if (i === 4) dir = v(0.001, 0.001, -1);
    if (i === 5) {
      target = v(item.scale + 0.09, 0, -0.02);
      width = 0.277;
      height = 0.164;
      dir = v(0.145, 0.28, -1);
    }
    if (i === 6) {
      target = v(item.scale * 0.58, 0, -0.004);
      width = 0.294;
      height = 0.136;
      dir = v(-0.45, 0.56, 1);
    }
    if (camera.aspect < 0.83 && [0, 4].includes(i)) {
      rig.rotation.z = Math.PI / 2;
      rig.position.copy(center).sub(center.clone().applyQuaternion(rig.quaternion));
      [width, height] = [height, width];
    }
  } else {
    ({ target, dir, width, height } = drumView(root, i));
  }
  const dist = (0.5 * Math.max(height, width / camera.aspect)) / Math.tan((camera.fov * Math.PI) / 360);
  control.target.copy(target);
  camera.position.copy(target).addScaledVector(dir.normalize(), dist);
  control.update();
  Array.from(el('views').children).forEach((n, j) => n.setAttribute('aria-pressed', String(i === j)));
  draw();
}
function resize() {
  const width = canvas.clientWidth,
    height = canvas.clientHeight;
  if (!width || !height) return;
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  frame(view);
  buttons[current]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
new ResizeObserver(resize).observe(el('viewport'));
resize();

if (params.get('board') === 'maple') materialChoice.value = 'maple';
materialChoice.onchange = () => void select(current, view);
async function select(
  i: number,
  angle = current >= 0 && !('scale' in all[current]) && all[i] && !('scale' in all[i]) ? view : 0,
) {
  const item = all[i];
  if (!item) return;
  const keepView =
    current === i && angle === view ? { pos: camera.position.clone(), target: control.target.clone() } : null;
  const next = ++generation;
  const hide = () => {
    btn('download').disabled = current < 0;
    main.removeAttribute('aria-busy');
  };
  main.setAttribute('aria-busy', 'true');
  btn('download').disabled = true;
  try {
    const guitar = 'kind' in item && item.kind === 'guitar';
    const custom = guitar && materialChoice.value === 'maple';
    const key = custom ? i + all.length : i;
    const root =
      bank.get(key) ?? ('kind' in item ? createModel(item.id, custom).root : await buildKit(item.id));
    if (next !== generation) return;
    bank.set(key, root);
    active?.removeFromParent();
    active = root;
    rig.rotation.z = 0;
    rig.position.setScalar(0);
    rig.add(root);
    rig.updateMatrixWorld(true);
    el('board').hidden = !guitar;
    current = i;
    const drum = !('scale' in item);
    relight(drum);
    floor(drum ? root : null);
    document.querySelector('h1')!.textContent = item.name;
    el('make').textContent =
      String(i + 1).padStart(2, '0') +
      '    /    ' +
      String(all.length).padStart(2, '0') +
      '     ·     ' +
      (drum ? choices[3] : i === 2 ? choices[2] : choices[0]);
    el('spec').textContent =
      item.finish +
      ('scale' in item
        ? '   ·   ' +
          (item.scale * 1000).toFixed(0) +
          ' mm   ·   ' +
          item.frets +
          tr(' frets', '프렛') +
          (item.id === '4001' ? tr('   ·   Finished rosewood', '   ·   코팅 로즈우드') : '')
        : tr('   ·   5 pieces', '   ·   5기통') + '   ·   ' + bronzeFamilies[item.id]);
    el('views').replaceChildren(
      ...(drum ? kitViews : facing).map((name, i) => {
        const b = document.createElement('button');
        b.textContent = name;
        b.onclick = () => frame(i);
        return b;
      }),
    );
    buttons.forEach((b, j) => b.setAttribute('aria-pressed', String(j === current)));
    buttons[i].scrollIntoView({ block: 'nearest', inline: 'nearest' });
    frame(angle);
    el('views').children[angle]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (keepView) {
      camera.position.copy(keepView.pos);
      control.target.copy(keepView.target);
      control.update();
      draw();
    }
  } catch (e) {
    if (next === generation) feedback.fail(String(e));
  } finally {
    if (next === generation) hide();
  }
}

btn('lang').onclick = () => {
  const u = new URL(location.href);
  u.searchParams.set('lang', ko ? 'en' : 'ko');
  u.searchParams.set('board', materialChoice.value);
  u.searchParams.set('model', all[current]?.id ?? 'tl62b');
  location.href = u.href;
};
btn('home').onclick = () => frame(0);
btn('spin').onclick = () => {
  if (control.autoRotate) {
    stop();
    return;
  }
  btn('spin').setAttribute('aria-pressed', 'true');
  control.autoRotate = true;
  control.autoRotateSpeed = 1.8;
  let prev = performance.now();
  renderer.setAnimationLoop(ms => {
    control.update(Math.min(0.1, (ms - prev) / 1000));
    prev = ms;
  });
};
function zoom(factor: number) {
  const dir = camera.position.clone().sub(control.target);
  camera.position.copy(control.target).addScaledVector(dir, factor);
  control.update();
}
btn('in').onclick = () => zoom(0.78);
btn('out').onclick = () => zoom(1 / 0.78);
btn('download').onclick = async () => {
  const root = active;
  if (!root) return;
  const id = all[current].id + (root.userData.spec?.board === 'maple-gloss' ? '-maple' : '');
  let blob: Blob;
  const save = () => {
    const a = document.createElement('a');
    a.download = id + '.glb';
    a.href = URL.createObjectURL(blob);
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  };
  btn('download').disabled = true;
  try {
    await feedback.run(
      'asset',
      tr('Preparing GLB', 'GLB 준비 중'),
      tr('Model ready', '모델 준비 완료'),
      { label: tr('Save again', '다시 저장'), run: save },
      async () => {
        const result = await new GLTFExporter().parseAsync(root, { binary: true, onlyVisible: true });
        if (!(result instanceof ArrayBuffer)) throw Error('Invalid binary output');
        blob = new Blob([result], { type: 'model/gltf-binary' });
        save();
      },
    );
  } finally {
    btn('download').disabled = false;
  }
};
document.addEventListener('keydown', e => {
  if (
    e.target instanceof HTMLSelectElement ||
    e.altKey ||
    e.ctrlKey ||
    e.metaKey ||
    document.querySelector('dialog[open]')
  )
    return;
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    e.preventDefault();
    void select((current + all.length + (e.key === 'ArrowLeft' ? -1 : 1)) % all.length);
  }
});
void select(
  Math.max(
    0,
    all.findIndex(x => x.id === params.get('model')),
  ),
);
