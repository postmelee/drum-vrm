import { Quaternion, type Object3D, type PerspectiveCamera } from 'three';
import { msg, translate } from '../i18n';
import { before, type Show } from './model';
import { v } from './space';
import { ink, tabStrip } from './tab';

const tr = (en: string, ko: string) => translate(msg(en, ko));
const sans = '-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif';
const mono = 'ui-monospace,"SF Mono",Consolas,monospace';
const clock = (t: number) => {
  const ms = Math.max(0, Math.floor(t * 1000 + 0.00001));
  const two = (n: number) => String(Math.floor(n)).padStart(2, '0');
  return two(ms / 60000) + ':' + two((ms / 1000) % 60) + '.' + String(ms % 1000).padStart(3, '0');
};

// The camera rides the neck axis, with a slight roll toward the horizon.
// A scale-based field of view includes the pick, the bridge and the nut.
export function neckCamera(camera: PerspectiveCamera, instrument: Object3D, scale: number) {
  const q = instrument.getWorldQuaternion(new Quaternion());
  const aim = instrument.localToWorld(v(scale * 0.48, 0, 0.002));
  const width = scale * 1.27 + 0.04;
  camera.fov = 31;
  const d = (width * 0.5) / Math.tan((camera.fov * Math.PI) / 360) / camera.aspect;
  camera.position.copy(aim).add(v(0.045, 0.16, 1).normalize().multiplyScalar(d).applyQuaternion(q));
  camera.up
    .set(0, 1, 0)
    .applyQuaternion(q)
    .lerp(v(0, 1, 0), 0.18)
    .normalize();
  camera.lookAt(aim);
  camera.updateProjectionMatrix();
}

/** All views read one already posed stage at a single instant.
 * The score and the video share this compositor during inspection and export. */
export function createMonitor(show: Show, source: HTMLCanvasElement, names: string[]) {
  const canvas = document.createElement('canvas');
  canvas.id = 'monitor';
  canvas.hidden = true;
  canvas.setAttribute('aria-label', tr('Fretboards and TAB', '악기별 지판과 타브'));
  canvas.tabIndex = 0;
  source.after(canvas);
  const g = canvas.getContext('2d', { alpha: false })!;
  const notation = document.createElement('canvas');
  const solo = show.parts.length === 1;
  const viewport = { width: solo ? 1130 : 644, height: 149, scale: 1.5 };
  const tab = tabStrip(notation, show, viewport);
  const count = show.parts.length;
  const top = 96,
    row = (1080 - top) / count,
    left = solo ? 1920 : 979,
    right = solo ? 1920 : 1920 - left;
  const w = left - 56;
  const videoHeight = solo ? 632 : Math.min(row - 2, count === 3 ? 326 : 494);
  const labels = [tr('Index', '검지'), tr('Middle', '중지'), tr('Ring', '약지'), tr('Little', '새끼')];
  function text(
    str: string,
    x: number,
    y: number,
    size: number,
    color: string,
    weight = 500,
    face = sans,
    align: CanvasTextAlign = 'left',
    limit = 1850,
  ) {
    g.fillStyle = color;
    g.font = weight + ' ' + size + 'px ' + face;
    g.textAlign = align;
    g.fillText(str, x, y, limit);
  }
  function rect(x: number, y: number, w: number, h: number, color: string) {
    g.fillStyle = color;
    g.fillRect(x, y, w, h);
  }
  function resize(width: number, height: number) {
    canvas.width = width;
    canvas.height = height;
    viewport.scale = ((width / 1920) * w) / viewport.width;
    return {
      w: Math.max(1, Math.round((width * right) / 1920)),
      h: Math.max(1, Math.round((height * videoHeight) / 1080)),
    };
  }
  function paint(seconds: number, t: number, draw: (i: number) => void) {
    g.setTransform(canvas.width / 1920, 0, 0, canvas.height / 1080, 0, 0);
    g.textBaseline = 'middle';
    rect(0, 0, 1920, 1080, '#0e1014');
    const white = '#f0f2f5',
      muted = '#a1adbd',
      orange = '#ff9e68';
    g.save();
    g.transform(1, 0, -0.24, 1, 39, 46);
    for (const [i, h] of [24, 44, 34, 20].entries()) rect(i * 13, -h / 2, 7, h, orange);
    g.restore();
    text(show.title, 110, 47, 33, white, 650, sans, 'left', 555);
    const bar =
      1 +
      Math.max(
        0,
        before(show.bars, t, n => n),
      );
    text(tr('Bar ', '마디 ') + bar + ' / ' + show.bars.length, 1560, 48, 24, muted, 550, sans, 'right');
    text(clock(seconds), 1880, 48, 31, white, 550, mono, 'right');
    for (const [i, label] of labels.entries()) {
      const x = 715 + i * 150;
      g.beginPath();
      g.roundRect(x, 30, 33, 33, 7);
      g.fillStyle = ink[i + 1];
      g.fill();
      text(String(i + 1), x + 16, 48, 22, '#101318', 750, mono, 'center');
      text(label, x + 46, 48, 23, white);
    }
    rect(0, top - 4, 1920, 4, '#343a44');
    rect(0, top - 4, (1920 * seconds) / show.duration, 4, orange);
    for (let i = 0; i < count; i++) {
      const y = top + row * i;
      draw(i);
      const origin = solo ? 0 : right;
      const nameplate = solo ? y + videoHeight : y;
      g.drawImage(source, 0, solo ? y : y + (row - videoHeight) * 0.5, right, videoHeight);
      rect(origin, nameplate, left, y + row - nameplate - 2, '#14191f');
      const line = solo ? nameplate + 56 : y + row * 0.5 - 109;
      const state = tab.draw(show.parts[i], t);
      text(names[i], origin + 42, line - 9, 33, white, 650);
      text(state?.technique || '', origin + left - 44, line - 9, 28, orange, 600, sans, 'right', 280);
      if (state?.summary && state.summary !== '—') {
        text(state.summary, origin + 202, line - 9, 23, '#c6d0da', 550, mono, 'left', solo ? 1140 : 420);
      }
      g.drawImage(notation, origin + 28, line + 29, w, (w * viewport.height) / viewport.width);
      rect(0, y + row - 2, 1920, 2, '#414952');
    }
  }
  return { canvas, resize, paint };
}
