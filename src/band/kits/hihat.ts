import * as THREE from 'three';

// Match the native acoustic pair's small rim clearance for impact wobble.
// The foot adds the same travel to the existing top strike surface.
const closedGap = 0.002;

/** Innerscene supplies two nested, upward-facing bells. Each bronze plate
 * and its copper grooves are baked in the same library frame. Turn just
 * the bottom assembly about a horizontal diameter before body measurement. */
export function seatHiHat(hat: THREE.Group) {
  if (hat.userData.asset !== 'library') return;
  const plate = (role: string) => {
    const mesh = hat.children.find(
      node => node.userData.mechanismRole === role && node.name.endsWith('/brass'),
    );
    if (!(mesh instanceof THREE.Mesh)) throw Error('Missing Innerscene hi-hat plate');
    return new THREE.Box3().setFromBufferAttribute(mesh.geometry.getAttribute('position'));
  };
  // Both source bowls reach their low point on the underside of the rim.
  // A rigid half turn preserves winding, texture orientation and thickness.
  const upper = plate('hihatTop');
  const lower = plate('hihatBottom');
  const y = upper.min.y + lower.min.y - closedGap;
  const z = lower.min.z + lower.max.z;
  for (const part of hat.children) {
    if (part.userData.mechanismRole !== 'hihatBottom') continue;
    part.rotation.set(Math.PI, 0, 0);
    part.position.set(0, y, z);
    part.updateMatrix();
  }
}
