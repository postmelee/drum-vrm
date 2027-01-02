import * as THREE from 'three';

/** Parallel-transported rings over one or more centre lines. Topology and GPU
 * buffers stay fixed during playback. Re-initialize the frame on each write. */
export function wireMesh(count: number, rings: number, sides: number, material: THREE.Material) {
  const geometry = new THREE.BufferGeometry();
  const make = () =>
    new THREE.BufferAttribute(new Float32Array(count * rings * sides * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const positions = make(),
    normals = make();
  geometry.setAttribute('position', positions);
  geometry.setAttribute('normal', normals);
  const indices = [];
  for (let wire = 0; wire < count; wire++)
    for (let i = 0; i < rings - 1; i++) {
      const base = (wire * rings + i) * sides;
      for (let j = 0; j < sides; j++) {
        const a = base + j,
          b = base + ((j + 1) % sides);
        indices.push(a, b, a + sides, b, b + sides, a + sides);
      }
    }
  geometry.setIndex(indices);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  const normal = new THREE.Vector3(),
    side = new THREE.Vector3(),
    axis = new THREE.Vector3();
  const angles = Array.from({ length: sides }, (_, i) => (2 * Math.PI * i) / sides);
  const cos = angles.map(Math.cos),
    sin = angles.map(Math.sin);
  function write(wire: number, line: readonly THREE.Vector3[], radius: number) {
    let k = wire * rings * sides;
    normal.set(0, 0, 1);
    for (let i = 0; i < rings; i++) {
      const point = line[i];
      axis.subVectors(line[Math.min(i + 1, rings - 1)], line[Math.max(i - 1, 0)]).normalize();
      if (Math.abs(axis.dot(normal)) > 0.999) {
        if (Math.abs(axis.x) < 0.8) normal.set(1, 0, 0);
        else normal.set(0, 1, 0);
      }
      side.crossVectors(axis, normal).normalize();
      normal.crossVectors(side, axis);
      for (let j = 0; j < sides; j++, k++) {
        const x = cos[j] * normal.x + sin[j] * side.x;
        const y = cos[j] * normal.y + sin[j] * side.y;
        const z = cos[j] * normal.z + sin[j] * side.z;
        positions.setXYZ(k, point.x + radius * x, point.y + radius * y, point.z + radius * z);
        normals.setXYZ(k, x, y, z);
      }
    }
    positions.needsUpdate = normals.needsUpdate = true;
  }
  return { mesh, write };
}
