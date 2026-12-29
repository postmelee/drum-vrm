import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as T from 'three';
import { Hardware, silver, surface } from './hardware';
import { m, mesh, outline, plate } from './craft';
import { neckBounds } from './neck';
import { headstock } from './headstock';
import type { ModelId } from './catalog';
import { boardFinish, grainUV, neckFinish } from './timber';
import { teleHeel } from './telecaster';

// Carry the C-section up to the nut, easing into a radiused rectangle
// under the machines. Match the rear face at the bass head's back angle.
function carvedNeck(start: number, scale: number, width: (x: number) => number, bass: boolean) {
  const sides = 52,
    steps = 19;
  const g = new T.PlaneGeometry(1, 1, steps, sides),
    p = g.getAttribute('position');
  for (let j = 0; j <= sides; j++) {
    const t = j / sides,
      s = 2 * t - 1;
    const y = 6 * t * t - 4 * t * t * t - 1;
    const z = -0.009 - 0.0648 * t * (1 - t);
    const across = Math.abs(s);
    const fullY = Math.sign(s) * Math.min(1, across / 0.53);
    const fullZ = -0.009 - 0.01616 * Math.min(1, (1 - across) / 0.53);
    for (let i = 0; i <= steps; i++) {
      const x = i === 0 ? start : scale - (0.034 * (steps - i)) / (steps - 1);
      const f = T.MathUtils.smoothstep(x, scale - 0.034, scale - 0.002);
      const unit = T.MathUtils.lerp(y, fullY, f);
      const back = T.MathUtils.lerp(z, fullZ, f);
      p.setXYZ(j * (steps + 1) + i, x + (bass ? back * 0.105 * f : 0), width(x) * unit, back);
    }
  }
  g.computeVertexNormals();
  // Close the heel cross section, visible between board end and pickguard.
  const pos: number[] = [];
  for (let j = 0; j < sides; j++) {
    pos.push(start, 0, -0.009);
    for (const n of [j + 1, j]) {
      const k = n * (steps + 1);
      pos.push(p.getX(k), p.getY(k), p.getZ(k));
    }
  }
  const cap = new T.BufferGeometry();
  cap.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  cap.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  cap.computeVertexNormals();
  const result = mergeGeometries([g.toNonIndexed(), cap]);
  g.dispose();
  cap.dispose();
  return result;
}

// Use the same C-section and fret positions as the palm solver. The
// nickel crown and the animated wire share a -2 mm bearing plane.
export function vintageNeck(
  root: T.Group,
  h: Hardware,
  model: ModelId,
  scale: number,
  count: number,
  frets: number,
  maple = false,
) {
  const bass = model === '4001';
  const bounds = neckBounds(scale, count, frets, bass);
  const width = bounds.width,
    start = model === 'tl62b' ? teleHeel : bounds.start;
  const wood = neckFinish(bass);
  const g = carvedNeck(start, scale, width, bass);
  mesh(root, 'Neck', grainUV(g, -scale), wood);
  const slab = outline(start * 1000, -width(start) * 1000, [
    [scale * 1000, -width(scale) * 1000],
    [scale * 1000, width(scale) * 1000],
    [start * 1000, width(start) * 1000],
  ]);
  const body = plate(slab, -3.6, 5.44, 0.16);
  const pos = body.getAttribute('position'),
    uv = body.getAttribute('uv');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    // Use the transverse optical radius for specular highlights. Keep
    // the same action and fret bearing surface as the collision solver.
    const normal = body.getAttribute('normal');
    if (normal.getZ(i) > 0.9999) {
      const y = pos.getY(i) / (bass ? 0.254 : 0.18415);
      normal.setXYZ(i, 0, y, Math.sqrt(1 - y * y));
    }
    uv.setXY(i, (x - start) / (scale - start), pos.getY(i) / (2 * width(x)) + 0.5);
  }
  const finish = bass ? 'rosewood-gloss' : maple ? 'maple-gloss' : 'rosewood';
  mesh(root, (maple ? 'Maple' : 'Rosewood') + ' · ' + frets, body, boardFinish(finish));
  if (bass)
    for (const s of [-1, 1]) {
      const edge = outline(start * 1000, s * (width(start) * 1000 + 0.13), [
        [scale * 1000, s * (width(scale) * 1000 + 0.13)],
        [scale * 1000, s * (width(scale) * 1000 - 1.3)],
        [start * 1000, s * (width(start) * 1000 - 1.3)],
      ]);
      h.add(plate(edge, -3.54, 5.58, 0.12), 0xf4e6cb, 'trim');
    }
  const pearl = () =>
    new T.MeshPhysicalMaterial({
      map: surface(144, 192, (u, v, c) => {
        const flake = Math.cos(48 * u + 32 * v + 2 * Math.sin(19 * v)) * Math.sin(31 * u - 51 * v);
        c.setHex(0xe5d7b5).multiplyScalar(0.93 + 0.13 * flake + 0.11 * Math.sin(u * 11) * Math.sin(v * 18));
      }),
      roughness: 0.31,
      iridescence: 0.23,
      iridescenceIOR: 1.35,
    });
  const fretsX = (n: number) => scale * 2 ** (-n / 12);
  const chips: T.BufferGeometry[] = [];
  for (let i = 1; i <= frets; i++) {
    const x = fretsX(i),
      w = width(x),
      mid = (x + fretsX(i - 1)) / 2;
    h.rod([x, -w + 0.00075, -0.0029], [x, w - 0.00075, -0.0029], 0.0009, silver, 'nickel', 14);
    for (const side of [-1, 1])
      h.rod(
        [x, side * (w - 0.00075), -0.0029],
        [x, side * (w - 0.00008), -0.00328],
        0.00088,
        silver,
        'nickel',
        10,
        0.00036,
      );
    if (![0, 3, 5, 7, 9].includes(i % 12)) continue;
    if (bass) {
      const dx = 1000 * (fretsX(i - 1) - x),
        left = x * 1000 + dx * 0.16,
        right = x * 1000 + dx * 0.84;
      const a = 1000 * width(m(left)) - 5.7,
        b = 1000 * width(m(right)) - 5.7;
      const inlay = plate(
        outline(left, a, [
          [right, b],
          [left + dx * 0.08, -a],
          [left, -a],
        ]),
        -3.515,
        0.25,
        0.05,
      );
      const uv = inlay.getAttribute('uv'),
        pos = inlay.getAttribute('position');
      for (let j = 0; j < pos.count; j++)
        uv.setXY(j, (pos.getX(j) * 1000 - left) / (right - left), pos.getY(j) / (2 * w) + 0.5);
      chips.push(inlay);
    }
    for (const shift of i % 12 ? [0] : [-1, 1]) {
      const markerX = mid + shift * 0.0044;
      if (!bass)
        h.disc(mid, shift * w * 0.44, -0.00362, 0.00315, 0.00023, maple ? 0x241e1d : 0xe6d6bf, 'trim', 26);
      h.rod(
        [markerX, width(markerX) - 0.00032, -0.006],
        [markerX, width(markerX) + 0.00034, -0.006],
        0.00096,
        bass || maple ? 0x211c18 : 0xffeace,
        'trim',
        12,
      );
    }
  }
  if (chips.length) {
    const merged = mergeGeometries(chips);
    mesh(root, 'Pearloid wedges', merged, pearl());
    chips.forEach(g => g.dispose());
  }
  headstock(root, model, scale, width(scale), wood, maple);
}
