import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Lens } from './hardware';
import { stageY, v, type Point } from './shapes';

export type Placement = { x: number; z: number };

const attributes = `
  attribute vec3 lamp;
  attribute vec3 axis;
  attribute vec3 optics;
  varying vec3 centre;
  varying vec3 direction;
  varying vec3 specs;
  varying vec3 point;
  varying vec2 lensUv;
  void main() {
    centre = lamp;
    direction = axis;
    specs = optics;
    lensUv = uv * 2.0 - 1.0;
    point = position;
    gl_Position = projectionMatrix * viewMatrix * vec4(point, 1.0);
  }
`;
const billboard = attributes.replace(
  'point = position;',
  `
  // Bias the diffusion card toward the lens to avoid slicing it against
  // the fixture housing. The light source itself stays at its real depth.
  point = centre + (vec4(position, 0.0) * viewMatrix).xyz;
  point = mix(point, cameraPosition, min(.21, .23 / max(.1, distance(centre, cameraPosition))));
`,
);

const fixture = `
  uniform vec3 levels;
  uniform float seconds;
  varying vec3 centre;
  varying vec3 direction;
  varying vec3 specs;
  varying vec3 point;
  varying vec2 lensUv;
  float level() {
    return specs.z < .5 ? levels.r : (specs.z < 1.5 ? levels.g : levels.b);
  }
  vec3 tint() {
    if (specs.z < .5) return vec3(1.0, .47, .18);
    if (specs.z < 1.5) return vec3(.26, .78, 1.0);
    return vec3(1.0, .48, .17);
  }
`;

const lens =
  fixture +
  `
  void main() {
    float q = length(lensUv);
    float direct = max(dot(normalize(cameraPosition - centre), direction), 0.0);
    float etching = .91 + .09 * sin(q * 54.0);
    float rim = smoothstep(.85, .985, q);
    float spot = exp(-4.2 * q * q) + .06 * sin(34.0 * lensUv.y);
    float brightness = (.63 + .33 * direct) * (1.0 - .55 * rim) * level();
    vec3 bulb = tint() * (1.0 + .64 * spot) + vec3(.45, .33, .3) * spot;
    if (specs.z > 1.5) {
      // Tungsten filament and reflector, behind the concentric lens.
      float coil = 1.0 - smoothstep(.015, .045, abs(lensUv.y + .13 * cos(9.0 * lensUv.x)));
      bulb += vec3(1.0, .92, .68) * (spot + 1.3 * coil * (1.0 - smoothstep(.35, .59, abs(lensUv.x))));
    }
    gl_FragColor = vec4(etching * brightness * bulb, 1.0);
  }
`;

const halo =
  fixture +
  `
  void main() {
    float direct = smoothstep(.06, .85, dot(normalize(cameraPosition - centre), direction));
    vec2 xy = lensUv;
    float q = dot(xy, xy);
    float aura = .21 * exp(-q * 4.9) + .66 * exp(-q * 44.0);
    float streak = exp(-740.0 * xy.y * xy.y - 4.5 * xy.x * xy.x);
    float glow = (.26 + .74 * direct) * level() * (aura + .15 * streak);
    gl_FragColor = vec4(tint(), .75 * glow);
  }
`;

// Project the fragment's view ray onto the optical axis. This keeps the
// centre of the beam dense at grazing angles and both volume edges soft.
// Spectators, instruments and moving players occlude the back shell.
const haze =
  fixture +
  `
  void main() {
    vec3 eye = cameraPosition - centre;
    vec3 ray = normalize(point - cameraPosition);
    float k = dot(ray, direction);
    float a = dot(eye, direction);
    float t = (k * a - dot(eye, ray)) / max(.0001, 1.0 - k * k);
    float s = clamp(a + k * t, 0.0, specs.x);
    vec3 delta = eye - s * direction;
    vec3 closest = delta - ray * dot(delta, ray);
    float p = s / specs.x;
    float radius = mix(specs.y, .80, p);
    float q = dot(closest, closest) / (radius * radius);
    float density = (exp(-3.1 * q) - .045) * (1.0 - smoothstep(.82, 1.0, p));
    float ripple = sin(dot(point, vec3(6.6, 8.2, 3.1)) + seconds * .51);
    float ash = sin(dot(point, vec3(1.8, -3.0, 2.6)) - seconds * .72 + .42 * ripple);
    float smoke = .87 + .13 * ash;
    float alpha = max(0.0, density) * level() * smoke * (.119 + .27 * exp(-3.4 * p));
    gl_FragColor = vec4(tint(), alpha);
  }
`;

const pool =
  fixture +
  `
  void main() {
    // Fragments above the lower deck belong to the drum platform. The
    // projected circle must stop at its edge even in low camera shots.
    if (point.y > -.1 && (abs(point.x) > 1.41 || abs(point.z - .3) > 1.16)) discard;
    float q = dot(lensUv, lensUv);
    float soft = exp(-4.8 * q) * (1.0 - smoothstep(.34, .98, q));
    gl_FragColor = vec4(tint(), .16 * level() * soft);
  }
`;

function part(geometry: THREE.BufferGeometry, source: Lens, distance = 0) {
  function fill(key: string, xyz: Point) {
    const count = geometry.attributes.position.count;
    const values = new Float32Array(3 * count);
    for (let i = 0; i < count; i++) values.set(xyz, 3 * i);
    geometry.setAttribute(key, new THREE.BufferAttribute(values, 3));
  }
  fill('lamp', source.center);
  fill('axis', source.axis.toArray());
  fill('optics', [distance, source.radius, source.bank === 'amber' ? 0 : source.bank === 'ice' ? 1 : 2]);
  return geometry;
}

export function practicals(root: THREE.Group, lamps: Lens[]) {
  const uniforms = { levels: { value: new THREE.Vector3() }, seconds: { value: 0 } };
  const faces: THREE.BufferGeometry[] = [],
    halos: THREE.BufferGeometry[] = [];
  const beams: THREE.BufferGeometry[] = [],
    pools: THREE.BufferGeometry[] = [];
  for (const source of lamps) {
    const { center, axis, radius, target } = source;
    const card = new THREE.CircleGeometry(radius, 24);
    card.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), axis));
    faces.push(part(card.translate(...center), source));
    const span = target ? 2.03 : 1.36;
    halos.push(part(new THREE.PlaneGeometry(span, span), source));
    if (!target) continue;
    const length = v(center).distanceTo(v(target));
    const cone = new THREE.CylinderGeometry(radius, 0.8, length, 22, 1, true).translate(0, -length / 2, 0);
    cone.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), axis));
    beams.push(part(cone.translate(...center), source, length));
    const patch = new THREE.PlaneGeometry(2.65, 2.65 / Math.abs(axis.y)).rotateX(-Math.PI / 2);
    patch.rotateY(Math.atan2(axis.x, axis.z));
    if (Math.abs(target[0]) < 1.4) {
      const lift = stageY / axis.y;
      pools.push(
        part(patch.clone().translate(target[0] - axis.x * lift, 0.001, target[2] - axis.z * lift), source),
      );
    }
    pools.push(part(patch.translate(target[0], stageY + 0.001, target[2]), source));
  }
  function layer(name: string, parts: THREE.BufferGeometry[], shader: string, order: number) {
    const material = new THREE.ShaderMaterial({
      vertexShader: shader === halo ? billboard : attributes,
      fragmentShader: shader,
      uniforms,
      side: shader === haze ? THREE.BackSide : THREE.FrontSide,
      transparent: order !== 0,
      depthWrite: order === 0,
      toneMapped: false,
      blending: order ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    const mesh = new THREE.Mesh(mergeGeometries(parts), material);
    mesh.name = name;
    mesh.renderOrder = order;
    // The halo geometry holds offsets before the camera-facing transform.
    if (shader === halo) mesh.frustumCulled = false;
    root.add(mesh);
    parts.forEach(p => p.dispose());
  }
  layer('Fresnel lenses', faces, lens, 0);
  layer('Light pools', pools, pool, 1);
  layer('Haze', beams, haze, 4);
  layer('Lamp diffusion', halos, halo, 5);
  return uniforms;
}

export function grounding(root: THREE.Group, players: readonly Placement[]) {
  const parts: THREE.BufferGeometry[] = [];
  const patch = (x: number, z: number, y: number, width: number, depth: number) => {
    parts.push(new THREE.PlaneGeometry(width, depth).rotateX(-Math.PI / 2).translate(x, y + 0.0015, z));
  };
  for (const { x, z } of players) patch(x, z, stageY, 1.47, 0.85);
  patch(0, 0.3, 0, 2.82, 2.32);
  for (const side of [-1, 1]) {
    patch(side * 1.82, 3.77, stageY, 1.62, 1.15);
    patch(side * 3.88, 3.74, stageY, 1.62, 1.15);
    patch(side * 4.34, 0.04, stageY, 1.8, 1.4);
  }
  const mesh = new THREE.Mesh(
    mergeGeometries(parts),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: `
      varying vec2 p;
      void main() {
        p = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
      fragmentShader: `
      varying vec2 p;
      void main() { gl_FragColor = vec4(.008, .012, .027, .69 * exp(-3.8 * dot(p,p))); }
    `,
    }),
  );
  parts.forEach(p => p.dispose());
  mesh.name = 'Contact shade';
  mesh.renderOrder = 2;
  root.add(mesh);
}
