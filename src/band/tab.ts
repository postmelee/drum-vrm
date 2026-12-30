import { msg, translate } from '../i18n';
import { at, beatAt, before, type Show, type TabPart } from './model';

const pitchNames = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const fingers = ['T', '1', '2', '3', '4'];
export const ink = ['#e5ebf3', '#ffa06a', '#82ded1', '#c4b1ff', '#ffcf78'];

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
) {
  if (!dir) return;
  const label = palm && room >= 24;
  const compact = room < 36;
  const shade = active ? '#171d24' : past ? '#808c9e' : '#ffc091';
  if (active) {
    g.fillStyle = '#ffac76';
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
  const draw = (p: TabPart, t: number) => {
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
    g.fillStyle = '#89939e';
    for (let j = 1; j <= p.strings; j++) {
      const y = yAt(j);
      g.fillText(pitchNames[(p.tuning[j - 1] + p.capo) % 12], 14, y);
      g.fillStyle = '#323942';
      g.fillRect(31, y, w - 30, 1);
      g.fillStyle = '#89939e';
    }
    g.save();
    g.beginPath();
    g.rect(31, 0, w - 31, h);
    g.clip();
    for (let i = 0; i < show.bars.length; i++) {
      const x = xAt(beatAt(show, show.bars[i]));
      if (x < 31 || x > w) continue;
      g.fillStyle = '#414958';
      g.fillRect(x, 18, 1, h - 37);
      g.fillStyle = '#9da4ae';
      g.fillText('' + (i + 1), x, 10);
    }
    g.fillStyle = '#f7854f';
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
      );
      for (const n of f.notes) {
        const y = yAt(n.string);
        const shade = ink[n.finger] ?? ink[0];
        g.fillStyle = on ? shade : '#14191f';
        g.beginPath();
        g.roundRect(x - 10, y - box / 2, 20, box, 4);
        g.fill();
        g.fillStyle = on ? '#16191d' : x < play ? '#767e8b' : shade;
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
