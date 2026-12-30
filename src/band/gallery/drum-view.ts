import * as T from 'three';
import type { KitGeometry } from '../../types';

const point = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const center = (obj: T.Object3D) => new T.Box3().setFromObject(obj, true).getCenter(point());

// The shell sets share measured mount positions. Offsets from the kit
// centre compensate for the nearer tripod feet in the 31° perspective view.
export function drumView(root: T.Group, i: number) {
  root.updateWorldMatrix(true, true);
  const piece = (id: string) => center(root.getObjectByName(id)!);
  if (i === 1)
    return {
      dir: point(0.24, 0.23, 1),
      target: piece('tomHigh').lerp(piece('tomMid'), 0.5),
      width: 0.92,
      height: 0.51,
    };
  if (i === 2)
    return {
      dir: point(0.74, 0.29, 1),
      target: piece('kick').add(point(0, -0.03, 0)),
      width: 0.92,
      height: 0.8,
    };
  if (i === 5 || i === 7) {
    const below = i === 7;
    return {
      dir: below ? point(0.53, -0.86, -1) : point(0.34, 0.55, -1),
      target: piece('snare').add(point(0, below ? -0.036 : 0.007, 0)),
      width: 0.51,
      height: below ? 0.36 : 0.405,
    };
  }
  if (i === 6)
    return {
      dir: point(-0.28, 1, -0.96),
      target: piece('crash').add(point(0, -0.035, 0)),
      width: 0.54,
      height: 0.43,
    };
  if (i === 8)
    return {
      dir: point(0.46, 0.38, -1),
      target: piece('contactSurface').add(point(0, 0.085, 0.06)),
      width: 0.68,
      height: 0.49,
    };
  const target = center(root);
  if (i === 3)
    return {
      dir: point(0, 1, -0.065),
      target: target.add(point(-0.014, 0.006, 0.086)),
      width: 2.46,
      height: 1.28,
    };
  if (i === 4)
    return {
      dir: point(-0.13, 1, -1),
      target: target.add(point(-0.042, -0.041, -0.036)),
      width: 2.37,
      height: 1.91,
    };
  return {
    dir: point(-0.26, 0.51, 1),
    target: target.add(point(-0.056, -0.137, 0.055)),
    width: 2.39,
    height: 1.87,
  };
}

// A thin occlusion layer under the actual rubber feet, braces and pedal
// bases anchors the sparse metalwork even when the key light is behind it.
// Accumulate soft elliptical footprints once per selection, outside the GLB.
export function drumFloor(scene: T.Scene) {
  const n = 128;
  const ink = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const u = ((i + 0.5) * 2) / n - 1,
        v = ((j + 0.5) * 2) / n - 1;
      ink[4 * (n * j + i) + 3] = Math.round(255 * Math.max(0, 1 - u * u - v * v) ** 3);
    }
  const map = new T.DataTexture(ink, n, n);
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  const contact = new T.Mesh(
    new T.BufferGeometry(),
    new T.MeshBasicMaterial({
      vertexColors: true,
      map,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  const key = new T.Mesh(
    new T.PlaneGeometry(12, 12),
    new T.ShadowMaterial({ opacity: 0.11, depthWrite: false }),
  );
  key.receiveShadow = true;
  const floor = new T.Group();
  floor.add(contact, key);
  floor.rotation.x = -Math.PI / 2;
  floor.visible = false;
  scene.add(floor);

  return (root: T.Group | null) => {
    floor.visible = !!root;
    if (!root) return;
    root.updateWorldMatrix(true, true);
    const bounds = new T.Box3().setFromObject(root, true);
    bounds.getCenter(floor.position);
    floor.position.y = bounds.min.y - 0.001;
    // Batch every lobe in one draw using the same radial alpha profile.
    const positions: number[] = [],
      colors: number[] = [],
      uv: number[] = [],
      indices: number[] = [];
    function shade(p: T.Vector3, rx: number, rz: number, opacity: number, angle = 0) {
      const x = p.x - floor.position.x,
        y = floor.position.z - p.z;
      const s = Math.sin(angle),
        c = Math.cos(angle),
        k = positions.length / 3;
      for (const [u, v] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ]) {
        positions.push(x + c * rx * u + s * rz * v, y - s * rx * u + c * rz * v, 0);
        uv.push(0.5 + 0.5 * u, 0.5 + 0.5 * v);
        colors.push(0, 0, 0, opacity);
      }
      indices.push(k, k + 1, k + 2, k, k + 2, k + 3);
    }
    shade(floor.position, 1.79, 1.15, 0.29);
    const kick = center(root.getObjectByName('kick')!);
    shade(kick, 0.51, 0.48, 0.45);
    shade(kick, 0.25, 0.36, 0.68);
    for (const side of [-1, 1]) shade(kick.clone().add(point(0, 0, side * 0.16)), 0.145, 0.077, 0.52);
    shade(center(root.getObjectByName('tomLow')!), 0.61, 0.61, 0.22);

    const hardware = root.getObjectByName('SharedKitHardware')!;
    const layout = hardware.userData.geometry as KitGeometry;
    const world = (p: number[]) => point().fromArray(p).applyMatrix4(hardware.matrixWorld);
    for (const { role, start, end, radius: r } of layout.supports) {
      const a = world(start),
        b = world(end);
      if (Math.min(a.y, b.y) > floor.position.y + 0.09) continue;
      const angle = Math.atan2(b.z - a.z, b.x - a.x);
      if (role === 'rubberFoot') {
        const middle = a.lerp(b, 0.5);
        shade(middle, 6 * r, 5 * r, 0.36, angle);
        shade(middle, 2.5 * r, 1.9 * r, 0.86, angle);
      } else if (role === 'tripodLeg' || role === 'tripodBrace') {
        const span = Math.hypot(b.x - a.x, b.z - a.z);
        shade(a.lerp(b, 0.55), 0.86 * span, 0.082, 0.17, angle);
      } else if (role === 'tubeLower' || role === 'rod') {
        const base = a.y < b.y ? a : b;
        shade(base, 5 * r, 5 * r, 0.28);
        shade(base, 2.6 * r, 2.6 * r, 0.44);
      }
    }
    for (const pedal of layout.pedals) {
      if (pedal.kind !== 'base') continue;
      const p = world(pedal.center);
      const dir = point(1);
      if (pedal.rotation) dir.applyQuaternion(new T.Quaternion().fromArray(pedal.rotation));
      dir.transformDirection(hardware.matrixWorld);
      const angle = Math.atan2(dir.z, dir.x);
      const [x, , z] = pedal.halfExtents;
      shade(p, 3 * x, 2.4 * z, 0.53, angle);
      shade(p, 2 * x, 1.7 * z, 0.86, angle);
    }
    contact.geometry.dispose();
    contact.geometry = new T.BufferGeometry();
    contact.geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    contact.geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 4));
    contact.geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    contact.geometry.setIndex(indices);
  };
}
