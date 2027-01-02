import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { KitGeometry } from './types';

type Support = KitGeometry['supports'][number];
export interface HardwareMaterials { chrome: THREE.Material; dark: THREE.Material; rubber: THREE.Material; }
const up = new THREE.Vector3(0, 1, 0);

/** One 45° arc per straight run. Maximizing squared distance to the run
 * around each circular section gives bar² + bend² × tan²(angle / 2).
 * At 45° this is still below r², including vertices outside the bend plane. */
function bentArm(segment: Support, supports: readonly Support[], frame: THREE.Group, length: number) {
  const r = segment.radius, bend = r, bar = .90 * r;
  const run = new THREE.Vector3(...segment.end).sub(new THREE.Vector3(...segment.start));
  if (length <= bend) return;
  for (const other of supports) {
    if (other === segment || other.role !== 'tomArm' || other.pieceId !== segment.pieceId || other.radius !== r) continue;
    const atEnd = new THREE.Vector3(...segment.end).equals(new THREE.Vector3(...other.start));
    if (!atEnd && !new THREE.Vector3(...segment.start).equals(new THREE.Vector3(...other.end))) continue;
    const turn = new THREE.Vector3(...other.end).sub(new THREE.Vector3(...other.start));
    if (turn.length() <= bend || Math.abs(run.dot(turn)) > 1e-8 * length * turn.length()) continue;
    const sign = atEnd ? 1 : -1;
    const x = turn.normalize().multiplyScalar(-sign).applyQuaternion(frame.quaternion.clone().invert());
    const y = up.clone().multiplyScalar(sign);
    const basis = new THREE.Matrix4().makeBasis(x, y, new THREE.Vector3().crossVectors(x, y));
    const center = y.clone().multiplyScalar(length / 2 - bend).addScaledVector(x, -bend);
    return [
      new THREE.CylinderGeometry(bar, bar, length - bend, 12).rotateY(Math.atan2(x.x, x.z)).translate(0, -sign * bend / 2, 0),
      new THREE.TorusGeometry(bend, bar, 12, 5, Math.PI / 4).applyMatrix4(basis.setPosition(center)),
    ];
  }
}

/** Mechanical details live inside the shared collision capsule. The endpoints
 * and role come from Rust; the renderer never routes or extends a support. */
export function createHardwarePart(segment: Support, materials: HardwareMaterials, geometry?: KitGeometry): THREE.Group {
  const root = new THREE.Group();
  const start = new THREE.Vector3(...segment.start), end = new THREE.Vector3(...segment.end);
  const delta = end.clone().sub(start), length = delta.length(), r = segment.radius;
  root.position.copy(start).add(end).multiplyScalar(.5);
  if (length > 1e-8) root.quaternion.setFromUnitVectors(up, delta.divideScalar(length));
  root.userData.segment = structuredClone(segment);
  root.userData.hardwareRole = segment.role ?? 'rod';
  root.userData.pieceId = segment.pieceId;
  root.userData.hitResponseRole = 'hardware';
  const geometries = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const add = (geometry: THREE.BufferGeometry, material = materials.chrome, position = new THREE.Vector3(), rotation = new THREE.Euler()) => {
    geometry.applyMatrix4(new THREE.Matrix4().compose(position, new THREE.Quaternion().setFromEuler(rotation), new THREE.Vector3(1, 1, 1)));
    const list = geometries.get(material) ?? []; list.push(geometry); geometries.set(material, list);
  };
  const tube = (radius: number, height: number, y = 0, material = materials.chrome) =>
    add(new THREE.CylinderGeometry(radius, radius, Math.max(height, .0001), 12), material, new THREE.Vector3(0, y, 0));
  const sphere = (radius: number, material = materials.chrome) => add(new THREE.SphereGeometry(radius, 12, 8), material);
  const role = segment.role ?? 'rod';
  const bodyLength = Math.max(length, r);
  // Place the bars side by side in the plane of the leg's transverse
  // hinge. The brace and its pins then rotate with the tripod phase.
  if (['tripodLeg', 'tripodBrace', 'suspensionBracket'].includes(role)) {
    const across = new THREE.Vector3().crossVectors(up, delta);
    if (across.lengthSq() > 1e-8) {
      across.applyQuaternion(root.quaternion.clone().invert());
      root.rotateY(Math.atan2(-across.z, across.x));
    }
  }
  // A cylindrical collar and a transverse wing screw make each actual
  // adjustment distinct. The screw fits inside the capsule's circular section.
  const clamp = (ball = false) => {
    if (ball) sphere(r * .76, materials.dark);
    else tube(r * .66, bodyLength);
    tube(r * .77, Math.min(r * .25, bodyLength * .2), -bodyLength * .35);
    tube(r * .77, Math.min(r * .25, bodyLength * .2), bodyLength * .35);
    add(new THREE.CylinderGeometry(r * .13, r * .13, r * 1.8, 10), materials.chrome, new THREE.Vector3(), new THREE.Euler(0, 0, Math.PI / 2));
    for (const sign of [-1, 1]) add(new THREE.BoxGeometry(r * .48, r * .16, r * .32), materials.chrome, new THREE.Vector3(sign * r * .60, 0, 0), new THREE.Euler(0, 0, sign * .18));
  };
  const kick = role === 'rod' && segment.pieceId === 'kick'
    ? geometry?.mechanisms?.find(m => m.kind === 'kick' && m.pieceId === segment.pieceId) : undefined;
  if (kick && length < 1e-8 && end.distanceTo(new THREE.Vector3(...kick.contact)) <= r + 1e-7) {
    // Turn the felt face toward the batter. The convex crown keeps the
    // original contact pole and stays inside the moving beater sphere.
    root.quaternion.setFromUnitVectors(up, new THREE.Vector3(...kick.normal).negate().normalize());
    const cap = [[0, -.84], [.49, -.84], [.72, -.57], [.79, -.32], [.79, .45],
      [.62, .74], [.4, .9], [.23, .97], [0, 1]];
    const felt = new THREE.MeshStandardMaterial({ color: 0xe7e0ce, roughness: .88 });
    add(new THREE.LatheGeometry(cap.map(([x, y]) => new THREE.Vector2(r * x, r * y)), 24), felt);
    tube(.83 * r, r * .5, -.21 * r, materials.dark);
    tube(.85 * r, .065 * r, -.42 * r);
    tube(.85 * r, .065 * r, -.01 * r);
  } else if (kick && length > 4 * r && end.y < start.y && end.y < 2 * r) {
    // Angled kick spur. Inset the extension and round the rubber tip
    // right up to the routed end cap, without extending the support.
    tube(.78 * r, length);
    tube(.95 * r, .52 * length, -.24 * length);
    tube(.995 * r, .4 * r, .045 * length, materials.dark);
    tube(.98 * r, .2 * r, length / 2 - 2.1 * r);
    add(new THREE.CapsuleGeometry(r, 1.8 * r, 6, 20), materials.rubber,
      new THREE.Vector3(0, length / 2 - .9 * r, 0));
  } else if (role === 'tomArm') {
    const curved = bentArm(segment, geometry?.supports ?? [], root, length);
    if (curved) curved.forEach(shape => add(shape));
    else tube(r * .94, length);
  } else if (role === 'tomClamp') {
    // Turn the locking screw away from the shell, including on floor legs.
    const center = geometry?.bodies.find(body => body.pieceId === segment.pieceId)?.center;
    if (center) {
      const outward = root.position.clone().sub(new THREE.Vector3(...center)).applyQuaternion(root.quaternion.clone().invert());
      root.rotateY(Math.atan2(outward.x, outward.z));
    }
    tube(r * .60, bodyLength);
    for (const sign of [-1, 1]) {
      tube(r * .72, bodyLength * .11, sign * bodyLength * .42);
      tube(r * .42, bodyLength * .09, sign * bodyLength * .51, materials.dark);
    }
    add(new THREE.CylinderGeometry(r * .15, r * .15, r * .52, 10), materials.chrome,
      new THREE.Vector3(0, 0, r * .65), new THREE.Euler(Math.PI / 2, 0, 0));
    for (const sign of [-1, 1]) add(new THREE.BoxGeometry(.44 * r, .25 * r, .12 * r), materials.chrome,
      new THREE.Vector3(sign * .21 * r, 0, .78 * r), new THREE.Euler(0, -sign * .10, 0));
  } else if (role === 'suspensionBracket') {
    // The routed attachment sits on the drum's radial axis. Orient the
    // gasket against the tilted shell, independently of the bridge slope.
    const center = geometry?.bodies.find(body => body.pieceId === segment.pieceId)?.center;
    const radial = center ? start.clone().sub(new THREE.Vector3(...center)).normalize()
      .applyQuaternion(root.quaternion.clone().invert()) : up.clone();
    const facing = new THREE.Quaternion().setFromUnitVectors(up, radial);
    const seat = new THREE.Vector3(0, -length / 2, 0);
    add(new THREE.CylinderGeometry(r * .70, r * .75, r * .30, 16).applyQuaternion(facing),
      materials.dark, seat.clone().addScaledVector(radial, r * .43));
    add(new THREE.CylinderGeometry(r * .55, r * .64, r * .18, 16).applyQuaternion(facing),
      materials.chrome, seat.clone().addScaledVector(radial, r * .64));
    for (const sign of [-1, 1]) add(new THREE.BoxGeometry(.27 * r, Math.max(length, .001), .68 * r),
      materials.chrome, new THREE.Vector3(sign * .32 * r, 0, 0));
  } else if (role === 'tomSocket' && length >= r) {
    // Flared seat on the bass shell, with a lock above the receiver.
    tube(.69 * r, bodyLength);
    // The socket can sit off the crown of a curved kick. Sink the gasket
    // below the downhill edge without increasing its collision radius.
    tube(.96 * r, Math.min(.85 * r, bodyLength * .30), -.35 * bodyLength, materials.dark);
    add(new THREE.CylinderGeometry(.70 * r, .94 * r, .54 * r, 16).translate(0, -.13 * bodyLength, 0));
    tube(.81 * r, .46 * r, .38 * bodyLength);
    tube(.75 * r, .12 * r, .475 * bodyLength, materials.dark);
    for (const sign of [-1, 1]) add(new THREE.CylinderGeometry(.16 * r, .16 * r, .24 * r, 6)
      .rotateZ(Math.PI / 2).translate(sign * .85 * r, .38 * bodyLength, 0));
  } else if (role === 'tomYoke' && length >= r) {
    // The block receives two independent vertical pipes. The routed axis is
    // +X, so the sleeve bores follow local -X. A single tom uses one bore.
    add(new THREE.BoxGeometry(1.06 * r, length, 1.28 * r));
    for (const post of geometry?.supports ?? []) {
      if (post.role !== 'tomPost' || post.pieceId !== segment.pieceId) continue;
      const y = post.start[0] - root.position.x;
      add(new THREE.CylinderGeometry(.75 * r, .75 * r, 1.24 * r, 12).rotateZ(Math.PI / 2).translate(0, y, 0));
      add(new THREE.BoxGeometry(.27 * r, .46 * r, .32 * r).translate(0, y, .78 * r));
    }
  } else if (role === 'tomBall') {
    sphere(.80 * r, materials.dark);
    tube(.83 * r, .26 * r, -.39 * r);
    tube(.77 * r, .16 * r, .49 * r);
    tube(.31 * r, .17 * r, .79 * r);
  } else if (role === 'mountBall') {
    // Keep the equator clear for the horizontal arm and lock from above.
    sphere(r * .76, materials.dark);
    for (const sign of [-1, 1]) tube(r * .79, r * .17, sign * r * .38);
    tube(r * .33, r * .12, r * .72);
    tube(r * .12, r * .20, r * .82);
    for (const sign of [-1, 1]) add(new THREE.BoxGeometry(r * .30, r * .13, r * .16),
      materials.chrome, new THREE.Vector3(sign * r * .19, r * .83, 0), new THREE.Euler(0, 0, sign * .12));
  } else if (['boomPivot', 'cymbalTilter', 'basketTilter'].includes(role)) {
    clamp(true);
    // Side discs make a tilter's axle visible; no rendered joint is larger
    // than the conservative sphere used by fitting and stick inspection.
    for (const sign of [-1, 1]) add(new THREE.CylinderGeometry(r * .55, r * .55, r * .12, 16), materials.chrome, new THREE.Vector3(sign * r * .67, 0, 0), new THREE.Euler(0, 0, Math.PI / 2));
  } else if (['collar', 'memoryLock', 'standClamp'].includes(role)) {
    clamp();
  } else if (role === 'rubberFoot' || role === 'basketGrip') {
    // The collision capsule is tangent to the floor. A smaller decorative
    // cylinder would leave a visible gap below the rubber boot.
    add(new THREE.CapsuleGeometry(r, length, 4, 12), materials.rubber);
  } else if (role === 'floorLeg') {
    tube(r * .96, length);
    // Close the outer gap where the straight leg angles out to the foot.
    if (geometry?.supports.some(part => part !== segment && part.pieceId === segment.pieceId &&
      part.role === 'floorLeg' && end.equals(new THREE.Vector3(...part.start)))) {
      add(new THREE.SphereGeometry(r * .96, 16, 8).translate(0, length / 2, 0));
    }
  } else if (role === 'tripodLeg') {
    // Two parallel flat bars, with a gap between them, represent double-braced
    // construction inside one conservative collision envelope.
    for (const sign of [-1, 1]) add(new THREE.BoxGeometry(r * .32, Math.max(length, .001), r * .92), materials.chrome, new THREE.Vector3(sign * r * .52, 0, 0));
    for (const sign of [-1, 1]) add(new THREE.CylinderGeometry(r * .37, r * .37, r * 1.7, 10), materials.chrome, new THREE.Vector3(0, sign * length / 2, 0), new THREE.Euler(0, 0, Math.PI / 2));
  } else if (role === 'tripodBrace') {
    add(new THREE.BoxGeometry(r * .84, Math.max(length, .001), r * 1.32));
    for (const sign of [-1, 1]) add(new THREE.CylinderGeometry(r * .30, r * .30, r * 1.8, 10), materials.chrome, new THREE.Vector3(0, sign * length / 2, 0), new THREE.Euler(0, 0, Math.PI / 2));
  } else if (role === 'cymbalFelt') {
    // A soft rolled edge, cup washer and two cast wings occupy the felt
    // capsule. Even a zero-length mounting segment must contain the cap.
    const profile = [[0, -.60], [.72, -.60], [.83, -.55], [.875, -.46],
      [.88, -.30], [.875, .06], [.82, .135], [.72, .16], [0, .16]];
    add(new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(r * x, r * y)), 28), materials.rubber);
    tube(r * .76, r * .085, r * .195);
    tube(r * .48, r * .065, r * .269, materials.dark);
    add(new THREE.CylinderGeometry(.32 * r, .40 * r, .33 * r, 6), materials.chrome, new THREE.Vector3(0, .45 * r, 0));
    for (const side of [-1, 1]) {
      add(new THREE.SphereGeometry(1, 16, 8).scale(.35 * r, .143 * r, .093 * r),
        materials.chrome, new THREE.Vector3(side * .435 * r, .51 * r, 0), new THREE.Euler(0, 0, side * .44));
    }
  } else if (role === 'cymbalSleeve') {
    tube(r * .32, bodyLength, 0, materials.dark);
    tube(r * .92, Math.min(.006, bodyLength * .2), -bodyLength * .26, materials.rubber);
    tube(r * .88, Math.min(.006, bodyLength * .2), bodyLength * .24, materials.rubber);
    tube(r * .60, Math.min(.004, bodyLength * .15), bodyLength * .40);
    // Bright crests above the black insulating sleeve.
    for (let n = 0; n < 5; n++) tube(r * .365, Math.min(.0007, bodyLength * .01), bodyLength * (.424 + n * .017));
  } else {
    if (length < 1e-8) sphere(r);
    else tube(r * .96, length);
  }
  // Batch decorative subparts by material; screws do not each add a draw call.
  for (const [material, shapes] of geometries) {
    const flat = shapes.map(shape => shape.toNonIndexed());
    const merged = mergeGeometries(flat, false);
    flat.forEach(shape => shape.dispose());
    shapes.forEach(shape => shape.dispose());
    if (!merged) throw new Error(`Cannot build hardware role ${role}`);
    const mesh = new THREE.Mesh(merged, material);
    mesh.userData.hitResponseRole = 'hardware'; root.add(mesh);
  }
  return root;
}
