import * as THREE from 'three';
import { dark, gold, Hardware, ivory, type Kind, plug, silver, surface } from './hardware';

function basketweave(root: THREE.Group, w: number, h: number, z: number, y: number, bass: boolean, light: boolean) {
  const warp = new THREE.Color(light ? 0xb99d79 : bass ? 0x747987 : 0x695e5a);
  const shadow = new THREE.Color(light ? 0x695443 : 0x1e1c24);
  const map = surface(512, 512, (u, v, color) => {
    const x = Math.abs(u - 0.5) - 0.239,
      y = Math.abs(v - 0.5) - 0.233;
    const r = Math.hypot(x, (y * h) / w);
    // Muted dust cap, corrugated cone, suspension and outer baffle
    // viewed through the threads. Soften the shadows at the cloth edge.
    const cap = 1 - THREE.MathUtils.smoothstep(r, 0.056, 0.069);
    const cone = THREE.MathUtils.smoothstep(r, 0.06, 0.177);
    const rim = THREE.MathUtils.smoothstep(r, 0.18, 0.191) - THREE.MathUtils.smoothstep(r, 0.196, 0.211);
    const outside = THREE.MathUtils.smoothstep(r, 0.202, 0.213);
    const relief = 0.11 * cap + 0.025 * (1 - cap) * Math.cos(305 * r) - 0.13 * cone + 0.13 * rim;
    const shade = THREE.MathUtils.lerp(0.73 + relief, 0.9, outside);
    const edge = Math.min(u, v, 1 - u, 1 - v);
    const stripe = Math.cos(u * 226 * Math.PI) * Math.cos(v * 198 * Math.PI);
    const thread = 0.47 + 0.25 * stripe + 0.15 * Math.cos(v * 292 * Math.PI);
    color
      .copy(shadow)
      .lerp(warp, thread)
      .multiplyScalar(shade * (0.7 + 0.3 * THREE.MathUtils.smoothstep(edge, 0, 0.037)));
  });
  const cloth = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshStandardMaterial({
      map,
      roughness: 0.89,
      metalness: bass ? 0.14 : 0,
    }),
  );
  cloth.name = 'Speaker cloth';
  cloth.position.set(0, y, z);
  cloth.receiveShadow = true;
  root.add(cloth);
}

// An original raised lightning badge, shared between head and cabinet.
function badge(h: Hardware, x: number, y: number, z: number, color: number, k: number) {
  for (let i = 0; i < 5; i++) {
    const size = [0.017, 0.033, 0.051, 0.033, 0.017][i];
    h.box(x + (i - 2) * 0.015 * k, y, z, 0.007 * k, size * k, 0.004, color, 'trim', 0.001, -0.34);
  }
  for (const s of [-1, 1]) h.box(x + 0.055 * s * k, y, z, 0.024 * k, 0.005 * k, 0.004, color, 'trim', 0.001);
}

function casing(
  h: Hardware,
  width: number,
  height: number,
  depth: number,
  y: number,
  shell: number,
  piping: number,
  head: boolean,
) {
  const half = width * 0.5,
    high = height * 0.5,
    z = depth * 0.5;
  h.box(0, y, 0, width, height, depth, shell, 'satin', 0.012);
  for (const sign of [-1, 1]) {
    const x = sign * (half - 0.019);
    h.box(x, y, z + 0.001, 0.004, height - 0.04, 0.004, piping, 'trim', 0.0014);
    h.box(0, y + sign * (high - 0.019), z + 0.001, width - 0.037, 0.004, 0.004, piping, 'trim', 0.0014);
    for (const dir of [-1, 1]) {
      const edge = y + dir * (high - 0.017);
      for (const face of [-1, 1])
        h.box(sign * (half - 0.016), edge, face * (z - 0.017), 0.037, 0.038, 0.04, 0x37363d, 'trim', 0.006);
      h.screw(sign * (half - 0.012), y + dir * (high - 0.012), z + 0.003, 0.0038);
      h.box(sign * (half - 0.067), y - high - 0.011, dir * (z - 0.052), 0.056, 0.022, 0.049, dark, 'satin', 0.006);
    }
    if (!head) {
      h.box(sign * (half + 0.001), y, -0.01, 0.006, 0.18, 0.14, 0x131318, 'trim', 0.003);
      h.box(sign * (half + 0.005), y, -0.01, 0.004, 0.148, 0.116, 0x060609);
      h.rod([sign * (half + 0.012), y, -0.072], [sign * (half + 0.012), y, 0.052], 0.011, 0x49474d, 'satin');
    }
  }
}

function controls(h: Hardware, width: number, y: number, z: number, panel: number, bass: boolean) {
  const x = width / 2 - 0.064;
  h.box(0, y, z, width - 0.049, 0.073, 0.006, panel, 'nickel', 0.002);
  for (const s of [-1, 1]) {
    h.box(-x + (s + 1) * 0.016, y, z + 0.006, 0.022, 0.039, 0.012, dark, 'trim', 0.002);
    h.box(
      -x + (s + 1) * 0.016,
      y,
      z + 0.013,
      0.015,
      0.028,
      0.005,
      s > 0 ? 0x373238 : 0xff4520,
      s > 0 ? 'satin' : 'lamp',
    );
  }
  h.disc(-x + 0.063, y, z + 0.005, 0.008, 0.006, dark, 'trim');
  h.disc(-x + 0.063, y, z + 0.009, 0.0056, 0.004, 0xffb855, 'lamp');
  const count = bass ? 6 : 8;
  for (let i = 0; i < count; i++) {
    const cx = THREE.MathUtils.lerp(-x + 0.115, x - 0.068, i / (count - 1));
    const a = 1.6 + Math.cos(1.31 * i);
    h.disc(cx, y, z + 0.007, 0.018, 0.008, 0x1c1b20, 'trim');
    h.disc(cx, y, z + 0.016, 0.014, 0.015, 0x28262c, 'trim', 18, 0.012);
    h.disc(cx, y, z + 0.024, 0.01, 0.002, bass ? silver : gold);
    h.box(cx + 0.011 * Math.cos(a), y + 0.011 * Math.sin(a), z + 0.025, 0.01, 0.002, 0.001, ivory, 'trim', 0, a);
    for (let tick = 0; tick <= 8; tick++) {
      const ang = -0.55 + 0.53 * tick;
      h.box(
        cx + 0.022 * Math.cos(ang),
        y + 0.022 * Math.sin(ang),
        z + 0.0034,
        0.004,
        0.0018,
        0.0008,
        dark,
        'satin',
        0,
        ang,
      );
    }
  }
  return plug(h, x, y, z + 0.004);
}

/** Cabinet feet contact y=0; origin is centred on the footprint. */
export function createAmp(kind: Kind, variant: number) {
  const root = new THREE.Group(),
    h = new Hardware();
  const bass = kind === 'bass',
    light = !bass && variant % 2 !== 0;
  const shell = bass ? 0x191e29 : light ? 0x473022 : 0x211e24;
  const piping = bass ? 0x89919e : light ? ivory : gold;
  const w = bass ? 0.658 : 0.77,
    height = bass ? 0.732 : 0.755,
    z = 0.192;
  const y = 0.022 + height / 2;
  casing(h, w, height, 2 * z, y, shell, piping, false);
  basketweave(root, w - 0.043, height - 0.043, z + 0.001, y, bass, light);
  badge(h, 0, y + height * 0.31, z + 0.006, light ? 0x281a12 : ivory, 1.33);
  const top = 0.044 + height,
    head = bass ? 0.141 : 0.236;
  const width = bass ? w - 0.08 : w - 0.04;
  casing(h, width, head, 0.408, top + head / 2, shell, piping, true);
  if (!bass) {
    h.box(0, top + 0.15, 0.205, width - 0.049, 0.124, 0.003, dark);
    badge(h, 0, top + 0.153, 0.209, ivory, 1.35);
  }
  const jack = controls(
    h,
    width,
    top + (bass ? 0.07 : 0.061),
    0.208,
    bass ? 0x808999 : light ? 0xd7b98d : 0xbc8e48,
    bass,
  );
  for (const s of [-1, 1]) h.box(s * 0.089, top + head + 0.009, 0, 0.037, 0.02, 0.039, silver, 'nickel', 0.004);
  h.box(0, top + head + 0.018, 0, 0.173, 0.014, 0.03, 0x17151b, 'trim', 0.006);
  h.attach(root);
  root.name = bass ? 'Bass cabinet and head' : 'Guitar cabinet and head';
  return { root, jack };
}
