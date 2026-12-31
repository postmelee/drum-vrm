import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { lightRoom } from './viewer-room.mjs';
import { pairPicker, sharedPhase } from './viewer-pairs.mjs';
import { motionLabels } from './motion-labels.mjs';

const el = id => document.getElementById(id);
const canvas = document.querySelector('canvas');
const club = JSON.parse(el('club')?.textContent ?? 'null');
const pairs = JSON.parse(el('pairs')?.textContent ?? 'null');
const isGroup = i => club && !pairs && i < 2;
let selector, picker;
if (club) {
  document.title = pairs ? 'Pairs' : 'Pit Room';
  document.querySelector('h1').lastChild.textContent = document.title;
  el('moves').classList.add('club');
  if (pairs) picker = pairPicker(el('moves'), pairs);
  else {
    el('moves').replaceChildren(
      ...club.slice(0, 2).map(key => {
        const button = document.createElement('button');
        button.dataset.text = key;

        return button;
      }),
    );
    selector = document.createElement('select');
    selector.id = 'clip';
    selector.dataset.label = 'single';
    for (let i = 1; i < club.length; i++) {
      const option = document.createElement('option');
      option.value = String(i);
      if (i === 1) option.disabled = true;
      selector.append(option);
    }
    selector.selectedIndex = 0;
    selector.hidden = club.length === 2;
    el('moves').append(selector);
  }
  el('view').hidden = true;
  el('angles').hidden = false;
  document.querySelectorAll('.name').forEach(n => (n.hidden = true));
}
const words = {
  Club: ['전체 관객', 'Crowd'],
  Entrants: ['진입 관객', 'Entrants'],
  single: ['개인 동작', 'Solo moves'],
  glb: ['선택한 조합을 GLB로 저장', 'Save selected GLB'],
  Windmill: ['윈드밀', 'Windmill'],
  Slam: ['슬램', 'Slam'],
  Rebound: ['점프', 'Rebound'],
  pit: ['6인', 'Pit'],
  duel: ['대결', 'Duel'],
  pitHint: ['여섯 명 함께 보기', 'Six dancers together'],
  duelHint: ['44초 대결', '44-second duel'],
  camera: ['카메라', 'Camera'],
  front: ['정면', 'Front'],
  oblique: ['사선', 'Diagonal'],
  high: ['위에서', 'Overhead'],
  requirements: [
    'WebGL 2를 지원하는 브라우저에서 하드웨어 가속을 켜고 다시 여세요.',
    'Enable graphics acceleration and reopen this file in a browser with WebGL 2 support.',
  ],
  move: ['동작', 'Movement'],
  twostep: ['투스텝', 'Two-step'],
  stomp: ['스톰프', 'Stomp'],
  mosh: ['모시', 'Mosh'],
  pulse: ['바운스', 'Pulse'],
  home: ['시점 복원', 'Reset camera'],
  rig: ['관절', 'Joints'],
  lang: ['English', '한국어'],
  subject: ['표시할 관객', 'Dancers'],
  ny: ['뉴욕', 'New York'],
  fl: ['플로리다', 'Florida'],
  both: ['나란히', 'Compare'],
  back: ['이전 프레임', 'Previous frame'],
  next: ['다음 프레임', 'Next frame'],
  play: ['재생', 'Play'],
  pause: ['일시정지', 'Pause'],
  time: ['재생 위치', 'Playhead'],
  canvas: ['관객 동작 보기', 'Audience motion viewer'],
  speed: ['재생 속도', 'Speed'],
  expand: ['전체 화면', 'Full screen'],
  exit: ['전체 화면 종료', 'Exit full screen'],
  keys: [
    '드래그로 회전, 휠로 확대·축소, 스페이스로 재생·정지, 좌우 키로 한 프레임 이동',
    'Drag to orbit, scroll to zoom, Space to play or pause, arrows to step one frame.',
  ],
};
let lang = Number(new URL(location.href).searchParams.get('lang') === 'en');
function locale() {
  document.documentElement.lang = lang ? 'en' : 'ko';
  el('lang').textContent = lang ? '한국어' : 'EN';
  document.querySelectorAll('[data-text]').forEach(e => {
    e.textContent = words[e.dataset.text][lang];
  });
  document.querySelectorAll('[data-label]').forEach(e => {
    const label = words[e.dataset.label][lang];
    e.setAttribute('aria-label', label);
    if (e.tagName === 'BUTTON') e.title = label;
  });
  if (selector)
    Array.from(selector.options).forEach((o, index) => {
      const key = club[index + 1];
      const name = index ? motionLabels.get(key) : words.single;
      const layer = club.length - Number(el('club').dataset.layers ?? 0);
      const prefix = index + 1 >= layer ? ['상체 · ', 'Upper · '][lang] : '';
      o.textContent = prefix + (name?.[lang] ?? key);
    });
  picker?.locale(lang);
  canvas.title = words.keys[lang];
}
function select(group, value) {
  [...el(group).children].forEach((b, i) => b.setAttribute('aria-pressed', String(i === value)));
}
let playing = !matchMedia('(prefers-reduced-motion: reduce)').matches;
function play(on) {
  playing = on;
  el('play').dataset.label = on ? 'pause' : 'play';
  el('glyph').setAttribute('d', on ? 'M6 5h3v14H6zM15 5h3v14h-3z' : 'M7 5v14l12-7z');
  locale();
}
locale();
el('lang').onclick = () => {
  lang = 1 - lang;
  locale();
};

// Marking each bone's actual endpoints in world space reveals joint order on
// fast turns. A separate camera layer keeps markers out of floor reflections.
function rigOverlay(root, scene, index, prefix) {
  const bones = [];
  root.traverse(b => {
    if (b.isBone && b.name.startsWith(prefix)) bones.push(b);
  });
  const links = bones.filter(b => b.parent.isBone);
  function batch(geometry, count, color, order) {
    const material = new T.MeshBasicMaterial({
      color,
      depthTest: false,
      depthWrite: false,
      transparent: true,
      toneMapped: false,
    });
    const batch = new T.InstancedMesh(geometry, material, count);
    batch.renderOrder = order;
    batch.layers.set(1);
    batch.frustumCulled = false;
    scene.add(batch);
    return batch;
  }
  const joints = batch(new T.SphereGeometry(0.018, 10, 8), bones.length, 0xffffff, 12);
  const rods = batch(new T.CylinderGeometry(0.007, 0.007, 1, 7), links.length, index ? 0x57e5ff : 0xff9954, 11);
  const marker = new T.Object3D();
  const a = new T.Vector3(),
    b = new T.Vector3(),
    y = new T.Vector3(0, 1, 0);
  return visible => {
    joints.visible = rods.visible = visible;
    if (!visible) return;
    bones.forEach((bone, i) => joints.setMatrixAt(i, marker.matrix.identity().copyPosition(bone.matrixWorld)));
    links.forEach((bone, i) => {
      a.setFromMatrixPosition(bone.matrixWorld);
      b.setFromMatrixPosition(bone.parent.matrixWorld);
      marker.position.copy(a).lerp(b, 0.5);
      marker.scale.y = a.sub(b).length();
      marker.quaternion.setFromUnitVectors(y, a.normalize());
      marker.updateMatrix();
      rods.setMatrixAt(i, marker.matrix);
    });
    rods.instanceMatrix.needsUpdate = joints.instanceMatrix.needsUpdate = true;
  };
}

const families = ['TwoStep', 'Stomp', 'Mosh', 'Pulse'];
const mod = T.MathUtils.euclideanModulo;
async function actor(i, scene, room) {
  const source = el('dancer' + i);
  const raw = atob(source.textContent);
  const data = new Uint8Array(raw.length);
  for (let k = 0; k < data.length; k++) data[k] = raw.charCodeAt(k);
  const file = pairs ? new Blob([data], { type: 'model/gltf-binary' }) : undefined;
  source.remove();
  const model = await new GLTFLoader().parseAsync(data.buffer, '');
  const root = model.scene;
  scene.add(root);
  root.traverse(o => {
    if (o.isMesh) {
      o.frustumCulled = false;
      o.castShadow = true;
    }
  });
  const voices = club ? 1 : i === 2 ? 6 : i === 3 ? 2 : 1;
  const marks = [];
  const helpers = Array.from({ length: voices }, (_, j) => {
    const prefix = voices > 1 ? 'P' + (j + 1) + '_' : '';
    if (voices === 6) {
      const base = root.getObjectByName(prefix + 'Hips').parent;
      marks.push(base.getWorldPosition(new T.Vector3()));
    }
    const overlay = rigOverlay(root, scene, voices > 1 ? j % 2 : i, prefix);
    // The two larger groups have prefixed skeletons and a single
    // instanced overlay. Use the directional shadow map for their feet.
    const contact = isGroup(i) ? () => {} : room.attach(root, prefix);
    return (visible, rig) => {
      contact();
      overlay(visible && rig);
    };
  });
  if (marks.length) room.marks(marks);
  const mixer = new T.AnimationMixer(root);
  const names = club
    ? [club[i]]
    : i < 2
      ? families.map((name, id) => (id === 3 ? name : (i ? 'FL_' : 'NY_') + name))
      : [i === 2 ? 'Pit' : 'Duel'];
  const clips = names.map(name => {
    const clip = T.AnimationClip.findByName(model.animations, name);
    if (!clip?.duration) throw Error('Missing movement ' + name);
    return clip;
  });
  let active = -1;
  const name = document.querySelector(i ? '.name.fl' : '.name.ny');
  return {
    name,
    file,
    durations: clips.map(c => c.duration),
    pose(id, seconds, lane, show, rig) {
      if (show && id !== active) {
        mixer.stopAllAction();
        mixer.clipAction(clips[id]).reset().play();
        active = id;
      }
      root.visible = show;
      root.position.x = i < 2 ? (i ? lane : -lane) : 0;
      if (show) {
        mixer.setTime(mod(seconds, clips[id].duration));
        root.updateMatrixWorld(true);
      }
      helpers.forEach(update => update(show, rig));
    },
  };
}

async function start() {
  let renderer;
  try {
    renderer = new T.WebGLRenderer({ canvas, antialias: true });
  } catch {
    window.err = 'WebGL 2 unavailable';
    el('requirements').hidden = false;
    canvas.hidden = true;
    document.querySelectorAll('.name').forEach(label => (label.hidden = true));
    document.querySelectorAll('input, select, button:not(#lang)').forEach(control => (control.disabled = true));
    return;
  }
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  const scene = new T.Scene();
  const room = lightRoom(scene);
  const camera = new T.PerspectiveCamera(31, 1, 0.025, 36);
  camera.layers.enable(1);
  const orbit = new OrbitControls(camera, canvas);
  orbit.enablePan = false;
  orbit.minPolarAngle = 0.14;
  orbit.maxPolarAngle = Math.PI / 2 + 0.078;
  orbit.minDistance = 1.35;
  orbit.maxDistance = 5.8;
  const actors = await Promise.all(Array.from({ length: club?.length ?? 4 }, (_, i) => actor(i, scene, room)));
  const [ny, fl, pit, duel] = actors;
  const dancers = [ny, fl];
  const durations = club
    ? actors.flatMap(a => a.durations)
    : [...ny.durations, ...pit.durations, ...duel.durations];
  let family = picker?.initial ?? 0,
    time = isGroup(0) ? 10 : 0,
    who = 1,
    rate = 1,
    rig = false,
    exporting = false;
  let dirty = true,
    startTime = performance.now(),
    width = 0,
    height = 0,
    stacked = false;
  const pair = 1.09;
  // Half-angles expressed as tangents. Sampled joint envelopes include the
  // hands above the jumper, the outermost shoes and near-side perspective.
  const framing = [
    [
      [0.242, 0.583],
      [0.377, 0.54],
      [0.384, 0.478],
    ],
  ];
  let direction = 0;
  function focusHeight(id) {
    if (!club) return id === 4 ? 0.69 : 0.92;
    return isGroup(id) ? (id === 0 ? 0.8 : 0.86) : 1.01;
  }
  function fit(aspect, duo, pit, id = family, view = direction) {
    if (club) {
      if (pairs) id = 2;
      const [height, span] =
        id === 0
          ? framing[0][view]
          : id === 1
            ? [
                [0.32, 0.589],
                [0.38, 0.56],
                [0.489, 0.544],
              ][view]
            : [
                [0.306, 0.304],
                [0.29, 0.298],
                [0.264, 0.28],
              ][view];
      return T.MathUtils.radToDeg(2 * Math.atan(Math.max(height, span / aspect)));
    }
    if (pit) return T.MathUtils.radToDeg(2 * Math.atan(Math.max(0.263, 0.475 / aspect)));
    const size = Math.max(2.52, (duo ? 4.74 : 2.53) / aspect);
    return T.MathUtils.radToDeg(2 * Math.atan(size / 8.84));
  }
  function preset(index) {
    const all = isGroup(family) && family === 0;
    const group = club ? isGroup(family) && family === 1 : family === 4;
    orbit.maxDistance = all ? 21 : group ? 17 : 5.8;
    orbit.minDistance = group ? 2.5 : 1.35;
    const eye = all
      ? [
          [0, 7.15, 13.5],
          [7.4, 8.3, 11.87],
          [0.22, 16.8, 1.77],
        ]
      : group
        ? [
            [0, 5.21, 10.2],
            [5.08, 6.31, 9.25],
            [0.25, 11.85, 1.55],
          ]
        : [
            [0, 1.37, 4.4],
            [2.38, 1.78, 4.4],
            [0, 5.48, 1.48],
          ];
    camera.position.fromArray(eye[index]);
    orbit.target.set(0, focusHeight(family), all ? -0.94 : 0);
    direction = index;
    if (club) {
      camera.fov = fit(camera.aspect, false, false);
      camera.updateProjectionMatrix();
    }
    orbit.update();
    dirty = true;
  }
  function reset() {
    preset(0);
    select('angles', 0);
  }
  function resize() {
    if (exporting) return;
    const ratio = Math.min(window.devicePixelRatio, 2);
    width = Math.max(2, Math.round(canvas.clientWidth * ratio));
    height = Math.max(2, Math.round((canvas.clientHeight * ratio) / 2) * 2);
    renderer.setSize(width, height, false);
    stacked = !club && family < 4 && who === 1 && width / height < 1.04;
    camera.aspect = width / (height / (stacked ? 2 : 1));
    camera.fov = fit(camera.aspect, (who === 1 || family >= 4) && !stacked, family === 4);
    camera.updateProjectionMatrix();
    dirty = true;
  }
  const point = new T.Vector3();
  function draw(cam, id, t, view, showBones, pane = -1) {
    if (club) {
      room.lanes(isGroup(id) ? id - 2 : 0);
      actors.forEach((a, index) => a.pose(0, t, 0, index === id, showBones));
      renderer.render(scene, cam);
      return;
    }
    const lane = id === 4 ? -1 : id === 5 || view === 1 ? pair : 0;
    room.lanes(lane);
    pit.pose(0, t, 0, id === 4, showBones);
    duel.pose(0, t, 0, id === 5, showBones);
    dancers.forEach((d, i) => {
      const visible = id === 5 || (id < 4 && (view === 1 || view === i * 2));
      d.pose(id, t, lane, visible && id < 4, showBones);
      if (exporting || (pane !== -1 && pane !== i)) return;
      point.set(i ? lane : -lane, 0, 0).project(cam);
      d.name.hidden =
        !visible ||
        Math.abs(point.x) > 0.83 ||
        (lane > 0 && Math.abs(cam.position.z) < 0.35 * Math.hypot(cam.position.z, cam.position.x));
      d.name.style.left = 50 + point.x * 50 + '%';
      d.name.style.bottom = pane === 0 ? '51%' : pane === 1 ? '1%' : '';
    });
    renderer.render(scene, cam);
  }
  function render() {
    camera.updateMatrixWorld();
    if (stacked) {
      renderer.setScissorTest(true);
      for (let i = 0; i < 2; i++) {
        renderer.setViewport(0, ((1 - i) * height) / 2, width, height / 2);
        renderer.setScissor(0, ((1 - i) * height) / 2, width, height / 2);
        draw(camera, family, time, i * 2, rig, i);
      }
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, width, height);
    } else draw(camera, family, time, who, rig);
    el('cursor').textContent = time.toFixed(3) + ' s';
    el('end').textContent = durations[family].toFixed(3) + ' s';
    el('frame').value =
      Math.min(1 + Math.floor(time * 60 + 1e-6), Math.round(durations[family] * 60)) +
      ' / ' +
      Math.round(durations[family] * 60) +
      ' f';
    const slider = el('time');
    slider.value = time / durations[family];
    slider.style.setProperty('--amount', slider.value * 100 + '%');
    slider.style.setProperty(
      '--step',
      club
        ? pairs
          ? 100 / pairs[family].gestures + '%'
          : isGroup(family)
            ? '2.5%'
            : '12.5%'
        : family === 5
          ? 100 / 44 + '%'
          : family === 2 || family === 4
            ? '6.25%'
            : '12.5%',
    );
    slider.setAttribute('aria-valuetext', el('cursor').textContent);
    dirty = false;
  }

  orbit.addEventListener('change', () => {
    dirty = true;
  });
  new ResizeObserver(resize).observe(canvas);
  function buttons(group, value, action) {
    select(group, value);
    [...el(group).children].forEach((button, i) => {
      if (button === selector) return;
      button.onclick = () => {
        select(group, i);
        action(i);
        dirty = true;
      };
    });
  }
  function switchMove(i) {
    if (selector) {
      selector.selectedIndex = Math.max(0, i - 1);
      selector.classList.toggle('active', i > 1);
      selector.removeAttribute('aria-pressed');
    }
    const reframe = i !== family && (club || i >= 4 || family >= 4);
    family = i;
    time = 0;
    el('view').hidden = !!club || i >= 4;
    el('angles').hidden = !club && i < 4;
    if (reframe) {
      resize();
      reset();
    }
    dirty = true;
  }
  if (picker) {
    const save = el('pair-file');
    save.hidden = false;
    save.onclick = () => {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(actors[family].file);
      link.download = club[family] + '.glb';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    };
    picker.listen(i => {
      time = durations[i] * sharedPhase(pairs[family], pairs[i], time / durations[family]);
      family = i;
      dirty = true;
    });
  } else buttons('moves', family, switchMove);
  if (selector) {
    selector.removeAttribute('aria-pressed');
    selector.onchange = () => {
      const i = Number(selector.value);
      select('moves', i);
      switchMove(i);
    };
  }
  buttons('angles', 0, preset);
  buttons('view', who, i => {
    who = i;
    resize();
    reset();
  });
  buttons('speed', 2, i => {
    rate = [0.25, 0.5, 1][i];
  });
  el('home').onclick = reset;
  el('rig').onclick = () => {
    rig = !rig;
    el('rig').setAttribute('aria-pressed', String(rig));
    dirty = true;
  };
  el('expand').hidden = !document.fullscreenEnabled;
  el('expand').onclick = () =>
    document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
  document.addEventListener('fullscreenchange', () => {
    el('expand').dataset.label = document.fullscreenElement ? 'exit' : 'expand';
    locale();
  });
  const toggle = () => play(!playing);
  function step(sign) {
    play(false);
    const frames = Math.round(durations[family] * 60);
    time = mod(Math.floor(time * 60 + 1e-6) + sign, frames) / 60;
    dirty = true;
  }
  el('play').onclick = toggle;
  el('back').onclick = () => step(-1);
  el('next').onclick = () => step(1);
  el('time').oninput = e => {
    play(false);
    time = durations[family] * e.target.valueAsNumber;
    dirty = true;
  };
  // Leave Space available to operate focused buttons for keyboard navigation.
  document.addEventListener('click', e => {
    if (e.detail && e.target.closest('button')) canvas.focus({ preventScroll: true });
  });
  document.addEventListener('keydown', e => {
    if (e.altKey || e.ctrlKey || e.metaKey || exporting || e.target.tagName === 'SELECT') return;
    if (e.code === 'Space' && e.target.tagName !== 'BUTTON') {
      if (!e.repeat) toggle();
    } else if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') step(e.code === 'ArrowLeft' ? -1 : 1);
    else return;
    e.preventDefault();
  });
  function animate(now) {
    if (!exporting) {
      if (playing) time = mod(time + (Math.max(0, now - startTime) * rate) / 1000, durations[family]);
      if (playing || dirty) render();
    }
    startTime = now;
    requestAnimationFrame(animate);
  }
  reset();
  resize();
  play(playing);
  render();
  requestAnimationFrame(animate);

  // Keep export framing independent of the inspection controls and playback clock.
  const lens = new T.PerspectiveCamera(31, 16 / 9, 0.025, 36);
  window.room = {
    durations,
    frame(id, seconds, w = 1920, h = 1080) {
      if (!Number.isInteger(id) || !durations[id] || !Number.isFinite(seconds) || !(w > 0 && h > 0))
        throw Error('Invalid render frame');
      exporting = true;
      if (canvas.width !== w || canvas.height !== h) renderer.setSize(w, h, false);
      lens.aspect = w / h;
      if (isGroup(id) && id === 0) {
        lens.position.set(7.4, 8.3, 11.87);
        lens.lookAt(0, focusHeight(id), -0.94);
      } else if (club ? isGroup(id) && id === 1 : id === 4) {
        lens.position.set(1.43 * Math.cos((seconds * 2 * Math.PI) / durations[id]), 5.21, 10.2);
        lens.lookAt(0, focusHeight(id), 0);
      } else {
        lens.position.set(0, 1.37, 4.4);
        lens.lookAt(0, focusHeight(id), 0);
      }
      lens.fov = fit(lens.aspect, true, id === 4, id, isGroup(id) && id === 0 ? 1 : 0);
      lens.updateProjectionMatrix();
      draw(lens, id, seconds, 1, false);
      return canvas;
    },
    release() {
      exporting = false;
      startTime = performance.now();
      resize();
      render();
    },
  };
}
start().catch(error => {
  window.err = String(error);
  console.error(error);
});
