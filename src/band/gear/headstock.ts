import * as T from 'three';
import { Hardware, silver, V } from './hardware';
import { decal, machine, mesh, outline, plate, type Point } from './craft';
import { gaugeRadius, stringY } from './neck';
import type { ModelId } from './catalog';
import { machineHead, pegStep } from './tuning-machines';
import { grainUV } from './timber';

function template(model: ModelId, w: number) {
  if (model === '4001')
    return outline(-1, w, [
      [34, w, 49, 29, 65, 46.8],
      [94, 36.7, 142, 41.5, 167, 41.5],
      [190, 41.5, 196, 21.2, 186, 7.1],
      [185, 5.8, 184, 5.8, 182, 7],
      [166, 17.4, 153.6, 9.6, 155.8, -6.8],
      [156.5, -13.7, 161.2, -34.3, 164.3, -45.3],
      [125, -36, 82, -38.6, 45.2, -47.7],
      [40, -31, 26, -w, -1, -w],
    ]);
  const top = [
    [16, w, 19, 36.2, 32.8, 33.5],
    [153, -3.65],
  ];
  if (model === 'tl62b')
    return outline(-1, w, [
      ...top,
      [163, -6.6, 169.4, -12.2, 169.4, -22.2],
      [169.4, -32.9, 161, -39.9, 150.3, -39.5],
      [134, -39.2, 136.1, -30.8, 124, -30.8],
      [116.2, -30.8, 107.7, -38.1, 92.8, -38.1],
      [65.9, -38.1, 42.5, -w, -1, -w],
    ]);
  // A distinct lower shoulder, reverse curve, short fillet then round tip.
  return outline(-1, w, [
    ...top,
    [174.4, -9.7, 192.9, -12.3, 192.9, -36.5],
    [192.9, -52, 181, -63.8, 165.4, -63.8],
    [152.5, -63.8, 141.2, -56.4, 136.8, -44],
    [135.1, -39.6, 132.9, -38.6, 129, -38.6],
    [101.4, -38.6, 76.5, -54.3, 46.6, -51.8],
    [44.6, -51.6, 45, -51, 44.7, -49.2],
    [43.1, -30.9, 30, -w, 10.2, -w],
    [-1, -w],
  ]);
}

function transfers(root: T.Group, h: Hardware, model: ModelId) {
  if (model === '4001') {
    const lid = outline(4, 18.3, [
      [48, 17.5, 121, 17.2, 142, -6],
      [143, -9, 142, -11],
      [103, -11, 50, -10.2, 4, -18.5],
    ]);
    h.add(plate(lid, -8.38, 1.9, 0.33), 0xf7f4ed, 'trim');
    const { screw } = machine(h);
    for (const [x, y] of [
      [8, 13.7],
      [8, -13.7],
      [126, -6.5],
    ])
      screw(x, y, -8.29, 1.47);
    decal(root, '4001 nameplate', 64, 1, -8.22, 113, 19, -0.019, c => {
      c.fillStyle = '#141416';
      c.save();
      c.transform(0.97, 0, -0.185, 1, 45, 0);
      c.strokeStyle = '#141416';
      c.lineJoin = 'round';
      c.lineWidth = 14;
      const letters = new Path2D(
        'M99 172 L99 57 H185 V100 H101 L180 172 M225 98 V172 M225 72 V55 M311 99 H256 V172 M339 172 V42 M339 148 L399 94 M351 137 L397 172 M430 172 V100 H485 V136 H430 M515 172 V100 L571 108 V172 M600 172 V43 M600 100 H654 V152 L641 172 M684 172 V100 H734 V172 L753 172 M734 157 L698 168 M820 100 H765 V172 M847 172 V44 M847 149 L901 96 M861 135 L909 172 M933 172 V100 H979 V134 H933 M1009 172 V98 H1031',
      );
      c.scale(0.94, 1);
      c.stroke(letters);
      c.fillRect(84, 165, 948, 14);
      c.restore();
      c.rotate(-Math.PI / 2);
      c.font = 'bold 25px sans-serif';
      c.fillText('MODEL 4001', -212, 41, 171);
      c.fillText('MADE IN U.S.A.', -212, 74, 171);
    });
    return;
  }
  const tele = model === 'tl62b';
  decal(
    root,
    'Transfer · ' + model,
    tele ? 101 : 109,
    tele ? -17.1 : -31.3,
    -10.06,
    tele ? 75 : 132,
    tele ? 18 : 24,
    tele ? -0.153 : 0.046,
    c => {
      const ink = '#281e16';
      c.fillStyle = c.strokeStyle = ink;
      c.save();
      c.translate(tele ? 32 : 113, tele ? 4 : 13);
      c.scale(tele ? 1.21 : 0.733, tele ? 0.92 : 0.88);
      // Hand-lettered period script and two-line keyline, independent of
      // operating system fonts. Keep identification clear under the strings.
      const script = new Path2D(
        'M17 112 C -7 12 130 14 191 50 M155 25 L53 205 M65 133 Q112 91 160 93 M153 160 C201 133 206 95 171 119 C132 151 131 190 206 144 L243 109 L218 158 Q293 74 269 130 Q236 187 303 144 M344 115 C323 93 275 156 308 156 Q334 150 399 21 L343 142 Q328 176 398 126 C445 79 428 132 383 145 Q374 180 453 116 Q465 104 461 124 L444 154 Q475 96 509 113',
      );
      c.lineCap = 'round';
      c.lineJoin = 'round';
      c.lineWidth = 22;
      c.stroke(script);
      c.strokeStyle = tele ? '#d5b878' : '#dbc287';
      c.lineWidth = 9;
      c.stroke(script);
      c.restore();
      c.strokeStyle = ink;
      c.font = tele ? 'bold 54px Georgia,serif' : 'bold 57px Georgia,serif';
      if (tele) c.fillText('“TELECASTER”', 581, 225, 428);
      else {
        c.fillText('J A Z Z M A S T E R', 519, 136, 270);
        c.font = '21px sans-serif';
        c.fillText('OFFSET CONTOUR BODY', 378, 208, 279);
        c.font = 'italic bold 28px Georgia,serif';
        c.fillText('Original', 906, 102, 103);
        c.fillText('Contour', 913, 132, 97);
        c.fillText('Body', 935, 160, 68);
        c.lineWidth = 3;
        for (let j = 0; j < 3; j++) {
          c.save();
          c.translate(0, 10 * j);
          c.stroke(new Path2D('M25 81 C3 194 101 138 117 115 M808 103 C899 56 911 152 843 148'));
          c.restore();
        }
      }
    },
  );
}

// The neck flares into the peghead behind the nut. Sample a scoop across
// the grain as well as down it to avoid a flat step or a square heel.
function transition(root: T.Group, model: ModelId, width: number, material: T.Material, maple: boolean) {
  const bass = model === '4001',
    len = bass ? 11 : 31,
    offset = bass ? 2.7 : 9.7;
  const end = (x: number) => -3.6 - 6.61 * Math.sqrt(Math.max(0, 1 - ((len - x) / (len - offset)) ** 2));
  const shape = outline(-1, -4.53, [
    [offset, -4.53],
    [offset, -3.6],
    ...Array.from({ length: 23 }, (_, k) => {
      const x = offset + ((k + 1) * (len - offset)) / 23;
      return [x, end(x)];
    }),
    [len, -10.45],
    [-1, -10.45],
  ]);
  const g = plate(shape, width, 2 * width, 0.25).rotateX(Math.PI / 2);
  // X stays along the grain. This cross section now spans the neck in Y.
  mesh(root, 'Peghead scoop', grainUV(g), material);
  if (!bass && !maple) {
    const lip = plate(
      outline(0, -width, [
        [offset, -width],
        [offset, width],
        [0, width],
      ]),
      -3.58,
      5.5,
      0.22,
    );
    mesh(root, 'Rosewood behind nut', lip, new T.MeshStandardMaterial({ color: 0x35201c, roughness: 0.7 }));
  }
}

export function headstock(
  root: T.Group,
  model: ModelId,
  scale: number,
  half: number,
  wood: T.Material,
  maple: boolean,
) {
  const assembly = new T.Group();
  assembly.position.x = scale;
  assembly.name = 'Headstock';
  const h = new Hardware();
  const bass = model === '4001',
    count = bass ? 4 : 6;
  if (bass) assembly.rotation.y = (6 * Math.PI) / 180;
  const { block, rod, disc, screw } = machine(h);
  const w = half * 1000 - 1.05;
  mesh(assembly, 'Peghead', grainUV(plate(template(model, w), -10.16, 15, 1.06, 24)), wood);
  transition(assembly, model, half * 1000 - 0.41, wood, maple);
  block(0, 0, -4.4, bass ? 5.2 : 3.8, half * 2000, 8.16, bass ? 0x232022 : 0xffefd2, 0.6, 'trim');
  transfers(assembly, h, model);
  const retainer = model === 'tl62b' ? 61 : 56.5;
  for (let i = 1; i <= count; i++) {
    const side = !bass || i <= 2 ? 1 : -1;
    const y0 = 1000 * stringY(count, i, scale, scale);
    const r = gaugeRadius(count, i, bass) * 1000;
    const x = bass ? [0, 91, 139, 136, 73.7][i] : 39 + pegStep * (i - 1);
    const y = bass ? side * 22.18 : 21.03 - 7 * (i - 1);
    machineHead(h, x, y, side, bass, i);
    const radius = (bass ? 5.49 : 3.01) + r;
    const post: Point = [x, y - side * radius, -6.05];
    const tree: Point = [retainer, y0, -5.12];
    if (!bass && i >= 5) {
      rod([0, y0, 0], tree, r, silver, 10);
      rod(tree, post, r, silver, 10);
    } else rod([0, y0, 0], post, r, silver, 10);
    const coil: T.Vector3[] = [];
    const turns = Math.max(1.15, Math.min(3.25, 4.53 / (2.02 * r)));
    const segments = Math.ceil(turns * 28);
    for (let j = 0; j <= segments; j++) {
      const t = j / segments;
      const angle = t * turns * 2 * Math.PI;
      coil.push(
        V(
          x + radius * Math.sin(angle),
          y - side * radius * Math.cos(angle),
          post[2] + 2.02 * r * t * turns,
        ).multiplyScalar(0.001),
      );
    }
    const path = new T.CatmullRomCurve3(coil);
    h.add(new T.TubeGeometry(path, segments, r * 0.001, 7), silver, 'nickel');
    const [a, b, c] = coil.at(-1)!.multiplyScalar(1000).toArray();
    rod([a, b, c], [x, y, -1.7], r, silver, 9);
  }
  if (!bass) {
    disc(retainer, -14, -7.04, 1.86, 6.04, 0x989596);
    block(retainer, -14, -3.85, 5.41, 4.41, 0.83, silver, 0.29);
    for (const sign of [-1, 1]) {
      const arc = new T.CylinderGeometry(0.00208, 0.00208, 0.00548, 13, 1, true, -1.78, 3.56);
      arc.rotateZ(Math.PI / 2).translate(0.001 * retainer, (-14 + sign * 3.5) * 0.001, -0.00617);
      h.add(arc, silver, 'nickel');
      block(retainer, -14 + sign * 3.6, -4.18, 5.44, 3.07, 0.55, silver, 0.2);
    }
    screw(retainer, -14, -3.42, 1.83);
  }
  h.attach(assembly);
  root.add(assembly);
}
