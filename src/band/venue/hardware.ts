import * as THREE from 'three';
import { Batch, type Point, rgbMap, stageY, v } from './shapes';

export interface Lens {
  center: Point;
  axis: THREE.Vector3;
  radius: number;
  bank: 'amber' | 'ice' | 'tungsten';
  target?: Point;
}

const gunmetal = 0x454955,
  black = 0x191a20,
  silver = 0x8a8886;

function room(dark: Batch, steel: Batch, grilles: Batch) {
  dark.box([0, 1.9, -2.48], [11.7, 4.9, 0.2], 0x070a11);
  dark.box([0, 4, 1.15], [11.7, 0.2, 7.25], 0x0b0d13);
  // Leave a physical lip under the deck. Its visible surface sits at
  // stageY exactly and must never share a coplanar depth with the fascia.
  dark.box([0, stageY - 0.368, 0.55], [11.6, 0.72, 7.3], black);
  steel.box([0, stageY - 0.026, 4.197], [11.58, 0.035, 0.017], gunmetal);
  // Short strips of worn cloth tape marking the four monitor positions.
  for (const x of [-3.88, -1.82, 1.82, 3.88]) {
    const sign = Math.sign(x);
    dark.box([x + 0.365 * sign, stageY + 0.001, 3.535], [0.042, 0.001, 0.19], 0x908677, [0, 0.02, 0]);
    dark.box([x + 0.294 * sign, stageY + 0.001, 3.46], [0.1, 0.001, 0.042], 0x9f9381);
  }
  // Shallow aluminium-edged drum raft with a joint down its centre.
  dark.box([0, -0.124, 0.3], [2.82, 0.24, 2.32], 0x161720);
  for (const y of [-0.026, -0.216]) {
    steel.box([0, y, 1.463], [2.84, 0.024, 0.008], gunmetal);
    for (const side of [-1, 1]) steel.box([1.41 * side, y, 0.3], [0.012, 0.024, 2.32], gunmetal);
  }
  steel.box([0, -0.125, 1.465], [0.014, 0.18, 0.015], gunmetal);
  for (const side of [-1, 1]) {
    const x = side * 5.74;
    dark.box([x, 1.8, 1.06], [0.12, 4.2, 7], 0x100f12);
    for (let i = 0; i < 34; i++) {
      dark.box([x - side * 0.1, 1.8, -2.2 + i * 0.2], [0.11, 4.2, 0.15], i % 4 === 0 ? 0x24252a : 0x221e1d);
    }
    for (let i = 0; i < 5; i++) {
      const fx = side * (0.14 + i * 0.28);
      for (const y of [-0.026, -0.216]) steel.rod([fx, y, 1.469], [fx, y, 1.475], 0.008, silver);
    }
    // Recessed carry handles in the front faces of the two riser modules.
    const grip = side * 0.74;
    steel.box([grip, -0.12, 1.466], [0.233, 0.104, 0.008], 0x37393d);
    dark.box([grip, -0.12, 1.471], [0.205, 0.077, 0.008], 0x08090c);
    steel.rod([grip - 0.093, -0.118, 1.48], [grip + 0.093, -0.118, 1.48], 0.011, gunmetal);
    // Slim flown speaker arrays face into the room above the side wings.
    for (let i = 0; i < 4; i++) {
      const center = side * 4.82,
        y = 3.1 - i * 0.32,
        z = 2.32 - 0.022 * i * i;
      const tilt = i * 0.09;
      dark.box([center, y, z], [0.86, 0.305, 0.54], black, [tilt, 0, 0]);
      steel.box([center, y - 0.285 * Math.sin(tilt), z + 0.285 * Math.cos(tilt)], [0.81, 0.27, 0.02], 0x27292c, [
        tilt,
        0,
        0,
      ]);
      grilles.add(
        new THREE.PlaneGeometry(0.81, 0.27),
        [center, y - 0.296 * Math.sin(tilt), z + 0.296 * Math.cos(tilt)],
        gunmetal,
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), tilt),
      );
      steel.box([center - side * 0.445, y, z], [0.03, 0.36, 0.1], gunmetal, [tilt, 0, 0]);
    }
  }
}

// A triangular chord, with paired Warren webs running between the rails.
function truss(steel: Batch, start: Point, end: Point) {
  const a = v(start),
    b = v(end);
  const axis = b.clone().sub(a).normalize();
  const count = Math.ceil(a.distanceTo(b) / 0.34);
  const across = new THREE.Vector3(0, 0, 1);
  const up = across.clone().cross(axis).normalize();
  const offset = (j: number, i: number): Point => {
    const angle = (j * 2 * Math.PI) / 3;
    return a
      .clone()
      .lerp(b, i / count)
      .addScaledVector(up, 0.18 * Math.cos(angle))
      .addScaledVector(across, 0.18 * Math.sin(angle))
      .toArray();
  };
  for (let j = 0; j < 3; j++) {
    steel.rod(offset(j, 0), offset(j, count), 0.022, silver, 8);
    for (let i = 0; i < count; i++) {
      steel.rod(offset(j + (i % 2), i), offset(j + 1 - (i % 2), i + 1), 0.011, silver);
      if (i % 5 === 0) steel.rod(offset(j, i), offset(j + 1, i), 0.013, gunmetal);
    }
  }
}

function cases(dark: Batch, steel: Batch, side: number) {
  const stack = side > 0 ? [0.47, 0.4, 0.335] : [0.53, 0.45];
  let y = stageY;
  for (const [i, h] of stack.entries()) {
    const shell = new Batch(),
      trim = new Batch();
    const w = 0.418 - 0.012 * i,
      z = 0.29 - 0.009 * i;
    if (!i) {
      // Swivel casters, axles and folded brackets on the lowermost case.
      for (const s of [-1, 1])
        for (const k of [-1, 1]) {
          const a = (w - 0.07) * s,
            b = (z - 0.063) * k;
          shell.rod([a - 0.019, -0.042, b], [a + 0.019, -0.042, b], 0.033, 0x141518, 12);
          trim.rod([a - 0.027, -0.042, b], [a + 0.027, -0.042, b], 0.011, silver, 8);
          trim.box([a, -0.019, b], [0.058, 0.038, 0.043], gunmetal);
        }
      y += 0.075;
    }
    shell.box([0, h / 2, 0], [2 * w, h, 2 * z], side > 0 ? 0x1e1f24 : 0x242129);
    for (const k of [-1, 1]) {
      // Top and bottom extrusions and the double channel around the lid.
      for (const level of [0.014, h * 0.76 - 0.009, h * 0.76 + 0.009, h - 0.014]) {
        const width = level < 0.03 || level > h - 0.03 ? 0.026 : 0.014;
        trim.box([k * w, level, 0], [0.018, width, 2 * z], silver);
        trim.box([0, level, k * z], [2 * w, width, 0.018], silver);
      }
      // Recessed sprung side pull.
      trim.box([k * (w + 0.004), 0.43 * h, 0], [0.014, 0.133, 0.204], gunmetal);
      shell.box([k * (w + 0.012), 0.43 * h, 0], [0.009, 0.108, 0.176], 0x0c1017);
      trim.rod([k * (w + 0.027), 0.43 * h, -0.082], [k * (w + 0.027), 0.43 * h, 0.082], 0.013, 0x656975);
      for (const s of [-1, 1]) {
        trim.box([k * w, h / 2, s * z], [0.024, h, 0.024], silver);
        for (const level of [0.022, h - 0.022]) {
          trim.box([k * (w - 0.015), level, s * (z - 0.015)], [0.066, 0.046, 0.066], gunmetal);
        }
      }
      // Butterfly latch with a recessed well and keeper over the join.
      const x = k * w * 0.63,
        a = h * 0.76;
      trim.box([x, a, z + 0.011], [0.083, 0.119, 0.008], silver);
      shell.box([x, a, z + 0.016], [0.067, 0.104, 0.007], 0x151921);
      trim.box([x, a + 0.026, z + 0.024], [0.034, 0.04, 0.013], gunmetal);
      trim.box([x, a - 0.012, z + 0.029], [0.021, 0.049, 0.013], silver);
      trim.box([x, a - 0.016, z + 0.04], [0.052, 0.016, 0.011], 0xbcb7a8, [0, 0, k * 0.11]);
    }
    trim.box([0, 0.4 * h, z + 0.003], [0.226, 0.111, 0.016], gunmetal);
    shell.box([0, 0.4 * h, z + 0.014], [0.19, 0.08, 0.012], 0x090b0f);
    trim.rod([-0.09, 0.4 * h, z + 0.026], [0.09, 0.4 * h, z + 0.026], 0.012, 0x727475, 8);
    if (!i) shell.box([-0.26, 0.33 * h, z + 0.005], [0.133, 0.042, 0.004], 0xb5986b, [0, 0, 0.16]);
    const origin: Point = [side * (4.39 + 0.016 * i), y, 0.04 - 0.022 * i];
    const yaw = -side * (0.22 + 0.038 * Math.sin(4 * i));
    dark.place(shell, origin, yaw);
    steel.place(trim, origin, yaw);
    y += h + 0.006;
  }
}

function wedge(dark: Batch, steel: Batch, grilles: Batch, x: number, z: number) {
  // Trapezoidal shell with the sloped grille facing the musicians.
  const panel = new THREE.Shape();
  panel.moveTo(-0.025, 0);
  panel.lineTo(-0.025, 0.44);
  panel.lineTo(-0.32, 0.44);
  panel.lineTo(-0.32, 0.32);
  panel.lineTo(-0.09, 0);
  panel.closePath();
  const rotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -Math.PI / 2, -Math.PI / 2, 'YXZ'));
  dark.add(
    new THREE.ExtrudeGeometry(panel, { depth: 0.64, bevelSegments: 2, bevelSize: 0.014, bevelThickness: 0.012 }),
    [x + 0.32, stageY, z],
    black,
    rotation,
  );
  const theta = -Math.atan2(0.23, 0.32);
  steel.box([x, stageY + 0.212, z + 0.15], [0.605, 0.018, 0.37], 0x303238, [theta, 0, 0]);
  grilles.add(
    new THREE.PlaneGeometry(0.605, 0.37),
    [x, stageY + 0.222, z + 0.143],
    gunmetal,
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), theta - Math.PI / 2),
  );
  steel.box([x, stageY + 0.14, z + 0.452], [0.179, 0.096, 0.012], 0x313540);
  steel.box([x, stageY + 0.14, z + 0.459], [0.14, 0.054, 0.012], 0x090a0c);
  steel.box([x + 0.19, stageY + 0.136, z + 0.459], [0.086, 0.059, 0.006], gunmetal);
  for (const dx of [0.172, 0.208]) {
    steel.rod([x + dx, stageY + 0.136, z + 0.462], [x + dx, stageY + 0.136, z + 0.471], 0.014, silver, 12);
    steel.rod([x + dx, stageY + 0.136, z + 0.471], [x + dx, stageY + 0.136, z + 0.472], 0.009, black, 12);
  }
  steel.box([x, stageY + 0.165, z + 0.468], [0.134, 0.012, 0.014], gunmetal);
  for (const side of [-1, 1]) {
    steel.box([x + side * 0.232, stageY + 0.026, z + 0.334], [0.1, 0.05, 0.085], 0x16171d);
    for (const y of [0.078, 0.267]) {
      const sx = x + side * 0.269;
      steel.rod([sx, stageY + y, z + 0.449], [sx, stageY + y, z + 0.462], 0.008, gunmetal);
    }
  }
}

function lightingRig(steel: Batch, lamps: Lens[]) {
  const z = -1.33;
  truss(steel, [-4.67, 3.23, z], [4.67, 3.23, z]);
  truss(steel, [-5.6, 3.69, 2.1], [5.6, 3.69, 2.1]);
  for (const side of [-1, 1]) {
    truss(steel, [4.52 * side, stageY, z], [4.52 * side, 3.23, z]);
    steel.box([4.52 * side, stageY + 0.04, z], [0.57, 0.08, 0.57], gunmetal);
    // Low freestanding tungsten blinders. Recesses, brass lips and
    // barn doors stay legible against the darker drape.
    for (const [x, y] of [
      [3.75, 1.71],
      [1.7, 2.06],
    ]) {
      const e = x * side;
      steel.rod([e, stageY, z], [e, y, z], 0.023, gunmetal, 8);
      steel.box([e, stageY + 0.02, z], [0.36, 0.04, 0.36], black);
      steel.box([e, y, z], [0.57, 0.54, 0.275], 0x242126);
      for (const r of [-1, 1])
        for (const c of [-1, 1]) {
          const X = e + c * 0.135,
            Y = y + r * 0.132;
          steel.rod([X, Y, z + 0.13], [X, Y, z + 0.17], 0.121, black, 20);
          steel.rod([X, Y, z + 0.17], [X, Y, z + 0.18], 0.106, 0x977961, 20);
          lamps.push({
            center: [X, Y, z + 0.181],
            radius: 0.093,
            axis: new THREE.Vector3(0, 0, 1),
            bank: 'tungsten',
          });
        }
    }
    for (const [x, y, endX, endZ, ice] of [
      [0.57, 2.86, 2.8, 1.33, 1],
      [2.53, 2.87, 1.66, 0.56, 0],
      [3.85, 2.8, 3.28, 2.73, 1],
      [1.04, 2.79, -0.81, -0.52, 1],
    ]) {
      const p = new THREE.Vector3(x * side, y, z),
        target: Point = [endX * side, stageY, endZ];
      const axis = v(target).sub(p).normalize();
      const point = (d: number): Point => p.clone().addScaledVector(axis, d).toArray();
      steel.rod([p.x, 3.16, z], point(0), 0.025, silver);
      for (const sign of [-1, 1]) {
        steel.rod([p.x + sign * 0.16, y + 0.21, z], [p.x + sign * 0.16, y, z], 0.013, gunmetal);
        steel.rod([p.x + sign * 0.165, y, z], point(0), 0.028, silver);
      }
      steel.rod([p.x - 0.16, y + 0.21, z], [p.x + 0.16, y + 0.21, z], 0.015, gunmetal);
      steel.rod(point(-0.15), point(0.06), 0.112, gunmetal, 16, 0.142);
      steel.rod(point(0.06), point(0.18), 0.143, 0x1e242b, 16);
      steel.rod(point(0.18), point(0.196), 0.15, silver, 16);
      lamps.push({ center: point(0.198), radius: 0.126, axis, bank: ice ? 'ice' : 'amber', target });
    }
  }
}

export function hardware(root: THREE.Group) {
  const dark = new Batch(),
    steel = new Batch(),
    grilles = new Batch(),
    lamps: Lens[] = [];
  room(dark, steel, grilles);
  for (const side of [-1, 1]) {
    cases(dark, steel, side);
    wedge(dark, steel, grilles, side * 1.82, 3.52);
    wedge(dark, steel, grilles, side * 3.88, 3.49);
  }
  lightingRig(steel, lamps);
  dark.finish(
    root,
    'Black box and wedges',
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86 }),
  );
  steel.finish(
    root,
    'Truss, reflectors and cases',
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.43, metalness: 0.62 }),
  );
  // Perforated steel with a narrow embossed rim around each punched hole.
  // Texture filtering keeps the mesh from glinting on moving wide shots.
  const perforated = rgbMap(512, 256, (x, y) => {
    const dx = ((x + 4 * (Math.floor(y / 8) % 2)) % 8) - 3.5,
      dy = (y % 8) - 3.5;
    const r = Math.hypot(dx, dy);
    const tone = r < 2.65 ? 36 : r < 3.55 ? 151 + 22 * dy : 166;
    return [tone, tone, tone];
  });
  grilles.finish(
    root,
    'Perforated grilles',
    new THREE.MeshStandardMaterial({ map: perforated, vertexColors: true, roughness: 0.65, metalness: 0.19 }),
  );
  return lamps;
}
