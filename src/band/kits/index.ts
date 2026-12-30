import * as THREE from 'three';
import type { LibraryKit } from '../../model-library';
import { bronze, projectBronze } from './alloy';
import { coatHeads, wrapFinish } from './finishes';
import { shell, type Drum } from './shell';

export const kitModels = [
  { id: 'ludwig', name: 'Ludwig Classic Maple', finish: 'Black Oyster Pearl' },
  { id: 'gretsch', name: 'Gretsch USA Custom', finish: 'Satin Burnt Orange' },
  { id: 'tama', name: 'TAMA Starclassic Walnut/Birch', finish: 'Lacquer Ocean Blue Ripple' },
  { id: 'yamaha', name: 'Yamaha Recording Custom', finish: 'Solid Black' },
  { id: 'dw', name: 'DW Collector’s Series', finish: 'Broken Glass' },
  { id: 'pearl', name: 'Pearl Crystal Beat', finish: 'Tangerine Glass' },
] as const;
export type KitId = (typeof kitModels)[number]['id'];

const drums: Drum[] = ['kick', 'tomHigh', 'tomMid', 'tomLow', 'snare'];
const bronzePieces = ['crash', 'ride', 'hihat'] as const;
const surfaces = (group: THREE.Group) =>
  group.children.filter(
    (n): n is THREE.Mesh<THREE.BufferGeometry, THREE.Material> =>
      n instanceof THREE.Mesh && !Array.isArray(n.material) && n.userData.hitResponseRole === 'surface',
  );

/** Rebuild only the acoustic bodies on an owned, decoded Innerscene kit.
 * Keep the actual contact meshes, response tags and source coordinates.
 * Body measurement, hardware routing and pedal animation remain shared. */
export function applyKitModel(library: LibraryKit, id: KitId): void {
  if (!kitModels.some(item => item.id === id)) throw Error('Unknown acoustic kit');
  const bodies = drums.map(drum => {
    const group = library[drum];
    if (group?.userData.asset !== 'library' || surfaces(group).length !== 1)
      throw Error('Expected the calibrated Innerscene drum bodies');
    return { drum, group, skin: surfaces(group)[0] };
  });
  if (bodies.every(b => b.group.userData.kitModel === id)) return;

  const retired = new Set<THREE.Material>();
  const wrap = wrapFinish(id);
  for (const { drum, group, skin } of bodies) {
    const meshes = shell(id, drum, skin, wrap);
    for (const part of [...group.children]) {
      if (part instanceof THREE.Mesh && part.userData.hitResponseRole === 'shell') {
        part.removeFromParent();
        part.geometry.dispose();
        retired.add(part.material);
      }
    }
    retired.add(skin.material);
    skin.material = coatHeads(skin, id, drum === 'kick', drum === 'snare');
    group.userData.kitModel = id;
    group.add(...meshes);
  }
  let alloy: THREE.MeshStandardMaterial | undefined;
  for (const kind of bronzePieces) {
    const group = library[kind];
    if (!group) continue;
    for (const skin of surfaces(group)) {
      if (!skin.name.endsWith('/brass')) continue;
      retired.add(skin.material);
      projectBronze(skin, kind);
      skin.material = alloy ??= bronze(id);
    }
  }
  // The source adapter shares maps between material batches. Dispose only
  // maps that have no owner in the retained library (including supports).
  const textures = new Set<THREE.Texture>();
  for (const material of retired) {
    for (const value of Object.values(material)) if (value instanceof THREE.Texture) textures.add(value);
    material.dispose();
  }
  for (const group of Object.values(library))
    group.traverse(node => {
      if (node instanceof THREE.Mesh)
        for (const map of Object.values(node.material))
          if (map instanceof THREE.Texture) textures.delete(map);
    });
  for (const map of textures) map.dispose();
}
