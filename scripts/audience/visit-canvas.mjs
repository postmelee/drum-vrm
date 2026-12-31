import { visitView } from './visit-camera.mjs';
import { reviewCanvas } from './review-canvas.mjs';
import { visitTime } from '../../src/band/crowd/replay-plan.ts';

// The club and the rig draw the same uncut visit, from the original
// stored paths. Only the camera and the display clock change.
export function install({ enc, metadata, lang, fps, height }) {
  const {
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
  } = reviewCanvas({ enc, lang, height });
  s.setView({ lens: 'pit', player: 0 });
  s.resize(960, 776);
  const options = { neighbours: true, bones: true, guides: true };
  const camera = s.camera,
    point = camera.position.clone();
  const bounds = [1e3, 1e3, 0, 0];
  let index = -1,
    checked = 0,
    marks = 0,
    gap = Infinity;
  function marker(pos, color, opacity = 1, radius = 15) {
    point.fromArray(pos).project(camera);
    const x = 479 * (1 + point.x),
      y = 490 - 388 * point.y;
    if (!(x > 21 && x < 937 && y > 123 && y < 857 && Math.abs(point.z) < 1))
      throw Error('Visit marker outside the shot.');
    bounds[0] = Math.min(bounds[0], x);
    bounds[1] = Math.min(bounds[1], y);
    bounds[2] = Math.max(bounds[2], x);
    bounds[3] = Math.max(bounds[3], y);
    marks++;
    paint.save();
    paint.globalAlpha = opacity;
    paint.shadowColor = '#010405';
    paint.shadowBlur = 10;
    dot(x, y, radius, background);
    paint.shadowBlur = 0;
    dot(x, y, 0.732 * radius, color);
    paint.restore();
  }
  function frame(k) {
    const i = metadata.findIndex(p => k >= p.offset && k < p.offset + p.frames);
    const p = metadata[i],
      f = k - p.offset;
    const t = visitTime(p.time, f, p.lead, fps);
    const { events, spans } = p.trip;
    if (i !== index) {
      index = i;
      rig.select(p, p.from, p.to);
    }
    s.render(t, false);
    visitView(camera, p.track[f], p.arc.turn[f], p.arc.zoom);
    s.draw();
    line(0, 0, 1920, 1080, background);
    paint.drawImage(s.canvas, 0, 102, 958, 776);
    const dt = t - p.time;
    const active = e((0.6 - Math.abs(dt)) * 6);
    let radius = 15;
    if (active > 0) {
      const a = point.fromArray(p.heads[f]).project(camera).clone();
      const b = point.fromArray(p.partner[f]).project(camera);
      const d = Math.hypot(479 * (a.x - b.x), 388 * (a.y - b.y));
      radius = Math.min(radius, d * 0.44);
      gap = Math.min(gap, d);
      marker(p.partner[f], coral, active, radius);
    }
    marker(p.heads[f], aqua, 1, radius);
    const [mask] = rig.draw(t, options);
    if (side.getContext('webgl2').isContextLost()) throw Error('Lost the visit WebGL context.');
    if (mask !== p.masks[f]) throw Error('Visitor support differs at frame ' + k);
    checked++;
    paint.drawImage(side, 962, 102, 958, 776);
    label('PIT VISITS', 42, 51, 30, aqua, 700, 'left', mono);
    label(pad(i + 1) + ' / ' + pad(metadata.length), 278, 51, 27, muted, 500, 'left', mono);
    label(tr('공연 시각', 'Show time'), 551, 52, 24, muted);
    label(clock(t), 916, 52, 33, light, 600, 'right', mono);
    dot(1013, 51, 10, aqua);
    label(tr('관객', 'Visitor'), 1040, 52, 25, muted);
    label('#' + pad(p.a + 1, 3), 1170, 52, 32, aqua, 700, 'left', mono);
    dot(1350, 51, 10, coral);
    label(tr('주요 충돌 상대', 'Main contact'), 1379, 52, 25, muted);
    label('#' + pad(p.b + 1, 3), 1591, 52, 32, coral, 700, 'left', mono);
    line(1765, 31, 1, 40, bar);
    label('½×', 1868, 52, 36, light, 700, 'right');
    const hits = events.filter(event => event.time <= t);
    const latest = hits.at(-1);
    const since = latest ? t - latest.time : Infinity;
    const phase =
      since < 0.22
        ? tr('충돌', 'Impact')
        : p.phrase && t >= p.phrase[0] && t < p.phrase[1]
          ? tr('모싱', 'Moshing')
          : since < 0.48
            ? tr('버티기', 'Catch')
            : t < spans[0][0]
              ? tr('진입', 'Entering')
              : t >= spans.at(-1)[1]
                ? tr('복귀', 'Leaving')
                : !spans.some(([a, b]) => t >= a && t < b)
                  ? tr('가장자리', 'Edge')
                  : spans.length > 1 && t >= spans[1][0]
                    ? tr('재진입', 'Re-entry')
                    : tr('핏 안', 'Inside');
    label(phase, 42, 949, 35, since < 0.22 ? yellow : white, 750);
    label(tr('충돌', 'Hits') + '   ' + hits.length + ' / ' + events.length, 42, 1014, 26, muted, 600);
    const left = 404,
      width = 1453,
      at = sec => left + (width * (sec - p.time - p.from)) / (p.to - p.from);
    const tick = at(t);
    for (const [j, str] of [
      tr('핏 안', 'Inside'),
      tr('왼발', 'Left foot'),
      tr('오른발', 'Right foot'),
    ].entries()) {
      const row = 939 + j * 41;
      label(str, 378, row, 22, muted, 600, 'right');
      line(left, row - 7, width, 14, bar);
      function interval(a, b, col) {
        paint.globalAlpha = 0.42;
        line(a, row - 7, b - a, 14, col);
        paint.globalAlpha = 1;
        line(a, row - 7, e((tick - a) / (b - a)) * (b - a), 14, col);
      }
      if (!j) {
        for (const [a, b] of spans) interval(at(a), at(b), aqua);
      } else {
        for (const [a, b] of p.steps[j - 1]) interval(left + width * a, left + width * b, light);
      }
    }
    for (const event of events) {
      const x = at(event.time);
      const main = event.time === p.time && event.other === p.b;
      const color = main ? coral : yellow;
      line(x - 1, 915, 2, 132, color);
      dot(x, 913, main ? 6 : 4, color);
    }
    line(tick - 1.7, 901, 3.4, 151, white);
    dot(tick, 901, 5, white);
    if (since < 0.22) {
      paint.globalAlpha = e(1 - since / 0.22);
      line(0, 875, 1920, 3, yellow);
      paint.globalAlpha = 1;
    }
    return canvas;
  }
  window.band.expose = seconds => frame(Math.round(seconds * fps));
  window.band.replayChecks = () => ({ headMarkerBounds: bounds, marks, checked, closestMarkers: gap });
}
