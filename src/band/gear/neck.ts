import * as THREE from 'three';
import { dark, gold, Hardware, ivory, silver, V } from './hardware';
import { wireMesh } from './wire';

export interface StringContact {
  string: number;
  x: number;
  bend: number;
  amplitude: number;
  dead?: boolean;
  /** 0 = free wire. Seat interpolates from a dead touch to a fretted note. */
  load?: number;
  seat?: number;
  landingFinger?: number;
  /** A higher fret coming down while the lower pad keeps holding the same wire. */
  tap?: { x: number; load: number };
}

/** The string number is one-based from bass to treble. Spacing follows
 * actual position along the scale rather than the ordinal fret. */
export function stringY(strings: number, string: number, x: number, scale: number) {
  const bass = scale > 0.75;
  const pitch = THREE.MathUtils.lerp(bass ? 0.019 : 0.0106, bass ? 0.0115 : 0.007, x / scale);
  return ((strings + 1) / 2 - string) * pitch;
}

export function gaugeRadius(count: number, i: number, bass: boolean) {
  const factor = count === 1 ? 0.5 : (i - 1) / (count - 1);
  return THREE.MathUtils.lerp(bass ? 0.0013 : 0.00064, bass ? 0.00055 : 0.00026, factor);
}

function neckProfile(h: Hardware, start: number, scale: number, width: (x: number) => number, brass: boolean) {
  const wood = brass ? 0xb4733d : 0xe1a764;
  const face = brass ? 0x492921 : 0x3c2824;
  const shape = new THREE.Shape();
  // The rear of the neck is an ellipse. A narrow vertical shoulder under
  // the board leaves the edge free for the thumb and finger pads.
  shape.moveTo(-1, 0);
  shape.bezierCurveTo(-1, -1.35, 1, -1.35, 1, 0);
  const g = new THREE.ExtrudeGeometry(shape, { depth: scale - start, bevelEnabled: false, curveSegments: 14 });
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getZ(i) + start;
    p.setXYZ(i, x, p.getX(i) * width(x), p.getY(i) * 0.016 - 0.009);
  }
  g.computeVertexNormals();
  h.add(g, wood);
  const board = new THREE.Shape();
  board.moveTo(start, -width(start));
  board.lineTo(scale, -width(scale));
  board.lineTo(scale, width(scale));
  board.lineTo(start, width(start));
  const slab = new THREE.ExtrudeGeometry(board, {
    depth: 0.0051,
    bevelSegments: 1,
    bevelSize: 0.00025,
    bevelThickness: 0.00025,
  }).translate(0, 0, -0.00895);
  h.add(slab, face, 'trim');
  // Replace the flat cap with fine longitudinal grain and share the hardware draw.
  const normal = slab.getAttribute('normal');
  const sides = [];
  for (let i = 0; i < normal.count; i += 3) if (normal.getZ(i) < 0.999) sides.push(i, i + 1, i + 2);
  slab.setIndex(sides);
  const veneer = new THREE.PlaneGeometry(1, 1, 14, 104);
  h.add(veneer, face, 'trim');
  const pos = veneer.getAttribute('position'),
    tint = veneer.getAttribute('color');
  for (let i = 0; i < pos.count; i++) {
    const x = start + (pos.getX(i) + 0.5) * (scale - start);
    const v = pos.getY(i),
      wave = 142 * v + 2 * Math.sin(x * 13 + v * 5);
    const tone = 1.12 + 0.16 * Math.sin(wave) + 0.15 * Math.cos(wave * 2.13 + x * 11);
    pos.setXYZ(i, x, 2 * v * width(x), -0.0036);
    tint.setXYZ(i, tint.getX(i) * tone, tint.getY(i) * tone, tint.getZ(i) * tone);
  }
  for (const side of [1, -1]) {
    h.rod(
      [start, side * width(start), -0.0077],
      [scale, side * width(scale), -0.0077],
      0.0008,
      brass ? gold : ivory,
      'trim',
      6,
    );
  }
}

function tuners(h: Hardware, count: number, scale: number, half: number, bass: boolean, inline: boolean) {
  const step = bass ? 0.044 : inline ? 0.024 : 0.036;
  const n = inline ? count : Math.ceil(count / 2);
  const end = 0.044 + (n - 1) * step + 0.041;
  const w = half + (inline ? 0.009 : 0.013);
  const s = new THREE.Shape();
  s.moveTo(-0.005, half);
  s.bezierCurveTo(0.022, half, 0.013, w, 0.042, w);
  s.lineTo(end - 0.033, w);
  if (inline) {
    s.bezierCurveTo(end + 0.006, w, end + 0.018, -0.024, end - 0.019, -0.023);
    s.bezierCurveTo(end - 0.064, -0.024, end - 0.089, 0.01, 0.059, -0.018);
    s.bezierCurveTo(0.037, -0.025, 0.016, -half, -0.005, -half);
  } else {
    s.bezierCurveTo(end + 0.022, w, end - 0.01, 0.019, end, 0);
    s.bezierCurveTo(end - 0.01, -0.019, end + 0.022, -w, end - 0.033, -w);
    s.lineTo(0.042, -w);
    s.bezierCurveTo(0.013, -w, 0.022, -half, -0.005, -half);
  }
  const plate = new THREE.ExtrudeGeometry(s, {
    depth: 0.014,
    bevelSize: 0.0017,
    bevelThickness: 0.0015,
    bevelSegments: 2,
  }).translate(scale, 0, -0.024);
  h.add(plate, inline ? 0xd29958 : 0x491726, 'trim');
  h.box(scale + 0.012, 0, -0.008, 0.019, 0.012, 0.003, dark, 'trim', 0.002);
  h.screw(scale + 0.009, 0, -0.0066, 0.0016);
  h.box(scale, 0, -0.0043, 0.0047, half * 2, 0.0079, ivory, 'trim', 0.0007);
  for (let i = 1; i <= count; i++) {
    const side = i <= n ? 1 : -1,
      ix = side === 1 ? i - 1 : count - i;
    const x = scale + 0.044 + step * ix;
    const y = side * (w - 0.011);
    const post = bass ? 0.0046 : 0.003,
      radius = gaugeRadius(count, i, bass);
    h.disc(x, y, -0.027, bass ? 0.014 : 0.01, 0.008, 0x686568);
    h.disc(x, y, -0.007, 0.0075, 0.003, silver, 'nickel', 6);
    h.disc(x, y, -0.002, post, 0.011, 0x92949c);
    h.disc(x, y, 0.0035, post + 0.0005, 0.001, silver);
    h.box(x, y, 0.004, post * 1.6, 0.001, 0.0002, dark);
    h.rod([x, y, -0.023], [x, side * (w + 0.013), -0.023], 0.003, silver);
    h.box(
      x,
      side * (w + 0.015),
      -0.023,
      bass ? 0.028 : 0.016,
      0.009,
      0.011,
      inline ? silver : ivory,
      'nickel',
      0.004,
    );
    // Lead the string onto the inner side of its post so subsequent
    // strings can pass the nearer posts of an inline headstock.
    const wind = post + radius * 0.8;
    h.rod(
      [scale, stringY(count, i, scale, scale), 0],
      [x, y - side * wind, -0.0035],
      radius,
      silver,
      'nickel',
      6,
    );
    for (let j = 0; j < 2; j++) {
      const coil = new THREE.TorusGeometry(wind, radius, 6, 16).translate(x, y, -0.0035 + j * radius * 2);
      h.add(coil, silver, 'nickel');
    }
  }
  // Mother-of-pearl kite inlay, drawn as geometry.
  for (const dx of [0, 0.009])
    h.box(
      scale + end - 0.026 + dx,
      inline ? 0.005 : 0,
      -0.00838,
      0.008,
      0.008,
      0.00065,
      ivory,
      'trim',
      0,
      Math.PI / 4,
    );
}

export function neckBounds(scale: number, count: number, frets: number, bass: boolean) {
  const width = (x: number) => Math.max(0.017, stringY(count, 1, x, scale) + (bass ? 0.0039 : 0.0038));
  const start = Math.min(bass ? 0.26 : 0.166, scale * Math.pow(2, -frets / 12) - 0.009);
  return { width, start };
}

export function addNeck(
  h: Hardware,
  scale: number,
  count: number,
  frets: number,
  bass: boolean,
  offset: boolean,
) {
  const f = (n: number) => scale * Math.pow(2, -n / 12);
  const { width, start } = neckBounds(scale, count, frets, bass);
  neckProfile(h, start, scale, width, !offset && !bass);
  tuners(h, count, scale, width(scale), bass, bass || offset);
  for (let i = 1; i <= frets; i++) {
    const x = f(i),
      w = width(x);
    h.rod([x, -w, -0.0029], [x, w, -0.0029], 0.0009, silver, 'nickel', 10);
    if (![0, 3, 5, 7, 9].includes(i % 12)) continue;
    const mid = 0.5 * (x + f(i - 1));
    for (const y of i % 12 ? [0] : [-w * 0.44, w * 0.44]) {
      if (offset) h.disc(mid, y, -0.0036, 0.00325, 0.00055, ivory, 'trim', 12);
      else
        h.box(
          mid,
          y,
          -0.00362,
          Math.min(0.009, (f(i - 1) - x) * 0.5),
          w * (i % 12 ? 1.25 : 0.56),
          0.00046,
          ivory,
          'trim',
          0,
          bass ? 0 : 0.135,
        );
      h.rod(
        [mid + y * 0.25, width(mid) - 0.0006, -0.0057],
        [mid + y * 0.25, width(mid) + 0.00046, -0.0057],
        0.001,
        ivory,
        'trim',
        8,
      );
    }
  }
  // Heel and bolt plate on the back of the instrument.
  const x = bass ? 0.216 : 0.13;
  h.box(x, 0, -0.029, 0.084, 0.059, 0.028, 0xc98b4d, 'satin', 0.005);
  h.box(x, 0, -0.059, 0.069, 0.051, 0.003, 0x999499, 'nickel', 0.001);
  for (const dx of [-0.027, 0.027])
    for (const dy of [-0.019, 0.019]) h.disc(x + dx, dy, -0.061, 0.003, 0.0017, 0x635f61);
}

/** A bent string can push the next idle course sideways under the pad.
 * Explicitly played neighbours always retain their own score targets. */
function carriedBy(contacts: readonly StringContact[], string: number, count: number, scale: number) {
  for (const c of contacts) {
    if (c.dead || c.x >= scale || c.string - string !== Math.sign(c.bend)) continue;
    const gap = Math.abs(stringY(count, string, c.x, scale) - stringY(count, c.string, c.x, scale));
    const carry = Math.abs(c.bend) + 0.0035 - gap;
    if (carry > 0) return { x: c.x, bend: Math.sign(c.bend) * carry };
  }
}

export function addStrings(root: THREE.Group, scale: number, count: number, bass: boolean) {
  const samples = 18;
  const line = Array.from({ length: samples + 4 }, () => V(0, 0, 0));
  const material = new THREE.MeshStandardMaterial({
    color: 0xe9e6d6,
    emissive: 0x242526,
    metalness: 0.46,
    roughness: 0.24,
  });
  const { mesh, write } = wireMesh(count, line.length, 6, material);
  mesh.name = 'Strings';
  root.add(mesh);
  const pads = Array.from({ length: count }, () => V(0, 0, 0));
  function update(time: number, contacts: readonly StringContact[]) {
    for (let i = 1; i <= count; i++) {
      const c = contacts.find(n => n.string === i);
      const carried = c ? undefined : carriedBy(contacts, i, count, scale);
      const radius = gaugeRadius(count, i, bass);
      const end = THREE.MathUtils.clamp(c?.x ?? carried?.x ?? scale, 0.001, scale);
      const open = end >= scale - 1e-6;
      const stopped = !open && c && !c.dead;
      const bend = open || c?.dead ? 0 : (c?.bend ?? carried?.bend ?? 0);
      const amplitude = c && !c.dead ? c.amplitude : 0;
      const overtone = 0.12 * Math.sin(time * (43 + 7 * i));
      // Anchor an open string exactly at the nut, even in full silence.
      // When fretted, terminate vibration at the bridge-side crown.
      const fret = Math.ceil(12 * Math.log2(scale / end) - 1e-8);
      const crown = stopped ? Math.min(scale * 2 ** (-fret / 12), end - 0.00001) : end;
      const load = THREE.MathUtils.clamp(c?.load ?? 1, 0, 1);
      const seat = THREE.MathUtils.clamp(c?.seat ?? 1, 0, 1);
      const height = stopped ? load * THREE.MathUtils.lerp((-0.00025 * crown) / end, -0.002 + radius, seat) : 0;
      const n = open ? line.length - 1 : stopped ? samples : samples + 1;
      // Split the speaking length for a hammer-on before changing which
      // note owns the wire. Keep the lower crown and pad fully loaded.
      const incoming = stopped ? c.tap : undefined;
      const tap = incoming && incoming.x > 0 && incoming.x < crown ? incoming : undefined;
      const upcoming = tap ? Math.ceil(12 * Math.log2(scale / tap.x) - 1e-8) : 0;
      const top = tap ? Math.min(scale * 2 ** (-upcoming / 12), tap.x - 0.00001) : crown;
      const contactPressure = tap
        ? THREE.MathUtils.smoothstep(
            Math.min(tap.x - top, scale * 2 ** (-(upcoming - 1) / 12) - tap.x),
            0,
            0.002,
          )
        : 0;
      for (let j = 0; j <= n; j++) {
        let f = j / n,
          x = crown * f;
        if (tap) {
          x = j <= n - 2 ? top * (j / (n - 2)) : j === n - 1 ? tap.x : crown;
          f = x / crown;
        }
        const shake = amplitude * (Math.sin(Math.PI * f) + overtone * Math.sin(2 * Math.PI * f));
        const z = Math.max(-0.002 + radius, height * f + shake * 0.3);
        let tension = z;
        if (tap && j < n) {
          const bearing = -0.002 + radius;
          const pressed = j === n - 1 ? bearing - 0.0011 * contactPressure : bearing * (x / top);
          tension = THREE.MathUtils.lerp(z, pressed, tap.load);
        }
        line[j].set(x, stringY(count, i, x, scale) + bend * f + shake, tension);
      }
      const nut = line[line.length - 1].set(scale, stringY(count, i, scale, scale), 0);
      if (stopped) {
        // Seat the string under the pad, then support the non-speaking
        // segment on the adjacent fret before returning to the nut.
        const next = scale * 2 ** (-(fret - 1) / 12);
        const pressure = THREE.MathUtils.smoothstep(Math.min(end - crown, next - end), 0, 0.002);
        const pad = load * THREE.MathUtils.lerp(-0.00025, -0.002 + radius - 0.0011 * pressure, seat);
        const x = fret === 1 ? (end + scale) * 0.5 : next;
        const f = (scale - x) / (scale - end);
        line[samples + 1].set(end, stringY(count, i, end, scale) + bend, pad);
        line[samples + 2].set(
          x,
          stringY(count, i, x, scale) + bend * f,
          fret === 1 ? pad * f : Math.max(height, pad * f),
        );
      } else if (!open) {
        // Muted touches barely depress the string and never seat on a fret.
        if (c?.dead) line[n].z = -0.00025 * load;
        line[n + 1].copy(line[n]).lerp(nut, 0.5);
      }
      // Top of the wire where a fretting pad lands, including the
      // contact displacement and gauge used by the actual mesh.
      pads[i - 1].copy(line[stopped ? samples + 1 : n]).z += radius;
      write(i - 1, line, radius);
    }
  }
  update(0, []);
  // Audit from the rendered wire. A note stops at the speaking fret,
  // with a separate bearing point farther along the string for the pad.
  function speakingSurface(course: number, stopped: boolean) {
    const positions = mesh.geometry.getAttribute('position');
    const r = gaugeRadius(count, course, bass);
    return Array.from({ length: stopped ? samples + 1 : line.length }, (_, j) => {
      const p = V(0, 0, 0),
        first = ((course - 1) * line.length + j) * 6;
      for (let k = 0; k < 6; k++) p.add(V(0, 0, 0).fromBufferAttribute(positions, first + k));
      p.divideScalar(6);
      p.z += r;
      return p;
    });
  }
  return Object.assign(update, { pads, speakingSurface });
}
