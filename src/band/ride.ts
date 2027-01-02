import * as THREE from 'three';

/**
 * Innerscene's bronze plate is a horizontal lathe in the library frame.
 * Its fine decorative grooves are separate meshes. Recover the upper skin
 * from the concentric rings of the plate, keeping the lower skin out of the
 * playable profile. The spindle is the continuation of the crown over the
 * mounting hole. A ring with fewer than eight occupied octants, a rising
 * bow or an ambiguous shell falls back to ordinary library measurement.
 */
function crossSection(mesh: THREE.Mesh) {
  const vertices = mesh.geometry.getAttribute('position');
  if (!(vertices instanceof THREE.BufferAttribute) || vertices.itemSize !== 3) return;
  const bounds = new THREE.Box3().setFromBufferAttribute(vertices);
  const crown = bounds.getCenter(new THREE.Vector3());
  crown.y = bounds.max.y;
  const rings = new Map<number, { height: number; sectors: number }>();
  for (let i = 0; i < vertices.count; i++) {
    const x = vertices.getX(i) - crown.x,
      z = vertices.getZ(i) - crown.z;
    const height = vertices.getY(i) - crown.y;
    // Ten micrometres absorbs the precision loss in baked GLB transforms.
    const radius = Math.round(Math.hypot(x, z) * 1e5) / 1e5;
    if (!Number.isFinite(height) || !Number.isFinite(radius) || radius <= 0) return;
    const band = rings.get(radius) ?? { height, sectors: 0 };
    band.height = Math.max(band.height, height);
    band.sectors |= 1 << (Math.floor((Math.atan2(z, x) * 4) / Math.PI) & 7);
    rings.set(radius, band);
    if (rings.size > 31) return; // Allow one more point for the spindle.
  }
  const points: [number, number][] = [[0, 0]];
  const slopes: number[] = [];
  for (const [r, band] of [...rings].sort(([a], [b]) => a - b)) {
    const [prev, y] = points.at(-1)!;
    if (band.sectors !== 255 || band.height > y + 0.00001) return;
    slopes.push((y - band.height) / (r - prev));
    points.push([r, band.height]);
  }
  // The bell ends where the descending shoulder flattens into the bow.
  // Locate the first segment below half peak grade after the steepest
  // section. This is a geometric estimate, not authored bell metadata.
  const peak = Math.max(...slopes);
  if (peak < 0.2 || slopes[0] > 0.01) return;
  const steepest = slopes.indexOf(peak);
  const knee = slopes.findIndex((s, i) => i > steepest && s < peak * 0.5);
  if (knee < 2 || knee >= points.length - 2) return;
  return { crown, points, bellRadius: points[knee][0] };
}

/**
 * Call once on the decoded, unplaced source before cloning for drawing or
 * planning. Rebase one mesh on its spindle without moving any triangles.
 * createMeasuredInstrumentBody already transports local radial metadata
 * through the rendered transform, including tilt and fitted radius.
 */
export function calibrateLibraryRide(ride: THREE.Group | undefined): boolean {
  if (ride?.name !== 'library/ride' || ride.userData.asset !== 'library') return false;
  const surfaces = ride.children.filter(
    (node): node is THREE.Mesh => node instanceof THREE.Mesh && node.userData.hitResponseRole === 'surface',
  );
  if (surfaces.some(mesh => mesh.userData.radialProfile !== undefined)) return false;
  const plates = surfaces.flatMap(mesh => {
    const section = crossSection(mesh);
    return section ? [{ mesh, ...section }] : [];
  });
  if (plates.length !== 1) return false;
  const { mesh, crown, points, bellRadius } = plates[0];
  mesh.geometry.translate(-crown.x, -crown.y, -crown.z);
  mesh.position.add(crown.multiply(mesh.scale).applyQuaternion(mesh.quaternion));
  mesh.updateMatrix();
  mesh.userData.radialProfile = points;
  mesh.userData.bellRadius = bellRadius;
  return true;
}
