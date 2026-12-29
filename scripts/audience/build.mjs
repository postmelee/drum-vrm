import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Group, Scene, AnimationClip, Color } from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { solos } from './duel.mjs';
import { makeRig } from './rig.mjs';
import { dress } from './wardrobe.mjs';
import { routines, bake, places } from './bake.mjs';

// Three's binary writer reads a Blob through the browser FileReader API.
// This Node-only command has no textures or external buffers to resolve.
globalThis.FileReader ??= class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend();
  }
};
const dir = resolve('.local/audience.noindex/Show');
mkdirSync(join(dir, 'Loops'), { recursive: true });
const exporter = new GLTFExporter();
async function write(name, root, animations) {
  if (name !== 'Duel')
    root.userData.loopBeats = Object.fromEntries(
      animations.map(a => [a.name, routines.find(r => r.name === a.name)?.beats ?? 8]),
    );
  // In glTF, joint transforms place each skin. Put every mesh at scene
  // level to avoid applying the placement twice in some DCC importers.
  const scene = new Scene(),
    skins = [];
  root.traverse(o => {
    if (o.isSkinnedMesh) skins.push([o, o.parent]);
  });
  scene.add(root, ...skins.map(([mesh]) => mesh));
  const data = await exporter.parseAsync(scene, { binary: true, animations, trs: true });
  for (const [mesh, parent] of skins) parent.add(mesh);
  scene.remove(root);
  const target = join(dir, name + '.glb');
  writeFileSync(target + '.partial', new Uint8Array(data));
  renameSync(target + '.partial', target);
  console.log(name, animations.length, data.byteLength);
}
const clips = routines.map(r => bake(r));
for (const [variant, name] of ['Cap', 'Beanie'].entries()) {
  const { root, bones } = makeRig();
  root.name = name;
  dress(root, bones, variant);
  await write(name, root, variant ? [clips[1], clips[0], ...clips.slice(2)] : clips);
  for (const clip of clips) {
    if (+clip.name.startsWith('FL') === variant) await write('Loops/' + clip.name, root, [clip]);
  }
}

// A single drop-in group for DCC tools and viewers that only start the
// first action. Each person keeps a separate skin and named hierarchy.
const crowd = new Group();
crowd.name = 'Pit';
const tracks = [];
for (const [i, [x, z, yaw, size, phase, tint]] of places.entries()) {
  const { root, bones } = makeRig(),
    prefix = 'P' + (i + 1) + '_';
  const mesh = dress(root, bones, i % 2);
  const color = mesh.geometry.attributes.color;
  const dye = new Color(tint),
    base = new Color(i % 2 ? 0x243448 : 0x34333b);
  for (const [first, count] of mesh.userData.wardrobe.shirt) {
    for (let j = first; j < first + count; j++)
      color.setXYZ(
        j,
        Math.min(1, (color.getX(j) * dye.r) / base.r),
        Math.min(1, (color.getY(j) * dye.g) / base.g),
        Math.min(1, (color.getZ(j) * dye.b) / base.b),
      );
  }
  root.traverse(obj => {
    obj.name = prefix + (obj.name || obj.type);
  });
  root.position.set(x, 0, z);
  root.rotation.y = (yaw * Math.PI) / 180;
  root.scale.setScalar(size);
  crowd.add(root);
  tracks.push(...bake(routines[i], { beats: 8, seconds: 4.8, prefix, phase }).tracks);
}
crowd.updateMatrixWorld(true);
await write('Pit', crowd, [new AnimationClip('Pit', 4.8, tracks)]);
const duel = new Group(),
  sequence = [];
duel.name = 'Duel';
for (const [i, solo] of solos.entries()) {
  const { root, bones } = makeRig(),
    prefix = 'P' + (i + 1) + '_';
  dress(root, bones, i);
  root.traverse(obj => {
    obj.name = prefix + (obj.name || obj.type);
  });
  root.position.x = i ? 1.09 : -1.09;
  duel.add(root);
  sequence.push(...bake(solo, { prefix }).tracks);
}
duel.updateMatrixWorld(true);
await write('Duel', duel, [new AnimationClip('Duel', 44, sequence)]);
if (!process.argv.includes('--models-only')) {
  const { buildViewer } = await import('./viewer.mjs');
  await buildViewer(dir);
}
