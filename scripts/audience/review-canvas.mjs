import { makeScene } from './impact-scene.mjs';

// Both review films render their two views independently at one source time.
export function reviewCanvas({ enc, lang, height }) {
  const tr = (ko, en) => (lang === 'ko' ? ko : en);
  const s = window.band.stage;
  const paths = new Int16Array(Uint8Array.from(atob(enc), c => c.charCodeAt(0)).buffer);
  const makeCanvas = (w, h) => {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    return canvas;
  };
  const canvas = makeCanvas((height * 16) / 9, height);
  const paint = canvas.getContext('2d', { alpha: false, willReadFrequently: false });
  paint.scale(height / 1080, height / 1080);
  const light = '#f1f3f2',
    muted = '#adb8be',
    background = '#101419',
    bar = '#273038',
    yellow = '#f4d598',
    aqua = '#6de1ce',
    coral = '#ff8b60',
    white = '#fff';
  const mono = 'Menlo, Monaco, monospace';
  const sans = '"Apple SD Gothic Neo", -apple-system, system-ui, sans-serif';
  const side = makeCanvas(960, 776);
  side.style.cssText =
    'position:absolute;left:-1250px;top:0;width:960px;height:776px;max-width:none;max-height:none;display:block';
  document.body.append(side);
  const rig = makeScene(side, s.audience.cues, paths);
  rig.resize();
  const e = t => Math.max(0, Math.min(1, t));
  const pad = (x, n = 2) => String(x).padStart(n, '0');
  const clock = t => {
    const c = Math.round(t * 100);
    return pad(Math.floor(c / 6000)) + ':' + pad(Math.floor(c / 100) % 60) + '.' + pad(c % 100);
  };
  const label = (v, x, y, size, color = light, weight = 600, align = 'left', font = sans) => {
    paint.font = weight + ' ' + size + 'px ' + font;
    paint.textAlign = align;
    paint.fillStyle = color;
    paint.textBaseline = 'middle';
    paint.fillText(v, x, y);
  };
  const line = (x, y, w, h, c) => {
    paint.fillStyle = c;
    paint.fillRect(x, y, w, h);
  };
  const dot = (x, y, r, c) => {
    paint.fillStyle = c;
    paint.beginPath();
    paint.arc(x, y, r, 0, Math.PI * 2);
    paint.fill();
  };
  const colors = [aqua, coral];
  return {
    tr,
    s,
    canvas,
    paint,
    light,
    muted,
    background,
    bar,
    yellow,
    aqua,
    coral,
    white,
    mono,
    side,
    rig,
    e,
    pad,
    clock,
    label,
    line,
    dot,
    colors,
  };
}
