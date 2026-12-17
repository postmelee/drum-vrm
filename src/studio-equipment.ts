import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Instrument, RigProfile } from './types';
import type { NormalizedHumanoidRigAdapter } from './rig-humanoid';
import { fitSeatDrape, type SeatDrape } from './studio-drape';

/** Wire the replaceable bodies once, after measuring them. The Studio key
 * enables shadows only for a visible, lit performer. No stands or hit rings. */
export function bindEquipmentShadows(root: THREE.Group, instrument: Instrument, procedural: boolean) {
  function visit(node: THREE.Object3D) {
    const role = node.userData.hitResponseRole;
    if (role === 'marker' || role === 'hardware' || role === 'pedal') return;
    if (node instanceof THREE.Mesh) {
      const materials = Array.isArray(node.material) ? node.material : [node.material];
      node.receiveShadow = materials.every(m => !m.transparent && m.opacity === 1 &&
        (m instanceof THREE.MeshStandardMaterial || m instanceof THREE.MeshPhongMaterial || m instanceof THREE.MeshLambertMaterial));
      // The two near-player heads can occlude the thighs and the forearms.
      // Use their real moving surfaces, never a second static collision proxy.
      node.castShadow = node.receiveShadow && procedural && node.name === 'contactSurface' &&
        (instrument === 'snare' || instrument === 'hihat');
    }
    node.children.forEach(visit);
  }
  visit(root);
}

const PAD_RADIUS = .169;
const PAD_DEPTH = .066;
function tripod() {
  // The combined frame scales vertically from rug level to the underside of
  // the cushion. A single material keeps the post and three legs in one draw.
  const shapes = [new THREE.CylinderGeometry(.013, .016, .80, 12).translate(0, .60, 0),
    new THREE.CylinderGeometry(.026, .026, .08, 12).translate(0, .25, 0),
    new THREE.CylinderGeometry(.076, .052, .038, 16).translate(0, .981, 0)];
  for (let i = 0; i < 3; i++) {
    const foot = new THREE.Vector3(0, 0, -.24).applyAxisAngle(new THREE.Vector3(0, 1, 0), i * Math.PI * 2 / 3);
    const leg = foot.clone().setY(-.23);
    const tube = new THREE.CylinderGeometry(.011, .011, leg.length(), 8);
    tube.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), leg.normalize()));
    shapes.push(tube.translate(foot.x / 2, .14, foot.z / 2),
      new THREE.CylinderGeometry(.017, .023, .05, 8).translate(foot.x, .025, foot.z));
  }
  const merged = mergeGeometries(shapes, false);
  for (const shape of shapes) shape.dispose();
  return new THREE.Mesh(merged, new THREE.MeshStandardMaterial({ color: 0x90969e, metalness: .66, roughness: .36 }));
}

/** Display-only seat. The imported body's calibrated hip roots stay fixed
 * during leans, while its moving skin casts shadows on the cushion. */
export class StudioThrone extends THREE.Group {
  private readonly drapes = new WeakMap<RigProfile['roots'], SeatDrape | undefined>();
  private readonly frame = tripod();
  private readonly pad = new THREE.Mesh(new THREE.LatheGeometry([
    new THREE.Vector2(0, -PAD_DEPTH), new THREE.Vector2(.151, -PAD_DEPTH),
    new THREE.Vector2(.167, -.054), new THREE.Vector2(PAD_RADIUS, -.021),
    new THREE.Vector2(.160, -.006), new THREE.Vector2(.14, 0), new THREE.Vector2(0, 0),
  ], 32), new THREE.MeshStandardMaterial({ color: 0x363641, roughness: .85 }));

  constructor() {
    super();
    this.name = 'StudioThrone';
    this.pad.name = 'Cushion';
    this.add(this.pad, this.frame);
  }

  fit(model: NormalizedHumanoidRigAdapter, receive: boolean) {
    const { profile } = model;
    const left = profile.roots[2], right = profile.roots[3];
    const legs = profile.bodyGeometry?.legRadii;
    // Bound garment estimates and allow slight cushion compression.
    const depth = legs ? THREE.MathUtils.clamp((legs[0][0] + legs[1][0]) * .5 - .006, .045, .095) : .07;
    const height = Math.max(.14, (left[1] + right[1]) * .5 - depth);
    this.position.set(-(left[0] + right[0]) * .5, 0, (left[2] + right[2]) * .5 - .045);
    this.pad.position.y = height;
    this.frame.scale.y = height - PAD_DEPTH;
    this.pad.receiveShadow = receive;
    // Calibration replaces the roots array. Keep even an empty result
    // until then, without retaining a previously unloaded model.
    if (!this.drapes.has(profile.roots)) {
      const seat = this.position.clone().setY(height);
      this.drapes.set(profile.roots, fitSeatDrape(model, seat, PAD_RADIUS, PAD_DEPTH));
    }
    return this.drapes.get(profile.roots);
  }
}
