import * as T from 'three';
import { makeRig, applyPose } from '../rig.mjs';
import { dressHouse } from '../house-skin.mjs';
import { motionLabels } from '../motion-labels.mjs';
import { sampleClip } from '../../../src/band/crowd/reference.ts';

const el = id => document.getElementById(id);
const canvas = document.querySelector('canvas');
const c = canvas.getContext('2d', { alpha: false });
const clips = JSON.parse(el('data').textContent);
const palette = ['#79e0cf', '#ffa972', '#e3e9ec'];
const language = new URLSearchParams(location.search).get('lang');
let english = (language === 'en' || language === 'ko' ? language : document.documentElement.lang) === 'en';
const text = (ko, en) => (english ? en : ko);
const title = clip => motionLabels.get(clip.name)?.[Number(english)] ?? clip.name;
const vectors = () => new T.Vector3();
const fmt = v => v.toFixed(3).padStart(6, '0');
function write(message, x, y, size, color = '#f5f7f8', align = 'left', mono = false, bold = 550) {
  c.font =
    bold + ' ' + size + 'px ' + (mono ? 'ui-monospace,Menlo,monospace' : '-apple-system,BlinkMacSystemFont,sans-serif');
  c.fillStyle = color;
  c.textAlign = align;
  c.textBaseline = 'middle';
  c.fillText(message, x, y);
}
function line(a, b, width, color) {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.beginPath();
  c.moveTo(...a);
  c.lineTo(...b);
  c.stroke();
}
function dot(p, r, color) {
  c.fillStyle = color;
  c.beginPath();
  c.arc(...p, r, 0, 2 * Math.PI);
  c.fill();
}
function ellipse(x, y, w, h, alpha) {
  c.save();
  c.translate(x, y);
  c.scale(w, h);
  const grad = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  grad.addColorStop(0, 'rgba(0,0,0,' + alpha + ')');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  dot([0, 0], 1, grad);
  c.restore();
}
function avatar() {
  const scene = new T.Scene();
  const gl = new T.WebGLRenderer({ antialias: true, alpha: true });
  gl.setSize(1440, 1440, false);
  gl.toneMapping = T.ACESFilmicToneMapping;
  gl.toneMappingExposure = 1.275;
  const rig = makeRig();
  const jersey = dressHouse(rig.root, rig.bones, 8);
  jersey.frustumCulled = false;
  scene.add(rig.root, jersey, new T.HemisphereLight(0xf6faff, 0x96989d, 1.42));
  for (const [color, value, pos] of [
    [0xffdfbf, 2.27, [2, 3, 4]],
    [0x91eaf4, 2.65, [-2, 3, -3]],
    [0xffb58c, 1.6, [2, 0, -3]],
  ]) {
    const lamp = new T.DirectionalLight(color, value);
    lamp.position.fromArray(pos);
    scene.add(lamp);
  }
  const view = new T.OrthographicCamera(-1.345, 1.345, 1.345, -1.345, 0.01, 40);
  return { scene, gl, rig, view };
}
function main() {
  const { scene, gl, rig, view } = avatar();
  let bones = false,
    index = Math.max(0, clips.findIndex(s => s.hand)),
    time = 0;
  let playing = !matchMedia('(prefers-reduced-motion: reduce)').matches,
    exporting = false;
  const transform = (v, bank) => v.clone().applyAxisAngle(new T.Vector3(0, 1, 0), bank);
  const bone = k => rig.bones[k].getWorldPosition(vectors());
  const points = [0, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];
  const links = [
    [3, 4],
    [9, 10],
    [3, 9],
    [4, 10],
    [3, 5],
    [5, 7],
    [4, 6],
    [6, 8],
    [9, 11],
    [11, 13],
    [10, 12],
    [12, 14],
  ];
  function draw(i, seconds, markers) {
    const clip = clips[i];
    const at = Math.max(0, Math.min(1, seconds / clip.seconds));
    const row = at * (clip.frames.length - 1),
      j = Math.min(Math.floor(row), clip.frames.length - 2),
      w = row - j;
    const base = (clip.direction * Math.PI) / 180;
    const pose = sampleClip(clip, at);
    applyPose(rig, pose);
    view.position.set(-10 * Math.sin(base), 2.102, 10 * Math.cos(base));
    view.lookAt(0, 1.03, 0);
    view.updateMatrixWorld();
    gl.render(scene, view);
    const project = (v, x) => {
      const p = v.clone().project(view);
      return [x + 474 * p.x, 539 - 474 * p.y];
    };
    const pm = (v, x = 1440) => project(v, x);
    const origin = bone('Hips');
    const estimate = (p, f = j, q = w) => {
      const local = vectors()
        .fromArray(clip.points[f][p])
        .lerp(vectors().fromArray(clip.points[f + 1][p]), q);
      return project(transform(local, -base).add(origin), 480);
    };
    const bg = c.createLinearGradient(0, 0, 0, 1080);
    bg.addColorStop(0, '#10161d');
    bg.addColorStop(0.62, '#19232e');
    bg.addColorStop(1, '#10161c');
    c.fillStyle = bg;
    c.fillRect(0, 0, 1920, 1080);
    c.lineCap = 'round';
    c.lineJoin = 'round';
    const floor = project(vectors(), 480)[1];
    for (const x of [480, 1440]) {
      for (let k = -5; k <= 5; k++) line([x + 80 * k, 153], [x + 80 * k, floor], 1, '#ffffff09');
      for (let k = 0; k <= 9; k++) line([x - 400, floor - k * 80], [x + 400, floor - k * 80], 1, '#ffffff0c');
      line([x - 400, floor], [x + 400, floor], 1.8, '#d2dfe842');
      for (let k = -5; k <= 5; k++) line([x + 80 * k, floor - 4], [x + 80 * k, floor + 4], 1.5, '#d2dfe848');
      ellipse(x, floor + 3, 260, 28, 0.38);
    }
    line([960, 137], [960, 942], 2, '#32404d');
    const a = clip.points[j].map((_, id) => estimate(id));
    const lighting = clip.confidence[j];
    // Keep the measured image-side track visible before any gap correction.
    for (const k of clip.upperOnly ? [7, 8] : [7, 8, 13, 14]) {
      for (let n = 1; n <= Math.min(6, j); n++) {
        const alpha = (1 - n / 7) * 0.37;
        c.globalAlpha = alpha;
        line(estimate(k, j - n + 1), estimate(k, j - n), 6 - n * 0.65, palette[(k + 1) % 2]);
      }
      c.globalAlpha = 1;
    }
    function skeleton(a, small = false) {
      const middle = [(a[3][0] + a[4][0]) / 2, (a[3][1] + a[4][1]) / 2];
      const hips = [(a[9][0] + a[10][0]) / 2, (a[9][1] + a[10][1]) / 2];
      const size = small ? 0.57 : 1;
      line(a[0], middle, 8 * size, '#b8c6cd');
      line(middle, hips, 8 * size, '#b8c6cd');
      for (const [u, v] of links) {
        if (clip.upperOnly && v > 10) continue;
        const mixed = u % 2 !== v % 2;
        const color = mixed ? palette[2] : palette[(v + 1) % 2];
        line(a[u], a[v], (mixed ? 6 : 10) * size, color);
      }
      for (const k of points) {
        if (clip.upperOnly && k > 10) continue;
        const radius = k === 0 ? 22 : k < 5 ? 10 : 12;
        const color = k === 0 ? palette[2] : palette[(k + 1) % 2];
        dot(a[k], radius * size, '#111820');
        dot(a[k], (radius - 3) * size, color);
        if (!small && lighting[k][0] < 0.42) dot(a[k], (radius - 5) * size, '#111820');
      }
    }
    skeleton(a);
    for (const s of ['Left', 'Right']) {
      const foot = bone(s + 'Foot');
      const [x, y] = pm(new T.Vector3(foot.x, 0, foot.z));
      ellipse(x, y, 73, 16, 0.74 * Math.exp(-7 * Math.max(0, foot.y - 0.09)));
    }
    c.drawImage(gl.domElement, 966, 65, 948, 948);
    if (markers) {
      const coords = [pm(bone('Head'))];
      for (const part of ['UpperArm', 'LowerArm', 'Hand', 'UpperLeg', 'LowerLeg', 'Foot']) {
        const k = { UpperArm: 3, LowerArm: 5, Hand: 7, UpperLeg: 9, LowerLeg: 11, Foot: 13 }[part];
        coords[k] = pm(bone('Left' + part));
        coords[k + 1] = pm(bone('Right' + part));
      }
      skeleton(coords, true);
    }
    write('MOTION  STUDY', 77, 67, 26, palette[0], 'left', true, 700);
    write(
      String(i + 1).padStart(2, '0') + ' / ' + String(clips.length).padStart(2, '0'),
      1837,
      67,
      26,
      '#b4c0c9',
      'right',
      true,
    );
    write(title(clip), 960, 66, 40, '#f5f8fc', 'center', false, 670);
    const now = clip.start + seconds;
    const edits = clip.edits.filter(([id, start, end]) =>
      (!clip.upperOnly || id <= 10) && start <= now && now <= end,
    );
    for (const [id] of edits) {
      c.lineWidth = 4;
      c.strokeStyle = '#ffd27f';
      c.beginPath();
      c.arc(...a[id], 23, 0, 2 * Math.PI);
      c.stroke();
    }
    const track = clip.upperOnly ? text('추정 관절  ·  상체', 'Tracked upper body') : text('추정 관절', 'Tracked joints');
    const fit = clip.upperOnly ? text('3D 리그  ·  하체 기본 자세', '3D rig  ·  neutral legs') : text('3D 리그', '3D rig');
    write(track, 480, 132, 31, '#ccd7dd', 'center');
    write(
      edits.length ? fit + text('  ·  가림 구간 보정', '  ·  occlusion correction') : fit,
      1440,
      132,
      31,
      edits.length ? '#ffd27f' : '#ccd7dd',
      'center',
    );
    for (const [n, label] of [text('왼쪽', 'Left'), text('오른쪽', 'Right')].entries()) {
      dot([88 + n * 144, 1002], 8, palette[n]);
      write(label, 110 + n * 144, 1002, 24, '#ccd7dd');
    }
    write(text('원본  ', 'SOURCE  ') + fmt(clip.start + seconds) + ' s', 960, 1002, 25, '#e2e7e9', 'center', true);
    write(
      '30 Hz  /  ' +
        String(Math.round(row) + 1).padStart(3, '0') +
        ' of ' +
        String(clip.frames.length).padStart(3, '0'),
      1839,
      1002,
      23,
      '#c3cdd6',
      'right',
      true,
    );
    line([80, 1042], [1840, 1042], 4, '#33424c');
    line([80, 1042], [80 + 1760 * at, 1042], 4, palette[0]);
    return canvas;
  }

  // Keep the exported frame identical for every viewport. In portrait,
  // stack the two projected views at a common scale.
  const portrait = el('portrait');
  const tall = matchMedia('(max-aspect-ratio: 9/10)');
  const panel = portrait.getContext('2d', { alpha: false });
  function stack() {
    if (!tall.matches) return;
    for (const i of [0, 1]) {
      panel.drawImage(canvas, i * 960, 86, 960, 866, 0, i * 869, 960, 866);
    }
    panel.fillStyle = '#32404d';
    panel.fillRect(0, 866, 960, 3);
    panel.fillStyle = '#10161c';
    panel.fillRect(0, 1735, 960, 82);
    panel.drawImage(canvas, 46, 964, 345, 67, 0, 1740, 380, 74);
    panel.drawImage(canvas, 710, 964, 500, 67, 402, 1740, 553, 74);
  }
  let previous = performance.now();
  const choose = () => clips[index];
  const setPlaying = on => {
    playing = on;
    el('play').textContent = on ? text('일시정지', 'Pause') : text('재생', 'Play');
  };
  function display() {
    const d = choose().seconds;
    el('time').value = time / d;
    el('clock').textContent = fmt(time) + ' / ' + fmt(d) + ' s';
    draw(index, time, bones);
    stack();
  }
  tall.addEventListener('change', display);
  function locale() {
    document.documentElement.lang = english ? 'en' : 'ko';
    el('lang').textContent = english ? '한국어' : 'EN';
    el('bones').textContent = text('관절', 'Joints');
    el('clip').replaceChildren(
      ...clips.map((clip, i) => {
        const scope = clip.upperOnly ? text('  ·  상체', '  ·  Upper body') : '';
        return new Option(String(i + 1).padStart(2, '0') + '  ' + title(clip) + scope, String(i));
      }),
    );
    el('clip').value = String(index);
    for (const [key, ko, en] of [
      ['prev', '이전 프레임', 'Previous frame'],
      ['next', '다음 프레임', 'Next frame'],
      ['speed', '속도', 'Speed'],
      ['time', '재생 위치', 'Playhead'],
      ['fullscreen', '전체 화면', 'Full screen'],
      ['clip', '동작', 'Movement'],
    ]) {
      const value = text(ko, en);
      el(key).setAttribute('aria-label', value);
      el(key).title = value;
    }
    for (const surface of [canvas, portrait])
      surface.setAttribute(
        'aria-label',
        text('추정한 관절과 3D 동작 비교', 'Comparison of tracked joints and the posed 3D rig'),
      );
    setPlaying(playing);
    display();
  }
  function step(delta) {
    setPlaying(false);
    const max = choose().frames.length - 1;
    const k = Math.round((time * max) / choose().seconds);
    time = (((k + delta + max + 1) % (max + 1)) / max) * choose().seconds;
    display();
  }
  el('next').onclick = () => step(1);
  el('prev').onclick = () => step(-1);
  el('time').oninput = e => {
    setPlaying(false);
    time = choose().seconds * e.target.valueAsNumber;
    display();
  };
  el('play').onclick = () => setPlaying(!playing);
  el('clip').onchange = e => {
    index = Number(e.target.value);
    time = 0;
    display();
  };
  el('bones').onclick = () => {
    bones = !bones;
    el('bones').setAttribute('aria-pressed', String(bones));
    display();
  };
  el('lang').onclick = () => {
    english = !english;
    locale();
  };
  el('fullscreen').hidden = !document.fullscreenEnabled;
  el('fullscreen').onclick = () =>
    document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
  document.addEventListener('keydown', event => {
    if (
      exporting ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      ['SELECT', 'INPUT'].includes(event.target.tagName)
    )
      return;
    if (event.key === 'ArrowRight') step(1);
    else if (event.key === 'ArrowLeft') step(-1);
    else if (event.code === 'Space' && event.target.tagName !== 'BUTTON') setPlaying(!playing);
    else return;
    event.preventDefault();
  });
  function update(now) {
    if (!exporting && playing) {
      time = (time + (Math.max(0, now - previous) / 1000) * Number(el('speed').value)) % choose().seconds;
      display();
    }
    previous = now;
    requestAnimationFrame(update);
  }
  // Banks validate keys as ASCII identifiers. Keep links independent
  // of the order of clips and of the displayed language.
  function linkedClip() {
    const found = clips.findIndex(s => s.name === location.hash.slice(1));
    if (found < 0) return;
    index = found;
    time = 0;
    el('clip').value = String(index);
    display();
  }
  locale();
  linkedClip();
  window.addEventListener('hashchange', linkedClip);
  requestAnimationFrame(update);
  window.study = {
    clips: clips.map(s => [s.name, s.seconds]),
    frame: (i, t, overlay = false) => {
      exporting = true;
      return draw(i, t, overlay);
    },
    release: () => {
      exporting = false;
      display();
    },
  };
}
try {
  main();
} catch (err) {
  el('error').textContent = text('WebGL 2를 켜고 파일을 다시 열어 주세요.', 'Enable WebGL 2 and reopen this file.');
  el('error').hidden = false;
  window.err = String(err);
  throw err;
}
