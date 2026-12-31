import * as T from 'three';
import { makeRig, applyPose } from './rig.mjs';
import { dress } from './wardrobe.mjs';
import { dressHouse, houseStyles } from './house-skin.mjs';

export function rolesFor(event) {
  const roles = new Map([
    [event.visitor, 0],
    [event.guard, 1],
  ]);
  for (const { to, depth } of event.relays) if (!roles.has(to)) roles.set(to, 1 + depth);

  return roles;
}

// Skin the same wardrobe on the same pose as the player. Review colours
// affect only the shirts. Natural colours use the studio's dye multipliers.
export function actor(person, role, act, centre) {
  const rig = makeRig();
  const { root, bones } = rig;
  const i = person.style;
  const mesh = i < houseStyles.length ? dressHouse(root, bones, i) : dress(root, bones, i - houseStyles.length);
  mesh.frustumCulled = false;
  mesh.castShadow = mesh.receiveShadow = role >= 0;
  const attr = mesh.geometry.attributes.color;
  for (const [k, name] of ['shirt', 'pants', 'cap'].entries()) {
    const base = new T.Color(mesh.userData.baseColors[k]);
    const dye = new T.Color(person[name]);
    dye.setRGB(dye.r / base.r, dye.g / base.g, dye.b / base.b);
    for (const [start, count] of mesh.userData.wardrobe[name])
      for (let j = start; j < start + count; j++)
        attr.setXYZ(j, attr.getX(j) * dye.r, attr.getY(j) * dye.g, attr.getZ(j) * dye.b);
  }
  const original = attr.array.slice();
  const color = new T.Color([0xcb4d2e, 0x259482, 0x6873b8, 0x9d84cd][Math.max(0, Math.min(3, role))]);
  const shirt = new T.Color(person.shirt);
  const sum = shirt.r + shirt.g + shirt.b;
  let dyed = false;
  function pose(t, natural, ghost = false) {
    // In a close-up the same people who carry the impulse in the wide
    // view can be restored as translucent context, never as a foreground mask.
    if (mesh.material.transparent !== ghost) {
      mesh.castShadow = mesh.receiveShadow = !ghost;
      mesh.material.transparent = ghost;
      mesh.material.depthWrite = !ghost;
      mesh.material.opacity = ghost ? 0.2 : 1;
      mesh.material.color.set(ghost ? 0x92aac0 : 0xffffff);
      mesh.material.needsUpdate = true;
    }
    if (role >= 0 && dyed === natural) {
      attr.array.set(original);
      if (!natural) {
        for (const [start, count] of mesh.userData.wardrobe.shirt)
          for (let j = start; j < start + count; j++) {
            const w = Math.min(1.4, (attr.getX(j) + attr.getY(j) + attr.getZ(j)) / sum);
            attr.setXYZ(j, w * color.r, w * color.g, w * color.b);
          }
      }
      attr.needsUpdate = true;
      dyed = !natural;
    }
    const { mark, pose: frame } = act(t);
    root.position.setScalar(0);
    root.rotation.set(0, 0, 0);
    root.scale.setScalar(1);
    root.updateMatrixWorld(true);
    applyPose(rig, frame);
    root.position.set(mark.x - centre.x, 0, mark.z - centre.z);
    root.rotation.y = mark.yaw;
    root.scale.setScalar(person.scale);
    root.updateMatrixWorld(true);
  }
  function dispose() {
    root.removeFromParent();
    mesh.geometry.dispose();
    mesh.material.dispose();
    mesh.skeleton.dispose();
  }
  return { root, bones, role, pose, dispose, mesh };
}
