import { msg, translate } from '../i18n';
import { at, beatAt, before, type Show, type TabPart } from './model';

const pitchNames = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const fingers = ['T', '1', '2', '3', '4'];
export const ink = ['#e5ebf3', '#ffa06a', '#82ded1', '#c4b1ff', '#ffcf78'];

// Monitor and video rendering keep their original colors. Read CSS only
// when an interactive strip switches theme, never during each note draw.
const monitor = {
  ink, paper: '#14191f', selected: '#16191d', past: '#767e8b', line: '#323942',
  pitch: '#89939e', bar: '#414958', measure: '#9da4ae', cursor: '#f7854f',
  arrow: '#ffc091', highlight: '#ffac76', pastArrow: '#808c9e', stroke: '#171d24',
};
const lightInk = ['#292929', '#a34b12', '#09675f', '#6035ac', '#795300'];

function pagePalette(canvas: HTMLCanvasElement, dark: boolean) {
  const css = getComputedStyle(canvas);
  const accent = css.getPropertyValue('--accent').trim();
  const muted = css.getPropertyValue('--muted').trim();
  const paper = css.getPropertyValue('--bg').trim();
  return {
    ink: dark ? ink : lightInk, paper, selected: paper, past: muted,
    line: css.getPropertyValue('--soft-border').trim(), pitch: muted,
    bar: css.getPropertyValue('--border').trim(), measure: muted, cursor: accent,
    arrow: accent, highlight: accent, pastArrow: muted, stroke: paper,
  };
}

// Use the same per-attack direction as the blade. There is no arrow
// over a tied or slurred continuation, even between two equal strokes.
function strokeMark(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  dir: number,
  palm: boolean,
  active: boolean,
  past: boolean,
  room: number,
  palette: typeof monitor,
) {
  if (!dir) return;
  const label = palm && room >= 24;
  const compact = room < 36;
  const shade = active ? palette.stroke : past ? palette.pastArrow : palette.arrow;
  if (active) {
    g.fillStyle = palette.highlight;
    g.beginPath();
    const margin = compact ? 6 : 8;
    g.roundRect(x - margin, y - 8, label ? (compact ? 23 : 34) : margin * 2, 16, 4);
    g.fill();
  }
  g.strokeStyle = shade;
  g.lineWidth = 1.65;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(x, y - 5.2 * dir);
  g.lineTo(x, y + 5 * dir);
  g.moveTo(x - 3.8, y + 1.2 * dir);
  g.lineTo(x, y + 5 * dir);
  g.lineTo(x + 3.8, y + 1.2 * dir);
  g.stroke();
  if (label) {
    g.font = compact ? 'bold 8px ui-monospace, monospace' : 'bold 10px ui-monospace, monospace';
    g.fillStyle = shade;
    g.fillText('PM', x + (compact ? 11 : 15.6), y + 0.5);
  }
}

export function tabStrip(
  canvas: HTMLCanvasElement,
  show: Show,
  target?: { width: number; height: number; scale: number },
) {
  const g = canvas.getContext('2d')!;
  let keys: { x: number; time: number }[] = [];
  let dark: boolean | undefined;
  let palette = monitor;
  const draw = (p: TabPart, t: number) => {
    if (!target && dark !== (document.documentElement.dataset.theme === 'dark')) {
      dark = document.documentElement.dataset.theme === 'dark';
      palette = pagePalette(canvas, dark);
    }
    const w = target?.width ?? canvas.clientWidth,
      h = target?.height ?? canvas.clientHeight;
    const d = target?.scale ?? Math.min(2, devicePixelRatio || 1);
    if (!w || !h) return;
    if (canvas.width !== Math.round(w * d) || canvas.height !== Math.round(h * d)) {
      canvas.width = Math.round(w * d);
      canvas.height = Math.round(h * d);
    }
    g.setTransform(d, 0, 0, d, 0, 0);
    g.clearRect(0, 0, w, h);
    g.font = '11px ui-monospace, monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const play = Math.min(178, w * 0.26),
      beat = beatAt(show, t);
    const px = 103;
    const xAt = (q: number) => play + (q - beat) * px;
    const pitch = (h - 52) / Math.max(1, p.strings - 1);
    const yAt = (s: number) => 25 + (p.strings - s) * pitch;
    const box = Math.max(10, Math.min(15, pitch - 0.7));
    const digitFont = `bold ${Math.min(12, Math.floor(box))}px ui-monospace, monospace`;
    g.fillStyle = palette.pitch;
    for (let j = 1; j <= p.strings; j++) {
      const y = yAt(j);
      g.fillText(pitchNames[(p.tuning[j - 1] + p.capo) % 12], 14, y);
      g.fillStyle = palette.line;
      g.fillRect(31, y, w - 30, 1);
      g.fillStyle = palette.pitch;
    }
    g.save();
    g.beginPath();
    g.rect(31, 0, w - 31, h);
    g.clip();
    for (let i = 0; i < show.bars.length; i++) {
      const x = xAt(beatAt(show, show.bars[i]));
      if (x < 31 || x > w) continue;
      g.fillStyle = palette.bar;
      g.fillRect(x, 18, 1, h - 37);
      g.fillStyle = palette.measure;
      g.fillText('' + (i + 1), x, 10);
    }
    g.fillStyle = palette.cursor;
    g.fillRect(play - 1, 17, 1.5, h - 36);
    const current = before(p.frames, t, at);
    keys = [];
    for (let i = Math.max(0, current - 24); i < p.frames.length; i++) {
      const f = p.frames[i],
        x = xAt(f.beat);
      if (x > w + 12) break;
      if (x < 18) continue;
      keys.push({ x, time: f.time });
      const on = i === current && t < f.end;
      const distance = ((p.frames[i + 1]?.beat ?? Infinity) - f.beat) * px;
      strokeMark(
        g,
        x,
        h - 9,
        f.pick,
        f.notes.some(n => n.palm && !n.tie && !n.legato),
        on,
        x < play,
        distance,
        palette,
      );
      for (const n of f.notes) {
        const y = yAt(n.string);
        const shade = palette.ink[n.finger] ?? palette.ink[0];
        g.fillStyle = on ? shade : palette.paper;
        g.beginPath();
        g.roundRect(x - 10, y - box / 2, 20, box, 4);
        g.fill();
        g.fillStyle = on ? palette.selected : x < play ? palette.past : shade;
        g.font = digitFont;
        g.fillText(n.tie ? '⌒' : n.dead ? '×' : String(n.fret), x, y + 0.5);
        const mark = n.bend.length
          ? '↗'
          : n.slide === 1 || n.slide === 2
            ? '/'
            : n.hammer
              ? 'H'
              : n.vibrato
                ? '~'
                : '';
        if (mark) g.fillText(mark, x + 12, y - 4);
      }
    }
    g.restore();
    const frame = p.frames[current];
    const sounding = frame && t < frame.end;
    const summary = sounding
      ? frame.notes
          .map(
            n =>
              p.strings -
              n.string +
              1 +
              '·' +
              (n.dead ? '×' : n.fret) +
              (n.finger > 0 ? '(' + fingers[n.finger] + ')' : ''),
          )
          .join('  ')
      : '—';

    const technique = !sounding
      ? ''
      : [
          frame.pick > 0 ? '↓' : frame.pick < 0 ? '↑' : '⌒',
          frame.notes.some(n => n.palm) ? 'P.M.' : '',
          frame.notes.some(n => n.bend.length) ? 'Bend' : '',
          frame.notes.some(n => n.slide || n.into) ? 'Slide' : '',
          frame.notes.some(n => n.hammer) ? 'H' : '',
          frame.notes.some(n => n.vibrato) ? 'Vib.' : '',
        ]
          .filter(Boolean)
          .join(' ');
    if (!target) {
      const direction =
        !sounding || !frame.pick
          ? ''
          : frame.pick > 0
            ? translate(msg('Downstroke', '다운스트로크'))
            : translate(msg('Upstroke', '업스트로크'));
      const mute = sounding && frame.notes.some(n => n.palm) ? translate(msg('Palm mute', '팜 뮤트')) : '';
      canvas.setAttribute('aria-label', [summary, direction, mute].filter(Boolean).join(', '));
    }
    return { summary, technique };
  };
  return {
    draw,
    closest(x: number) {
      const near = keys.reduce<(typeof keys)[number] | undefined>(
        (a, k) => (!a || Math.abs(k.x - x) < Math.abs(a.x - x) ? k : a),
        undefined,
      );
      return near?.time;
    },
  };
}
