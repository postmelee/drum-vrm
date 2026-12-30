import { mkdirSync, writeFileSync, renameSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { AnimationClip, BufferGeometry, Color, Scene, Skeleton, SkinnedMesh } from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { appearanceCount } from '../../src/band/crowd/people.ts';
import { outfit } from './live-assets.mjs';
import { buildViewer } from './viewer.mjs';
import { bake } from './bake.mjs';
import { breaks } from './breaks.mjs';
import { makeRig } from './rig.mjs';
import { clubPlan, clubTracks, duration } from './club-bake.mjs';

const dir = resolve('.local/audience.noindex/Live');
mkdirSync(join(dir, 'Loops'), { recursive: true });

async function save(name, scene, clip) {
  const exporter = new GLTFExporter();
  const bytes = await exporter.parseAsync(scene, { binary: true, animations: [clip], trs: true });
  const file = join(dir, name + '.glb');
  writeFileSync(file + '.partial', new Uint8Array(bytes));
  renameSync(file + '.partial', file);
  console.log(name, clip.duration, 's', clip.tracks.length, 'tracks', bytes.byteLength, 'bytes');
}

// Include a posed still for tools that open a skin with no action playing.
function firstFrame(bones, tracks, prefix = '') {
  for (const track of tracks) {
    const [name, key] = track.name.slice(prefix.length).split('.');
    bones[name][key].fromArray(track.values);
  }
}
for (const [i, move] of breaks.entries()) {
  const { root, bones, mesh } = outfit([0, 5, 2][i]);
  const scene = new Scene(),
    clip = bake(move);
  root.name = move.name + 'Rig';
  root.userData.loopBeats = move.beats;
  scene.add(root, mesh);
  firstFrame(bones, clip.tracks);
  await save('Loops/' + move.name, scene, clip);
}

// Skins are top-level nodes, so importers do not apply the parent
// placement twice. Only the dye changes. Share all other mesh buffers.
function personMesh(original, bones, p) {
  const geometry = new BufferGeometry();
  for (const [name, attr] of Object.entries(original.geometry.attributes)) {
    geometry.setAttribute(name, name === 'color' ? attr.clone() : attr);
  }
  geometry.setIndex(original.geometry.index);
  const defaults = original.userData.baseColors;
  const color = geometry.attributes.color;
  for (const [i, key] of ['shirt', 'pants', 'cap'].entries()) {
    const dye = new Color(p[key]),
      base = new Color(defaults[i]);
    for (const [start, n] of original.userData.wardrobe[key])
      for (let j = start; j < start + n; j++)
        color.setXYZ(
          j,
          Math.min(1, (color.getX(j) * dye.r) / base.r),
          Math.min(1, (color.getY(j) * dye.g) / base.g),
          Math.min(1, (color.getZ(j) * dye.b) / base.b),
        );
  }
  const mesh = new SkinnedMesh(geometry, original.material);
  mesh.bind(new Skeleton(Object.values(bones)));
  return mesh;
}

const shapes = Array.from({ length: appearanceCount }, (_, i) => outfit(i).mesh);
const scene = new Scene(),
  tracks = [];
const { people, sample } = clubPlan();
for (const p of people) {
  const prefix = 'P' + String(p.id + 1).padStart(3, '0') + '_';
  const { root, bones } = makeRig(),
    source = shapes[p.style];
  const skin = personMesh(source, bones, p);
  const result = clubTracks(p, sample, prefix);
  root.name = prefix + 'Rig';
  root.position.copy(result.base);
  root.scale.setScalar(p.scale);
  root.rotation.y = Math.PI;
  skin.name = prefix + source.name;
  for (const b of Object.values(bones)) b.name = prefix + b.name;
  firstFrame(bones, result.tracks, prefix);
  scene.add(root, skin);
  tracks.push(...result.tracks);
  if (p.id === 3) await save('Loops/Quartet', scene, new AnimationClip('Quartet', duration, tracks.slice()));
}
await save('Club', scene, new AnimationClip('Club', duration, tracks));

await buildViewer(dir, true);
