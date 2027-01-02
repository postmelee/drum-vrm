import * as T from 'three';
import { ease, mix } from './model';
import { v, type V } from './space';
import { surface } from './gear/hardware';
import type { PlayerRig } from './human';

// Scale the bridge drop with reach. Pairing it with a steeper neck
// keeps the first frets accessible without pulling the pick arm straight.
export function playingPosition(armLength: number, bass: boolean) {
  return {
    drop: Math.min(0.134, armLength * (bass ? 0.25 : 0.235)),
    neckPitch: bass ? 0.736 : 0.679,
  };
}

// Fit the fixed strap setting with the wrist in its actual pick
// grip. Prefer moving the bridge up and a little in towards the player.
// The smaller reserve at an isolated peak keeps a single wide return
// from lifting the instrument for an entire performance.
export function strapRelief(arms: [number, number], reaches: V[], bass: boolean) {
  const length = arms[0] + arms[1];
  const direction = v(0, bass ? 0.45 : 0.76, bass ? -0.89 : -0.65).normalize();
  function travel(point: V, limit: number) {
    const remaining = point.lengthSq() - (length * limit) ** 2;
    const toward = -point.dot(direction);
    if (remaining <= 0 || toward <= 0) return 0;
    return toward - Math.sqrt(Math.max(0, toward * toward - remaining));
  }
  if (!reaches.length) return v();
  const usual = reaches.map(p => travel(p, 0.9)).sort((a, b) => a - b);
  const peak = reaches.reduce((a, p) => Math.max(a, travel(p, 0.923)), 0);
  const step = Math.max(usual[Math.floor(usual.length * 0.985)], peak);
  return direction.multiplyScalar(Math.min(bass ? 0.037 : 0.052, step));
}

export type ShoulderFit = {
  width: number;
  across: number;
  height: number;
  back: number;
  ribs: number;
  scale: number;
  support: number[];
  crown: Bearing;
};

const slopes = [0, 0.26, 0.47, 0.69, 0.84, 1.04, 1.25, 1.5, 1.88];

function bearing(rig: PlayerRig) {
  const h = rig.vrm.humanoid;
  const bone = h.getNormalizedBoneNode('upperChest') ?? h.getNormalizedBoneNode('chest') ?? rig.node('spine');
  const orientation = rig.sideQ.clone().multiply(bone.getWorldQuaternion(new T.Quaternion()));
  return { centre: rig.local(rig.arms.left.a), orientation };
}

export type Bearing = { x: number; y: number; tilt: number; drop: number };

// At the crown the strap crosses the slope between the neck and the
// outer shoulder. Approximate an upper supporting plane, scoring its
// height at the centre and allowing for the curved front and back.
export function shoulderSeat(points: V[], width: number, across: number, scale: number, height: number) {
  const x = Math.max(-0.36 * width, Math.min(0, width - 0.3 * across));
  let slope = 0.16,
    best = Infinity;
  for (let i = 0; i <= 10; i++) {
    const tilt = i * 0.06;
    let peak = -Infinity;
    for (const p of points) {
      const dx = p.x - x;
      if (Math.abs(dx) > width * 1.12) continue;
      const excess = Math.max(0, Math.abs(dx) - width / Math.hypot(1, tilt));
      const along = Math.max(0, Math.abs(p.z + 0.012 * scale) - 0.011 * scale);
      peak = Math.max(peak, p.y + tilt * dx + (along * along * 6) / scale - 0.75 * excess);
    }
    if (peak !== -Infinity && peak < best) {
      best = peak;
      slope = tilt;
    }
  }
  const floor = Math.max(0.023 * scale, height - width * 0.38);
  // Fall back to the shoulder height for rigs with no samples in the band.
  const rest = best === Infinity ? height : Math.min(height + 0.005, best);
  const y = Math.max(floor, rest) + 0.0057 * scale;
  // Bias the outer edge down slightly and round the leading edge.
  const tilt = Math.min(0.6, slope + 0.12);
  return { x, y, tilt, drop: 0.01 + tilt * 0.009 };
}

// Fit once at the initial standing pose. Ignore hair and head accessories.
function fitShoulder(rig: PlayerRig): ShoulderFit {
  const arm = rig.arms.left;
  const rest = arm.a.quaternion.clone();
  try {
    // Fit the sleeve with the elbow down and slightly behind the chest.
    rig.aim(arm.a, arm.axes[0], v(0.48, -0.86, -0.13));
    rig.vrm.humanoid.update();
    return measureShoulder(rig);
  } finally {
    arm.a.quaternion.copy(rest);
    rig.vrm.humanoid.update();
  }
}

function measureShoulder(rig: PlayerRig): ShoulderFit {
  const { centre, orientation } = bearing(rig);
  const inverse = orientation.invert();
  const crown: V[] = [];
  const arm = rig.vrm.humanoid.getRawBoneNode('leftUpperArm');
  const across = Math.max(
    0.06,
    Math.min(
      0.19,
      -rig
        .local(rig.vrm.humanoid.getNormalizedBoneNode('neck') ?? rig.node('spine'))
        .sub(centre)
        .applyQuaternion(inverse).x,
    ),
  );
  const scale = Math.max(0.74, Math.min(1.25, rig.armLength / 0.46));
  const width = Math.min(0.025, across * 0.282);
  const support = new Set<T.Object3D>();
  for (const key of ['spine', 'chest', 'upperChest', 'leftShoulder', 'rightShoulder', 'hips'] as const) {
    const bone = rig.vrm.humanoid.getRawBoneNode(key);
    if (bone) support.add(bone);
  }
  let height = 0.027 * scale,
    back = 0.067 * scale,
    ribs = 0.113 * scale;
  rig.root.updateMatrixWorld(true);
  const root = rig.root.matrixWorld.clone().invert();
  const point = v();
  const planes = slopes.map(() => 0);
  rig.vrm.scene.traverse(m => {
    if (!(m instanceof T.SkinnedMesh)) return;
    const {
      index,
      attributes: { skinIndex: indexes, skinWeight: weights },
    } = m.geometry;
    const slots = m.skeleton.bones.map(o => support.has(o));
    const armSlots = m.skeleton.bones.map(o => o === arm);
    if (!indexes || !weights || (!slots.some(Boolean) && !armSlots.some(Boolean))) return;
    const ids = new Set<number>(index?.array ?? Array.from({ length: indexes.count }, (_, i) => i));
    const relative = root.clone().multiply(m.matrixWorld);
    m.skeleton.update();
    for (const i of ids) {
      let weight = 0;
      for (let k = 0; k < 4; k++) if (slots[indexes.getComponent(i, k)]) weight += weights.getComponent(i, k);
      let cuff = 0;
      for (let k = 0; k < 4; k++)
        if (armSlots[indexes.getComponent(i, k)]) cuff += weights.getComponent(i, k);
      if (weight + cuff < 0.42) continue;
      const { x, y, z } = m
        .getVertexPosition(i, point)
        .applyMatrix4(relative)
        .sub(centre)
        .applyQuaternion(inverse);
      if (Math.abs(x) < width * 1.7 && y > 0 && y < 0.076 * scale && z > -0.041 * scale && z < 0.025 * scale)
        crown.push(point.clone());
      if (weight < 0.52) continue;
      if (
        x > -across * 1.2 &&
        x < width &&
        y < 0.017 * scale &&
        y > -0.173 * scale &&
        z > 0 &&
        z < 0.176 * scale
      ) {
        for (let j = 0; j < planes.length; j++) planes[j] = Math.max(planes[j], z + y * slopes[j]);
      }
      if (x > -1.32 * width && x < 0.29 * width && Math.abs(z) < 0.043 * scale && y < 0.071 * scale)
        height = Math.max(height, y);
      if (y < -0.068 * scale && y > -0.213 * scale && Math.abs(x + across) < 0.096 * scale)
        back = Math.max(back, Math.min(-z, 0.119 * scale));
      if (y < -0.186 * scale && y > -0.264 * scale && Math.abs(z) < 0.065 * scale && x < -across)
        ribs = Math.max(ribs, Math.min(-x - across, 0.19 * scale));
    }
  });
  const seat = shoulderSeat(crown, width, across, scale, height);
  return { width, across, height, back, ribs, scale, support: planes, crown: seat };
}

type Key = { p: V; outward: V };
export const strapSubsteps = 7;

// A strap is loaded on top of the shoulder. Pin its width there and
// on both button faces instead of transporting a free axis from the tail.
// A local cross section also keeps the jacket seam below the webbing.
function controls(a: V, b: V, neck: V, face: V, fit: ShoulderFit) {
  const { across, back, ribs, scale: k } = fit;
  const { x, y, tilt, drop } = fit.crown;
  const right = -across - ribs - 0.002;
  const up = face.clone().cross(neck);
  const tailDir = face.clone().negate().addScaledVector(up, 0.39).normalize();
  const endDir = face.clone().negate().addScaledVector(up, 1.94).normalize();
  const shoulder = v(x, y, -0.013 * k);
  const high = v(x + 0.001, y - drop * k, 0.037 * k);
  const lead = b.clone().addScaledVector(endDir, 0.032);
  const straight = high.clone().lerp(lead, 0.54);
  // Maintain the bearing along the front of the chest when the horn
  // comes close on a high position or when the neck is raised.
  const surface = (y: number) => Math.min(...fit.support.map((h, i) => h - y * slopes[i]));
  straight.y += 0.01 * k;
  const depth = surface(straight.y) + 0.0105 * k - straight.z;
  straight.z += 0.5 * (depth + Math.hypot(depth, 0.012));
  const ramp = Math.min(0.032 * k, Math.max(0, surface(lead.y) + 0.01 * k - lead.z));
  lead.z += ramp * 0.7 + 0.005 * k;
  const side = v(right, -0.234 * k, 0.005 * k);
  // The tail may be further out than the waist. Keep the pull nearly
  // straight up to the tangent point on the player's right side.
  side.x += Math.min(0, (a.x - right) * 0.15);
  const knots: Key[] = [
    { p: a, outward: neck.clone().negate() },
    { p: a.clone().addScaledVector(tailDir, 0.041), outward: neck.clone().negate() },
    {
      p: a
        .clone()
        .lerp(side, 0.59)
        .add(v(-0.012, -0.002, -0.011)),
      outward: v(-1, -0.43, -0.2),
    },
    { p: side, outward: v(-1, -0.04, -0.35) },
    { p: v(right + 0.031 * k, -0.187 * k, -back * 0.72), outward: v(-0.64, 0, -0.82) },
    { p: v(-across - 0.025 * k, -0.111 * k, -back + 0.001 * k), outward: v(0, 0, -1) },
    { p: v(x - 0.023 * k, -0.025 * k, -back * 0.98), outward: v(0.16, 0.24, -1) },
    { p: v(x - 0.002 * k, y - (0.015 + tilt * 0.003) * k, -0.06 * k), outward: v(tilt * 0.78, 0.78, -0.72) },
    { p: shoulder, outward: v(tilt, 1, 0) },
    { p: high, outward: v(tilt * 0.52, 0.86, 0.5) },
    { p: straight, outward: v(0, 0.51, 1) },
    { p: lead, outward: v(0.48, 0.29, 0.78) },
    { p: b, outward: neck },
  ];
  return knots;
}

export function strapPath(a: V, b: V, neck: V, face: V, fit: ShoulderFit) {
  const knots = controls(a, b, neck, face, fit);
  const guide = new T.CatmullRomCurve3(knots.map(z => z.p));
  const samples = (knots.length - 1) * strapSubsteps;
  const rows: { p: V; side: V; out: V; s: number }[] = [];
  let length = 0;
  for (let i = 0; i <= samples; i++) {
    const j = Math.min(knots.length - 2, Math.floor(i / strapSubsteps));
    const t = i / samples;
    const p = guide.getPoint(t),
      direction = guide.getTangent(t);
    const normal = knots[j].outward.clone().lerp(knots[j + 1].outward, ease(i / strapSubsteps - j));
    const sideAxis = normal.cross(direction).normalize();
    const out = direction.cross(sideAxis);
    if (i) length += rows[i - 1].p.distanceTo(p);
    rows.push({ p, side: sideAxis, out, s: length });
  }
  return { rows, length };
}

// A shallow crowned weave, turned edges and a dark reverse face. UV
// distance is measured from the shoulder so the seam stays put there.
function fabric(bass: boolean) {
  const thread = new T.Color(bass ? 0xcbb087 : 0xbcb2a2);
  const welt = new T.Color(bass ? 0x2a1e1a : 0x141315);
  const warp = new T.Color(bass ? 0x60402d : 0x34323a);
  const map = surface(128, 128, (u, w, c) => {
    const edge = Math.min(u, 1 - u);
    const weave = Math.cos(u * 2 * Math.PI * 50) * Math.sin(w * 2 * Math.PI * 28);
    c.copy(warp).multiplyScalar(0.87 + 0.13 * weave);
    c.lerp(welt, 1 - ease((edge - 0.027) / 0.028));
    if (Math.abs(edge - 0.082) < 0.012 && (w * 11) % 1 < 0.68) c.lerp(thread, 0.74);
  });
  map.wrapT = T.RepeatWrapping;
  return new T.MeshStandardMaterial({ map, side: T.DoubleSide, roughness: 0.82, vertexColors: true });
}

const section = [
  [-1, 0],
  [-0.96, 0.00072],
  [-0.9, 0.00079],
  [-0.82, 0.00068],
  [0, 0.00115],
  [0.82, 0.00068],
  [0.9, 0.00079],
  [0.96, 0.00072],
  [1, 0],
  [1, -0.0017],
  [0.94, -0.0021],
  [0, -0.00186],
  [-0.94, -0.0021],
  [-1, -0.0017],
];
export function shoulderLining(distance: number) {
  return 0.0039 * ease((0.123 - Math.abs(distance)) / 0.059);
}

const capSteps = 4;
function webbing(bass: boolean, scale: number) {
  const n = strapSubsteps * 12 + 1 + capSteps * 2;
  const g = new T.BufferGeometry(),
    position = new T.BufferAttribute(new Float32Array(n * section.length * 3), 3);
  const uv = new T.BufferAttribute(new Float32Array(n * section.length * 2), 2);
  const rgb = new T.BufferAttribute(new Float32Array(n * section.length * 3), 3);
  const triangles: number[] = [];
  for (let i = 1; i < n; i++)
    for (let k = 0; k < section.length; k++) {
      const a = (i - 1) * section.length + k,
        b = (i - 1) * section.length + ((k + 1) % section.length);
      triangles.push(a, a + section.length, b, b, a + section.length, b + section.length);
    }
  g.setAttribute('position', position.setUsage(T.DynamicDrawUsage));
  g.setAttribute('uv', uv.setUsage(T.DynamicDrawUsage));
  g.setAttribute('color', rgb.setUsage(T.DynamicDrawUsage));
  g.setIndex(triangles);
  const mesh = new T.Mesh(g, fabric(bass));
  mesh.name = 'Shoulder strap';
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  const p = v();
  const draw = (path: ReturnType<typeof strapPath>, width: number) => {
    const { rows, length } = path;
    const top = rows[8 * strapSubsteps].s;
    for (let i = 0; i < n; i++) {
      const j = i - capSteps;
      const row = rows[Math.max(0, Math.min(j, rows.length - 1))];
      const extra = j < 0 ? j : Math.max(0, j - rows.length + 1);
      const tail = Math.min(row.s, length - row.s);
      const swell = ease((tail - 0.003) / 0.047);
      // Taper the soft lining before it reaches the buckle. It follows
      // the same material coordinate as the seam through a weight shift.
      const lining = shoulderLining((row.s - top) / scale);
      const angle = (extra / capSteps) * Math.PI * 0.5;
      const radius = mix(0.014, width, swell) * Math.cos(angle);
      const along = extra
        ? row.side
            .clone()
            .cross(row.out)
            .multiplyScalar(0.014 * Math.sin(angle))
        : v();
      for (const [k, [u, z]] of section.entries()) {
        const offset = i * section.length + k;
        p.copy(row.p)
          .add(along)
          .addScaledVector(row.side, u * radius)
          .addScaledVector(row.out, z < 0 ? z - lining : z);
        position.setXYZ(offset, p.x, p.y, p.z);
        uv.setXY(offset, 0.5 + 0.5 * u, (row.s - top) / 0.048);
        const tint = (k > 8 ? 0.58 : 1) * mix(0.57, 1, ease((tail - 0.049) / 0.005));
        rgb.setXYZ(offset, tint, tint, tint);
      }
    }
    position.needsUpdate = uv.needsUpdate = rgb.needsUpdate = true;
    g.computeVertexNormals();
  };
  return { mesh, draw };
}

function adjuster(width: number) {
  const ring = new T.Group();
  ring.name = 'Webbing adjuster';
  const satin = new T.MeshStandardMaterial({ color: 0xae9e86, metalness: 0.63, roughness: 0.32 });
  const bar = (w: number, h: number, x: number, y: number) => {
    const part = new T.Mesh(new T.BoxGeometry(w, h, 0.003), satin);
    part.position.set(x, y, 0.0015);
    ring.add(part);
  };
  for (const s of [-1, 1]) {
    bar(2 * width + 0.006, 0.0028, 0, s * 0.009);
    bar(0.0028, 0.017, s * (width + 0.0016), 0);
  }
  bar(width * 2, 0.0034, 0, 0);
  return ring;
}

export type Span = { length: number; gain: number };

// Both runs of webbing tighten as the body drops. Sample the actual
// shoulder bearing in a planning pass. Estimate the change of length for
// a small vertical lift and correct to the player's median working length.
// Leave room for the fretting arm to lift the neck during a long shift.
export function suspension(duration: number, measure: (t: number) => Span) {
  const rate = 30;
  const samples = Array.from({ length: 1 + Math.ceil(duration * rate) }, (_, i) => measure(i / rate));
  const reference = samples.map(x => x.length).sort((a, b) => a - b)[Math.floor(samples.length / 2)];
  const corrections = samples.map(({ length, gain }) =>
    T.MathUtils.clamp((length - reference) / Math.max(0.75, gain), -0.026, 0.026),
  );
  const lift = corrections.map((v, i) => {
    const at = (j: number) => corrections[T.MathUtils.clamp(i + j, 0, corrections.length - 1)];
    return (at(-2) + 2 * at(-1) + 3 * v + 2 * at(1) + at(2)) / 9;
  });
  return (t: number) => {
    const s = T.MathUtils.clamp(t * rate, 0, lift.length - 1),
      i = Math.floor(s);
    return mix(lift[i], lift[Math.min(i + 1, lift.length - 1)], s - i);
  };
}

function slider(path: ReturnType<typeof strapPath>, distance: number) {
  const { rows, length } = path;
  const start = 8 * strapSubsteps;
  const s = Math.min(length - 0.052, rows[start].s + distance);
  let j = start + 1;
  while (j < rows.length - 1 && rows[j].s < s) j++;
  const a = rows[j - 1],
    b = rows[j];
  const u = T.MathUtils.clamp((s - a.s) / Math.max(0.0001, b.s - a.s), 0, 1);
  const side = a.side.clone().lerp(b.side, u).normalize();
  const out = a.out.clone().lerp(b.out, u).projectOnPlane(side).normalize();
  return { p: a.p.clone().lerp(b.p, u), side, out };
}

export function createStrap(rig: PlayerRig, body: T.Group, buttons: readonly [V, V], bass: boolean) {
  const fit = fitShoulder(rig);
  const cloth = webbing(bass, fit.scale),
    hardware = adjuster(fit.width);
  const support = new T.Group();
  support.name = 'Strap bearing';
  support.userData.fit = fit;
  support.add(cloth.mesh, hardware);
  rig.root.add(support);
  const frame = new T.Matrix4();
  function route() {
    const { centre, orientation } = bearing(rig);
    support.position.copy(centre);
    support.quaternion.copy(orientation);
    const inverse = orientation.invert();
    const q = inverse.clone().multiply(body.quaternion);
    const axis = v(1).applyQuaternion(q);
    const face = v(0, 0, 1).applyQuaternion(q);
    const ends = buttons.map((p, i) =>
      p
        .clone()
        .applyQuaternion(body.quaternion)
        .add(body.position)
        .sub(centre)
        .applyQuaternion(inverse)
        .addScaledVector(axis, i ? -0.0016 : 0.0016),
    );
    return { ends, axis, face, inverse };
  }
  function measure() {
    const { ends, axis, face, inverse } = route();
    const chordLength = () => {
      const knots = controls(ends[0], ends[1], axis, face, fit);
      let length = 0;
      for (let i = 1; i < knots.length; i++) length += knots[i].p.distanceTo(knots[i - 1].p);
      return length;
    };
    const length = chordLength();
    for (const end of ends) end.add(v(0, 0.008).applyQuaternion(inverse));
    return { length, gain: (length - chordLength()) / 0.008 };
  }
  function update() {
    const { ends, axis, face } = route();
    const path = strapPath(ends[0], ends[1], axis, face, fit);
    cloth.draw(path, fit.width);
    const buckle = slider(path, 0.136 * fit.scale);
    hardware.position.copy(buckle.p);
    frame.makeBasis(buckle.side, buckle.out.clone().cross(buckle.side), buckle.out);
    hardware.quaternion.setFromRotationMatrix(frame);
  }
  return { measure, update };
}
