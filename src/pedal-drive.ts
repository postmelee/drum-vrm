import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { EquipmentMechanism } from './equipment-types';

const aluminium = 0xb4bbc3,
  graphite = 0x323840,
  black = 0x181b20;

/** The strap runs along local +Y from the toe clevis to the axle.
 * Its parent carries the authored heel position and yaw. Only the
 * exposed length of the flexible strap changes with footboard pitch. */
export function posePedalDrive(strap: THREE.Object3D, pitch: number) {
  const { toe, axleY, axleZ } = strap.userData;
  const y = -toe * Math.sin(pitch),
    z = toe * Math.cos(pitch);
  const dy = axleY - y,
    dz = axleZ - z;
  strap.position.set(0, y, z);
  strap.rotation.x = Math.atan2(dz, dy);
  strap.scale.y = Math.hypot(dy, dz);
}

/** Cosmetic linkage in the existing hinge frame. No contact meshes,
 * collision boxes or support segments are added to the measured kit. */
export function mountPedalDrive(
  owner: THREE.Group,
  pivot: THREE.Group,
  board: THREE.Mesh,
  base: THREE.Object3D,
  frame: EquipmentMechanism,
) {
  const fixed = new THREE.Group();
  fixed.position.copy(pivot.position);
  fixed.quaternion.copy(pivot.quaternion);
  fixed.name = frame.pieceId + '/PedalDrive';
  fixed.userData.hitResponseRole = 'hardware';
  owner.add(fixed);
  const axle = new THREE.Vector3(...frame.axle)
    .sub(pivot.position)
    .applyQuaternion(pivot.quaternion.clone().invert());
  const deckY = base.position.y + base.userData.box.halfExtents[1] - pivot.position.y;
  const toe = board.position.z + board.userData.box.halfExtents[2] + 0.006;
  const parts: THREE.BufferGeometry[] = [];
  const add = (shape: THREE.BufferGeometry, tint: number, x: number, y: number, z: number) => {
    const g = shape.index ? shape.toNonIndexed() : shape;
    if (shape !== g) shape.dispose();
    const count = g.getAttribute('position').count;
    const color = new THREE.Color(tint),
      data = new Float32Array(3 * count);
    for (let i = 0; i < count; i++) color.toArray(data, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(data, 3));
    parts.push(g.translate(x, y, z));
  };
  const pin = (radius: number, width: number, tint: number, x: number, y: number, z: number, sides = 16) =>
    add(new THREE.CylinderGeometry(radius, radius, width, sides).rotateZ(Math.PI / 2), tint, x, y, z);
  const pad = (w: number, h: number, d: number, tint: number, x: number, y: number, z: number) =>
    add(new RoundedBoxGeometry(w, h, d, 1, 0.002), tint, x, y, z);
  const batch = (name: string, parent: THREE.Group) => {
    const merged = mergeGeometries(parts, false);
    parts.forEach(part => part.dispose());
    parts.length = 0;
    if (!merged) throw new Error('Cannot batch pedal drive');
    const mesh = new THREE.Mesh(merged, board.material);
    mesh.name = frame.pieceId + '/' + name;
    mesh.userData.hitResponseRole = 'hardware';
    parent.add(mesh);
    return mesh;
  };
  // Two bearing blocks straddle the narrow heel. A common steel pin
  // crosses the exact rotation centre, independent of the board pitch.
  pad(0.108, 0.005, 0.041, graphite, 0, deckY + 0.001, 0.002);
  pin(0.0065, 0.101, aluminium, 0, 0, 0);
  pin(0.009, 0.064, graphite, 0, 0, 0);
  for (const side of [-1, 1]) {
    const x = side * 0.043;
    const height = Math.max(0.004, -deckY);
    pad(0.013, height, 0.022, aluminium, x, -height / 2, 0);
    pin(0.011, 0.014, aluminium, x, 0, 0);
    pin(0.007, 0.003, graphite, 0.051 * side, 0, 0);
    pin(0.004, 0.004, aluminium, 0.052 * side, 0, 0, 6);
  }
  // A grooved kick cam and the hi-hat pull-rod clevis have their own
  // profiles. The existing horizontal axle and hat mast remain untouched.
  if (frame.kind === 'kick') {
    pin(0.012, 0.025, black, 0, axle.y, axle.z, 24);
    for (const side of [-1, 1]) {
      pin(0.014, 0.003, aluminium, side * 0.012, axle.y, axle.z, 24);
      pin(0.01, 0.008, graphite, side * 0.017, axle.y, axle.z);
    }
  } else {
    add(new THREE.CylinderGeometry(0.014, 0.014, 0.021, 20), graphite, 0, axle.y, axle.z);
    pin(0.006, 0.039, aluminium, 0, axle.y, axle.z);
    for (const side of [-1, 1]) pin(0.007, 0.004, graphite, 0.019 * side, axle.y, axle.z, 6);
  }
  batch('HeelAndAxle', fixed);
  // The toe clamp rides rigidly with the existing board, outside the
  // playable tread. The strap alone takes up the changing distance.
  for (const side of [-1, 1]) pad(0.006, 0.012, 0.018, graphite, 0.011 * side, 0, -0.004);
  pin(0.004, 0.032, aluminium, 0, 0, 0);
  batch('ToeClevis', pivot).position.z = toe;
  pad(0.016, 1, 0.0045, black, 0, 0.5, 0);
  for (const side of [-1, 1]) pad(0.0016, 1, 0.005, graphite, 0.007 * side, 0.5, 0);
  const strap = batch('DriveStrap', fixed);
  Object.assign(strap.userData, { mechanismRole: 'pedalDrive', toe, axleY: axle.y, axleZ: axle.z });
  posePedalDrive(strap, 0);
}
