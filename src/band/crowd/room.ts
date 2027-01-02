import * as THREE from 'three';
import { Batch, grain, rgbMap, stageY } from '../venue/shapes.ts';
export const floorY = stageY - 0.725;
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
  walls.box([0, 1.97, 15.59], [12.65, 6, 0.18], 0x161622);
  for (let k = -19; k <= 19; k++)
    walls.box([k * 0.32, 1.32, 15.46], [0.29, 4.46, 0.08], k % 4 === 0 ? 0x282537 : 0x222331);
  walls.box([0, 2.78, 15.28], [12.44, 0.19, 0.37], 0x343344);
  for (let k = -3; k <= 3; k++) {
    walls.box([k * 1.69, 2.18, 15.2], [0.46, 0.25, 0.35], 0x242638);
    for (const x of [-0.11, 0, 0.11]) {
      lamps.box([k * 1.69 + x, 2.14, 15.005], [0.084, 0.066, 0.035], k % 2 ? 0xffac72 : 0x8bcbe5);
    }
  }
  walls.finish(root, 'Acoustic lining', new THREE.MeshStandardMaterial({ vertexColors: true }));
  lamps.finish(root, 'House lights', new THREE.MeshBasicMaterial({ vertexColors: true }));
}

function floor() {
  const random = grain(280);
  const map = rgbMap(512, 384, (x, y) => {
    const u = (x - 256) / 256,
      v = y / 384;
    const pool = (s: number) => Math.exp(-6 * (u - s * 0.38) ** 2 - 15 * (v - 0.15) ** 2);
    const amber = pool(1),
      blue = pool(-1);
    const wear = Math.sin(x * 0.31 + y * 0.08) * Math.cos(y * 0.17 + x * 0.013) * 2;
    const spot = 20 * Math.exp(-5 * u * u - 17 * (v - 0.32) ** 2);
    const base = 21 + 9 * random() + 9 * (amber + blue) + spot + wear - (x % 64 === 0 || y % 64 === 0 ? 5 : 0);
    return [base + 16 * amber, base + 3 + 12 * blue, base + 10 + 23 * blue];
  });
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(16, 12),
    new THREE.MeshStandardMaterial({ map, roughness: 0.71 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, floorY, 10.18);
  return ground;
}

// Draw fast, soft shadows under the actual animated skeleton in one call.
// The Y scale of each flat decal encodes opacity. Diffuse light over the
// pit throws a longer shadow behind a moving torso than beneath a boot.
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
    count * 9,
  );
  shadows.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  shadows.frustumCulled = false;
  const m = new THREE.Matrix4(),
    point = new THREE.Vector3(),
    size = new THREE.Vector3();
  function put(index: number, matrix: THREE.Matrix4) {
    point.set(0, -0.095, 0.058).applyMatrix4(matrix);
    const above = Math.max(0, point.y - floorY);
    const axis = matrix.elements;
    m.makeRotationY(Math.atan2(axis[8], axis[10]));
    m.scale(size.set(0.74 + above, Math.exp(-5.5 * above), 1.02 + above));
    m.setPosition(point.x, floorY + 0.002, point.z);
    shadows.setMatrixAt(index, m);
  }
  const a = new THREE.Vector3(),
    b = new THREE.Vector3();
  const segments: [string, string, number, number][] = [
    ['Hips', 'Head', 0.68, 0.54],
    ['Hips', 'LeftLowerLeg', 0.42, 0.39],
    ['Hips', 'RightLowerLeg', 0.42, 0.39],
    ['LeftLowerLeg', 'LeftFoot', 0.32, 0.45],
    ['RightLowerLeg', 'RightFoot', 0.32, 0.45],
    ['LeftUpperArm', 'LeftHand', 0.31, 0.24],
    ['RightUpperArm', 'RightHand', 0.31, 0.24],
  ];
  function body(id: number, matrix: THREE.Matrix4, bones: Record<string, THREE.Bone>) {
    let slot = 2 * count + id * segments.length;
    function project(p: THREE.Vector3, name: string) {
      p.setFromMatrixPosition(bones[name].matrixWorld).applyMatrix4(matrix);
      const h = p.y - floorY;
      p.x += h * (0.16 + 0.038 * p.x);
      p.z += h * 0.47;
    }
    for (const [from, to, width, alpha] of segments) {
      project(a, from);
      project(b, to);
      const x = a.x - b.x,
        z = a.z - b.z;
      m.makeRotationY(Math.atan2(x, z));
      m.scale(size.set(width, alpha, Math.sqrt(x * x + z * z) + width));
      m.setPosition((a.x + b.x) * 0.5, floorY + 0.001, (a.z + b.z) * 0.5);
      shadows.setMatrixAt(slot++, m);
    }
  }
  return { shadows, put, body };
}

export function house(root: THREE.Group, count: number) {
  wings(root);
  const deck = floor();
  const { shadows, put, body } = soleShadows(count);
  root.add(deck, shadows);
  const overhead = new THREE.PointLight(0xff994e, 16, 7);
  overhead.position.set(-1.79, 2.98, 7.81);
  const follow = new THREE.PointLight(0x55c4ff, 15, 7.5);
  follow.position.set(2.14, 2.76, 8.43);
  root.add(overhead, follow);
  return {
    put,
    body,
    update(t: number, level: number, accent: number) {
      overhead.intensity = 10 + level * 27 + accent * 2;
      overhead.position.x = -1.94 + 0.62 * Math.sin(t * 0.72);
      follow.intensity = 10 + level * 25 + 4 * Math.sin(t * 1.86);
      follow.position.z = 8.57 + 0.66 * Math.sin(t * 0.83);
      shadows.instanceMatrix.needsUpdate = true;
    },
  };
}
