import { execFileSync } from 'node:child_process';
import { Scene } from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { makeRig } from './rig.mjs';
import { dress } from './wardrobe.mjs';
import { dressHouse, houseStyles } from './house-skin.mjs';
import { response } from '../../src/band/crowd/drive.ts';
import { listeners, appearanceCount } from '../../src/band/crowd/people.ts';
import { planPushes } from './pushes.mjs';
import { guardPlan } from './guard.mjs';
import { planCover, planRoutes } from './rim-clearance.mjs';
import { fitGestureRoom, fitIdleRoom, fitIdleReach } from './gesture-room.mjs';
import { planWithdrawals } from './withdrawals.mjs';
import { fitHolds } from './rear-support.mjs';
import { fitCatches } from './back-contact.mjs';
import { planSteps } from './tread.mjs';
import { planPaths } from '../../src/band/crowd/flow.ts';

// The same binary writer works in Node and the Three.js exporter.
globalThis.FileReader ??= class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend();
  }
};
export function outfit(i) {
  const { root, bones } = makeRig();
  const mesh = i < houseStyles.length ? dressHouse(root, bones, i) : dress(root, bones, i - houseStyles.length);
  return { root, mesh, bones };
}
export async function skins() {
  if (houseStyles.length + 2 !== appearanceCount) throw Error('Unexpected audience wardrobe size');
  const writer = new GLTFExporter();
  const shapes = [];
  for (let i = 0; i < houseStyles.length + 2; i++) {
    const { root, mesh } = outfit(i);
    const scene = new Scene();
    scene.add(root, mesh);
    const bytes = await writer.parseAsync(scene, { binary: true, trs: true });
    shapes.push(Buffer.from(bytes));
  }
  return shapes;
}

export async function embedFloor(add, project, recording, prepared, reference) {
  // Decode the same recording that accompanies the private studio. Read
  // only Rust's existing hit plan. The score and its sync map stay intact.
  const raw = execFileSync(
    'ffmpeg',
    ['-v', 'error', '-nostdin', '-i', 'pipe:0', '-ar', '16000', '-ac', '1', '-f', 'f32le', '-'],
    { input: recording, maxBuffer: Math.ceil((project.duration + 2) * 16000) * 4 },
  );
  const pcm = new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4);
  const cues = response(pcm, project, JSON.parse(prepared).plan.hits);
  if (reference) cues.reference = reference;
  const people = listeners();
  const paths = planPaths(cues, people);
  fitCatches(people, cues, outfit, paths);
  cues.sites = planSteps(people, cues, paths);
  fitHolds(people, cues, paths, true);
  Object.assign(cues, guardPlan(people, cues, paths));
  cues.pushes = planPushes(people, cues, paths);
  fitHolds(people, cues, paths);
  cues.cover = planCover(people, cues, paths);
  planRoutes(people, cues, paths);
  planWithdrawals(people, cues, paths, outfit);
  if (cues.reference?.clips.length) cues.gestureRoom = fitGestureRoom(people, cues, paths, outfit);
  cues.idleRoom = fitIdleRoom(people, cues, paths, outfit);
  cues.idleReach = fitIdleReach(people, cues, paths, outfit);
  const shapes = await skins();
  for (const [i, bytes] of shapes.entries()) add('audience-' + i, bytes);
  add('audience-cues', Buffer.from(JSON.stringify(cues)));
  add('audience-paths', Buffer.from(paths.buffer));
  console.log(
    'Audience',
    people.length,
    'listeners',
    cues.bursts.length,
    'openings',
    cues.visits.flat().length,
    'visits',
    cues.impacts.flat().length / 2,
    'contact pairs',
    cues.catches.length,
    'two-hand catches',
    cues.catches.reduce((n, e) => n + e.relays.length, 0),
    'pressure transfers',
    reference?.clips.length ?? 0,
    'reference clips',
  );
}
