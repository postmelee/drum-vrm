import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { Batch, grain, rgbMap, stageY } from './venue/shapes';

type Dancer = Pick<GLTF, 'scene' | 'animations'>;
const floorY = stageY - 0.725;

// The deck lip is at z=4.20. Leave over a metre on each side of a kick
// and put the smaller planted motions on the perimeter of the open pit.
export function audienceLayout() {
  const random = grain(371);
  const places: [number, number, string, number, number][] = [
    [-2.42, 5.57, 'NY_TwoStep', 0, 0.19],
    [0, 5.54, 'FL_Mosh', 1, -0.36],
    [2.43, 5.69, 'FL_Stomp', 0, 0.12],
    [-2.67, 7.98, 'NY_Stomp', 1, -0.44],
    [-0.24, 7.81, 'FL_TwoStep', 0, 0.48],
    [2.09, 7.96, 'NY_Mosh', 1, -0.24],
  ];
  for (const side of [-1, 1]) {
    for (const [x, z] of [
      [4, 5.01],
      [5.18, 5.09],
      [4.23, 6.07],
      [4.93, 6.95],
      [4.5, 7.96],
      [4.33, 9.04],
      [4.11, 10.04],
      [2.96, 10.48],
      [1.8, 9.84],
      [0.54, 10.05],
    ]) {
      places.push([
        x * side + 0.12 * (random() - 0.5),
        z + 0.15 * (random() - 0.5),
        'Pulse',
        Number(random() < 0.5),
        (random() - 0.5) * 0.56,
      ]);
    }
  }
  return places.map(([x, z, clip, model, turn], index) => ({
    x,
    z,
    clip,
    model,
    yaw: Math.PI + Math.atan2(0.66 * x, z - 1.5) + turn,
    scale: 0.9 + random() * 0.14,
    // Mostly on the beat, with different starting feet and reaction delays.
    phase: ((index * 3) % 4) + (random() - 0.5) * (clip === 'Pulse' ? 0.69 : 0.21),
    beats: clip.endsWith('Mosh') ? 8 : 4,
    mirror: clip === 'Pulse' && [1, 2, 5, 7].includes(index % 8),
    response: clip === 'Pulse' ? [1, 0, 2, 1, 3, 0, 1][index % 7] : 0,
  }));
}

// Blend just the arm tracks of the four-beat cheering loop. Reflect the
// opposite arm around the sagittal plane, keeping the rest of the body
// and the source keyframes intact. The envelope closes at both loop ends.
function reaction(clip: THREE.AnimationClip, style: number) {
  if (style === 0) return clip;
  const arm = style === 3 ? 'Left' : 'Right';
  const other = arm === 'Left' ? 'Right' : 'Left';
  const a = new THREE.Quaternion(),
    b = new THREE.Quaternion();
  const tracks = clip.tracks.map(track => {
    if (!track.name.startsWith(arm) || !/(Shoulder|UpperArm|LowerArm|Hand)\.quaternion$/.test(track.name)) return track;
    const peer = clip.tracks.find(t => t.name === other + track.name.slice(arm.length));
    if (!peer || peer.times.length !== track.times.length) return track;
    const result = track.clone();
    for (let i = 0; i < track.times.length; i++) {
      const turn = (2 * Math.PI * track.times[i]) / clip.duration;
      const wave = 0.5 - 0.5 * Math.cos(turn);
      const blend = style === 1 ? 0.95 - 0.14 * wave : style === 2 ? 0.14 + 0.7 * wave : 0.88 * wave;
      a.fromArray(track.values, 4 * i);
      b.fromArray(peer.values, 4 * i);
      b.y *= -1;
      b.z *= -1;
      a.slerp(b, blend)
        .normalize()
        .toArray(result.values, 4 * i);
    }
    return result;
  });
  return new THREE.AnimationClip(clip.name, clip.duration, tracks);
}

const cloth = ['shirt', 'pants', 'cap'] as const;
const bases = [
  [0x34333b, 0xae8c65, 0xede2cd],
  [0x243448, 0x537291, 0x232434],
];
const colors = [
  [0x353746, 0x733f32, 0x203743, 0x696559, 0x422c39, 0x52495b, 0x2e4944],
  [0xac926e, 0x405263, 0x575a50, 0x374455, 0x675246],
  [0xd9c8b1, 0x33364b, 0x512f2c, 0x3e524c],
];

// Only the marked cloth ranges change color. Reuse skin weights, positions,
// normals and index buffers across all the instances of a given build.
function dress(mesh: THREE.SkinnedMesh, model: number, id: number) {
  const original = mesh.geometry;
  const ranges = mesh.userData.wardrobe;
  if (!ranges || !original.attributes.color) return;
  const color = original.attributes.color.clone();
  for (const [i, part] of cloth.entries()) {
    const tint = new THREE.Color(colors[i][(id + i) % colors[i].length]);
    const base = new THREE.Color(bases[model][i]);
    for (const [start, length] of ranges[part]) {
      for (let j = start; j < start + length; j++) {
        color.setXYZ(
          j,
          Math.min(1, (color.getX(j) * tint.r) / base.r),
          Math.min(1, (color.getY(j) * tint.g) / base.g),
          Math.min(1, (color.getZ(j) * tint.b) / base.b),
        );
      }
    }
  }
  const geometry = new THREE.BufferGeometry().setIndex(original.index);
  for (const [key, value] of Object.entries(original.attributes)) geometry.setAttribute(key, value);
  geometry.setAttribute('color', color);
  geometry.groups = original.groups;
  mesh.geometry = geometry;
}

function wings(root: THREE.Group) {
  const walls = new Batch(),
    lamps = new Batch();
  for (const side of [-1, 1]) {
    const x = 6.3 * side;
    // Continue the stage returns past its front edge, into the pit.
    walls.box([6.04 * side, 1.51, 4.29], [0.55, 5.04, 0.15], 0x20222b);
    walls.box([x, 1.52, 10.16], [0.22, 5.1, 12], 0x1b1c28);
    for (let i = 0; i < 24; i++) {
      const z = 4.63 + i * 0.48;
      walls.box([x - side * 0.11, 1.97, z], [0.065, 4.12, 0.43], 0x282938);
      if (i % 5 === 1) {
        walls.box([x - side * 0.18, 1.44, z], [0.14, 0.69, 0.17], 0x42414b);
        lamps.box([x - side * 0.26, 1.44, z], [0.026, 0.53, 0.066], 0xffc68f);
      }
    }
    walls.box([x - side * 0.17, -0.075, 10.2], [0.12, 0.06, 11.7], 0x715f52);
    const wash = new THREE.PointLight(side < 0 ? 0x68bef8 : 0xffae77, 12, 4.9);
    wash.position.set(3.25 * side, 1.84, 4.43);
    root.add(wash);
  }
  walls.finish(root, 'Acoustic lining', new THREE.MeshStandardMaterial({ vertexColors: true }));
  lamps.finish(root, 'House lights', new THREE.MeshBasicMaterial({ vertexColors: true }));
}

function floor() {
  const random = grain(280);
  const map = rgbMap(512, 384, (x, y) => {
    const u = (x - 256) / 256,
      v = (384 - y) / 384;
    const pool = (s: number) => Math.exp(-6 * (u - s * 0.38) ** 2 - 15 * (v - 0.15) ** 2);
    const amber = pool(1),
      blue = pool(-1);
    const base = 22 + 7 * random() + 8 * (amber + blue) - (x % 64 === 0 || y % 64 === 0 ? 6 : 0);
    return [base + 16 * amber, base + 3 + 12 * blue, base + 10 + 23 * blue];
  });
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(16, 12),
    new THREE.MeshStandardMaterial({ map, roughness: 0.88 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, floorY, 10.18);
  return ground;
}

// One draw for every shoe. Encode contact strength in the unused Y scale of
// a flat decal, so lifted feet fade independently without another shadow map.
function soleShadows(count: number) {
  const shadows = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: `
        varying vec2 offset;
        varying float strength;
        void main() {
          offset = uv * 2.0 - 1.0;
          strength = instanceMatrix[1][1];
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        varying vec2 offset;
        varying float strength;
        void main() {
          float q = dot(offset, offset);
          float edge = 1.0 - smoothstep(0.15, 1.0, q);
          gl_FragColor = vec4(.002, .004, .008, strength * edge * (.22 + .72 * exp(-8.0 * q)));
        }`,
    }),
    count,
  );
  shadows.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  shadows.frustumCulled = false;
  const m = new THREE.Matrix4(),
    point = new THREE.Vector3(),
    size = new THREE.Vector3();
  function put(index: number, foot: THREE.Object3D) {
    foot.updateWorldMatrix(true, false);
    point.set(0, -0.095, 0.058).applyMatrix4(foot.matrixWorld);
    const above = Math.max(0, point.y - floorY);
    const axis = foot.matrixWorld.elements;
    m.makeRotationY(Math.atan2(axis[8], axis[10]));
    m.scale(size.set(0.74 + above, Math.exp(-5.5 * above), 1.02 + above));
    m.setPosition(point.x, floorY + 0.002, point.z);
    shadows.setMatrixAt(index, m);
  }
  return { shadows, put };
}

export function createAudience(scene: THREE.Scene, assets: [Dancer, Dancer]) {
  const root = new THREE.Group();
  root.name = 'Audience';
  const originalFog = scene.fog;
  const distantFog = originalFog instanceof THREE.Fog ? new THREE.Fog(originalFog.color, 8.2, 29) : originalFog;
  const places = audienceLayout();
  const { shadows, put } = soleShadows(places.length * 2);
  root.add(floor(), shadows);
  wings(root);
  const people = places.map(({ x, z, model, scale, yaw, clip, phase, beats, mirror, response }, i) => {
    const asset = assets[model];
    const motion = asset.animations.find(a => a.name === clip);
    if (!motion || !(motion.duration > 0)) throw Error('Missing audience motion ' + clip);
    const body = clone(asset.scene);
    const left = body.getObjectByName('LeftFoot'),
      right = body.getObjectByName('RightFoot');
    if (!left || !right) throw Error('Expected audience foot bones.');
    body.traverse(node => {
      if (!(node instanceof THREE.SkinnedMesh)) return;
      dress(node, model, i);
      // Conservative clip envelope. A sphere measured on the first frame
      // can otherwise cull a later overhead arm or an extended leg.
      node.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.95);
    });
    const placement = new THREE.Group();
    placement.scale.set(mirror ? -scale : scale, scale, scale);
    placement.position.set(x, floorY, z);
    placement.rotation.y = yaw;
    placement.add(body);
    root.add(placement);
    const mixer = new THREE.AnimationMixer(body);
    mixer.clipAction(reaction(motion, response)).play();
    return (beat: number) => {
      const speed = response === 1 ? 0.5 : 1;
      const fraction = THREE.MathUtils.euclideanModulo(beat * speed + phase, beats) / beats;
      mixer.setTime(fraction * motion.duration);
      put(i * 2, left);
      put(i * 2 + 1, right);
    };
  });
  let visited = NaN;
  return (beat: number, visible: boolean, distant = false) => {
    scene.fog = visible && distant ? distantFog : originalFog;
    // Detach on close shots so even scene matrix updates skip the skeletons.
    if (!visible) {
      root.removeFromParent();
      return;
    }
    if (!root.parent) scene.add(root);
    if (visited === beat) return;
    for (const apply of people) apply(beat);
    shadows.instanceMatrix.needsUpdate = true;
    visited = beat;
  };
}

export async function loadAudience(scene: THREE.Scene, cap: ArrayBuffer, beanie: ArrayBuffer) {
  // The two generated GLBs contain their own buffers, without textures or URLs.
  const loader = new GLTFLoader(
    new THREE.LoadingManager().setURLModifier(() => {
      throw Error('Use self-contained audience models.');
    }),
  );
  const assets = await Promise.all([loader.parseAsync(cap, ''), loader.parseAsync(beanie, '')]);
  return createAudience(scene, assets);
}
