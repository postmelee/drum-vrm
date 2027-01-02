import * as THREE from 'three';

const { cos, sin, PI } = Math;
const vec = p => new THREE.Vector3(...p);

// Author every section in millimetres in the same bind space. Ring order
// runs from the front round the left side, with contours stacked upwards.
export function workshop(bones) {
  const xyz = [],
    rgb = [],
    joints = [],
    weights = [],
    indices = [];
  const names = Object.keys(bones);
  const wardrobe = { shirt: [], pants: [], cap: [] };
  const count = () => xyz.length / 3;
  function fabric(region, draw) {
    const start = count();
    draw();
    wardrobe[region].push([start, count() - start]);
  }
  function vertex(p, color, rig, shade = 1) {
    const c = new THREE.Color(color);
    const binding = typeof rig === 'function' ? rig(...p) : rig;
    const w = typeof binding === 'string' ? { [binding]: 1 } : binding;
    const amounts = Object.entries(w).filter(([, v]) => v > 0);
    if (amounts.length < 1 || amounts.length > 4) throw Error('Invalid bone count');
    const sum = amounts.reduce((s, [, v]) => s + v, 0);
    for (const [bone, value] of amounts) {
      const id = names.indexOf(bone);
      if (id < 0) throw Error('Missing audience joint ' + bone);
      joints.push(id);
      weights.push(value / sum);
    }
    for (let i = amounts.length; i < 4; i++) {
      joints.push(0);
      weights.push(0);
    }
    xyz.push(...p.map(v => v / 1000));
    rgb.push(...c.toArray().map(v => Math.min(1, shade * v)));
    return count() - 1;
  }
  function triangle(a, b, c, invert = false) {
    if (invert) indices.push(a, c, b);
    else indices.push(a, b, c);
  }
  function grid(section, n, rows, flip, cap) {
    const base = count();
    for (let i = 0; i < rows; i++) {
      for (let k = 0; k < n; k++) {
        section(i, k, (2 * PI * k) / n);
        if (!i) continue;
        const a = base + n * i + k,
          b = base + n * i + ((k + 1) % n);
        triangle(a - n, b - n, b, flip);
        triangle(a - n, b, a, flip);
      }
    }
    if (cap) {
      const end = base + n * (rows - 1);
      for (let k = 1; k < n - 1; k++) {
        triangle(base, base + k + 1, base + k, flip);
        triangle(end, end + k, end + k + 1, flip);
      }
    }
  }
  const keep = (x, y, z) => [x, y, z];
  // Sections are [height, lateral radius, depth radius, z, x, brightness].
  function loft(rows, color, rig, { n = 12, map = keep, flip = false, cap = true } = {}) {
    grid(
      (i, k, a) => {
        const [y, width, depth, z = 0, x = 0, shade = 1] = rows[i];
        vertex(map(x + width * sin(a), y, z + depth * cos(a), a, i), color, rig, shade);
      },
      n,
      rows.length,
      flip,
      cap,
    );
  }
  function oval([cx, cy, cz], [w, h, d], color, rig, n = 8, steps = 5) {
    const rows = Array.from({ length: steps + 1 }, (_, i) => {
      const v = PI * (i / steps - 0.5),
        f = Math.max(0.08, cos(v));
      return [cy + h * sin(v), w * f, d * f, cz, cx];
    });
    loft(rows, color, rig, { n });
  }
  // Carry an orthogonal frame around the bends of each narrow trim or digit.
  function cord(points, radius, color, rig, n = 5) {
    const path = points.map(vec);
    let right;
    grid(
      (i, k, angle) => {
        const c = path[i],
          r = Array.isArray(radius) ? radius[i] : radius;
        const dir = path[Math.min(i + 1, path.length - 1)]
          .clone()
          .sub(path[Math.max(0, i - 1)])
          .normalize();
        right ??= Math.abs(dir.z) < 0.85 ? vec([0, 0, 1]) : vec([0, 1, 0]);
        const front = right.clone().cross(dir).normalize();
        right = dir.clone().cross(front);
        const p = c
          .clone()
          .addScaledVector(right, r * sin(angle))
          .addScaledVector(front, r * cos(angle));
        vertex(p.toArray(), color, rig);
      },
      n,
      path.length,
      false,
      true,
    );
  }
  function attach(root, name) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4));
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(joints, 4));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const mesh = new THREE.SkinnedMesh(
      geo,
      new THREE.MeshStandardMaterial({
        name: 'Garment',
        vertexColors: true,
        roughness: 0.85,
        metalness: 0,
      }),
    );
    mesh.name = name;
    mesh.userData.wardrobe = wardrobe;
    root.add(mesh);
    root.updateMatrixWorld(true);
    mesh.bind(new THREE.Skeleton(Object.values(bones)));
    return mesh;
  }
  return { count, vertex, triangle, loft, oval, cord, fabric, attach };
}

// Smoothly transfer influence across a seam while preserving rigid patches.
export function blend(a, b, t) {
  const x = Math.min(1, Math.max(0, t));
  const u = x * x * (3 - 2 * x);
  return { [a]: 1 - u, [b]: u };
}
