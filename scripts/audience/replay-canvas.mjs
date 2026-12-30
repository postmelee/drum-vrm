import { reviewCanvas } from './review-canvas.mjs';
import { replaySeconds, replayOffset } from '../../src/band/crowd/replay-plan.ts';

// Composited directly from two fresh WebGL renders at the same timestamp.
// The pair has the same impulses, foot placement and surrounding forces
// even though the isolated camera hides the rest of the room.
export function install({ enc, metadata, lang, fps, height }) {
  const frames = replaySeconds * fps;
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
  } = reviewCanvas({ enc, lang, height });
  const data = metadata;
  s.setView({ lens: 'contact', player: 0 });
  s.resize(1376, 774);
  const options = { neighbours: false, bones: false, guides: true };
  let index = -1;
  let range = [1e3, 1e3, 0, 0],
    offscreen = 0;
  function frame(k) {
    const cut = Math.floor(k / frames),
      f = k % frames,
      p = data[cut],
      dt = replayOffset(f, fps),
      t = p.time + dt;
    if (index !== cut) {
      index = cut;
      rig.select(p, -0.8, 1.2);
    }
    s.camera.zoom = p.zoom[f];
    const shot = s.render(t);
    if (shot.lens !== 'contact') throw Error(shot.lens);
    line(0, 0, 1920, 1080, background);
    const src = s.canvas;
    const w = (src.height * 958) / 776;
    paint.drawImage(src, (src.width - w) * 0.5, 0, w, src.height, 0, 102, 958, 776);
    const showMarkers = p.heads.map(row => {
      const pos = s.camera.position.clone().fromArray(row[f]).project(s.camera);
      return [479 + ((pos.x * src.width) / w) * 479, 490 - pos.y * 388];
    });
    paint.save();
    paint.beginPath();
    paint.rect(0, 102, 958, 776);
    paint.clip();
    for (let j = 0; j < 2; j++) {
      const [x, y] = showMarkers[j];
      range = [Math.min(range[0], x), Math.min(range[1], y), Math.max(range[2], x), Math.max(range[3], y)];
      if (x < 12 || x > 946 || y < 114 || y > 866) offscreen++;
      if (!Number.isFinite(x) || !Number.isFinite(y)) throw Error('Not projected');
      paint.shadowColor = 'rgba(0,0,0,.8)';
      paint.shadowBlur = 8;
      dot(x, y, 13.2, 'rgba(15,18,19,.91)');
      paint.shadowBlur = 0;
      dot(x, y, 9.8, colors[j]);
    }
    paint.restore();
    const ctrl = rig.controls;
    const front = s.camera.position.clone();
    s.camera.getWorldDirection(front);
    const azimuth = Math.atan2(-front.x, -front.z);
    const dist = ctrl.object.position.distanceTo(ctrl.target);
    const pitch = 0.288 + 0.08 * e(Math.abs(dt) * 2);
    ctrl.object.position
      .set(Math.cos(pitch) * Math.sin(azimuth), Math.sin(pitch), Math.cos(pitch) * Math.cos(azimuth))
      .multiplyScalar(dist)
      .add(ctrl.target);
    ctrl.update();
    const contact = rig.draw(t, options);
    if (side.getContext('webgl2').isContextLost()) throw Error('Lost the replay WebGL context.');
    if (contact[0] !== p.masks[0][f] || contact[1] !== p.masks[1][f]) throw Error('Mismatched feet at ' + k);
    paint.drawImage(side, 962, 102, 958, 776);
    label('IMPACT STUDY', 42, 51, 29, aqua, 700, 'left', mono);
    label(pad(cut + 1) + ' / ' + pad(data.length), 298, 51, 27, muted, 500, 'left', mono);
    label(tr('공연 시각', 'Show time'), 605, 52, 24, muted);
    label(clock(t), 912, 52, 33, light, 600, 'right', mono);
    for (let j = 0; j < 2; j++) {
      let x = 1014 + j * 211;
      dot(x, 51, 10, colors[j]);
      label('#' + pad((j ? p.b : p.a) + 1, 3), x + 28, 52, 32, colors[j], 700, 'left', mono);
    }
    label(tr('접근 속도', 'Closing speed'), 1409, 51, 24, muted);
    label(p.speed.toFixed(2) + ' m/s', 1725, 52, 31, white, 600, 'right', mono);
    line(1765, 31, 1, 40, bar);
    label('⅓×', 1868, 51, 36, light, 700, 'right');
    const second = p.other.flat().some(a => dt >= a && dt < a + 0.225);
    const marker =
      dt < 0
        ? tr('접근', 'Approach')
        : dt < 0.14
          ? tr('충돌', 'Impact')
          : second
            ? tr('추가 충돌', 'Next hit')
            : dt < 0.46
              ? tr('밀림', 'Recoil')
              : tr('균형 회복', 'Recovery');
    const pen = Math.exp(-Math.pow(dt / 0.135, 2));
    label(marker, 42, 949, 36, pen > 0.28 || second ? yellow : white, 750);
    label(
      (dt < 0 ? '−' : dt > 0 ? '+' : ' ') + Math.abs(dt).toFixed(2) + ' s',
      42,
      1013,
      29,
      muted,
      500,
      'left',
      mono,
    );
    const x = 456,
      width = 1406;
    const edge = x + width * 0.4;
    const tick = x + (width * f) / frames;
    for (let j = 0; j < 2; j++) {
      const y = 945 + j * 68;
      label('#' + pad((j ? p.b : p.a) + 1, 3), 252, y, 29, colors[j], 700, 'left', mono);
      for (let h = 0; h < 2; h++) {
        label(h ? tr('오른발', 'Right') : tr('왼발', 'Left'), 438, y + h * 23 - 11, 19, muted, 650, 'right');
        const top = y + h * 23 - 18;
        line(x, top, width, 14, bar);
        let start = -1;
        for (let a = 0; a <= frames; a++) {
          if (a < frames && p.masks[j][a] & (1 << h)) {
            if (start < 0) start = a;
          } else if (start >= 0) {
            const left = x + (width * start) / frames,
              right = x + (width * a) / frames;
            paint.globalAlpha = 0.51;
            line(left, top, right - left, 14, colors[j]);
            paint.globalAlpha = 1;
            line(left, top, Math.max(0, Math.min(tick, right) - left), 14, colors[j]);
            start = -1;
          }
        }
      }
      for (const at of p.other[j]) {
        const tx = x + ((at + 0.8) * width) / 2;
        paint.fillStyle = yellow;
        paint.beginPath();
        paint.moveTo(tx, y - 17);
        paint.lineTo(tx + 6, y - 25);
        paint.lineTo(tx - 6, y - 25);
        paint.fill();
      }
    }
    line(edge - 1, 910, 2, 137, yellow);
    line(tick - 1.75, 908, 3.5, 141, white);
    dot(tick, 908, 5, white);
    if (pen > 0.03) {
      paint.globalAlpha = pen;
      line(0, 875, 1920, 3, yellow);
      paint.globalAlpha = 1;
    }
    return canvas;
  }
  window.band.expose = seconds => frame(Math.round(seconds * fps));
  window.band.replayChecks = () => ({ headMarkerBounds: range, clippedMarkers: offscreen });
}
