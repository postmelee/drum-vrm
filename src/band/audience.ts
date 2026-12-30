import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Shot } from './director';
import { tempoTime } from '../tempo-sync';
import type { Show } from './model';
import { listeners, appearanceCount } from './crowd/people';
import { sample, type Response } from './crowd/drive';
import { choreograph } from './crowd/choreography';
import { house } from './crowd/room';
import { skinBatches } from './crowd/batch';

// Keep the source cut boundaries. Use the wide overview to show the crowd
// parting, then reverse to the edge of the stage for a few of the solos.
export function floorCuts(shots: Shot[], cues: Response, show: Pick<Show, 'sync'>) {
  if (!shots.length) return;
  const times = shots.map(s => tempoTime(s.time, show.sync, 'midi'));
  const at = (t: number) => times.findIndex((_, i) => t < (times[i + 1] ?? Infinity));
  const used = new Set<number>();
  function cover(i: number, lens: 'pit' | 'room' | 'rail' | 'floor', side = shots[i].side) {
    if (used.has(i)) return;
    if (lens === 'room' && (shots[i - 1]?.lens === 'room' || shots[i + 1]?.lens === 'room')) return;
    Object.assign(shots[i], { lens, player: 0, side });
    used.add(i);
  }
  cover(0, 'room');
  for (const [i, b] of cues.bursts.entries()) {
    const length = b.end - b.start;
    const last = i === cues.bursts.length - 1;
    // Hold a continuous high shot across the very first opening, even
    // if a bar boundary falls in the middle. Keep the saved edit grid.
    if (i === 0 || i % 3 === 0 || last || length > 24) {
      const first = at(b.start - 1.14),
        lastOpen = at(b.start + 1.17);
      if (lastOpen - first <= 1) {
        for (let k = first; k <= lastOpen; k++) cover(k, 'pit', shots[first].side);
      } else cover(at(b.start), 'pit');
    }
    if (length > 8.5 && (i % 3 !== 1 || last)) {
      const near = at(b.start + 4.08);
      if (used.has(near) && length > 18 && near + 1 < shots.length) cover(near + 1, 'floor');
      else cover(near, i % 3 === 0 && i > 0 ? 'floor' : 'rail');
    }
    if (length > 20) cover(at((b.end + b.start) / 2), 'room');
    if (length > 26) {
      const point = at(b.end - 6.9);
      if (shots[point].lens !== 'vocal') cover(point, 'rail');
    }
    if (last && length > 15) cover(at(b.end - 4.35), 'rail');
    cover(at(b.end + 1.83), i % 2 && !last ? (i % 4 === 1 ? 'floor' : 'room') : 'pit');
  }
}

export function createAudience(scene: THREE.Scene, meshes: THREE.SkinnedMesh[], cues: Response, paths: Int16Array) {
  const root = new THREE.Group();
  root.name = 'Audience';
  const original = scene.fog;
  const distant = original instanceof THREE.Fog ? new THREE.Fog(original.color, 8.2, 29) : original;
  const people = listeners();
  const acts = choreograph(people, cues, paths);
  const room = house(root, people.length);
  const skin = skinBatches(root, meshes, people, acts, room);
  let visited = NaN;
  function draw(seconds: number, visible: boolean, wide = false) {
    scene.fog = visible && wide ? distant : original;
    if (!visible) {
      root.removeFromParent();
      return;
    }
    if (!root.parent) scene.add(root);
    if (seconds === visited) return;
    const level = sample(cues.drive, seconds);
    skin(seconds, level);
    room.update(seconds, level, sample(cues.impact, seconds));
    visited = seconds;
  }
  return { draw, cues, people };
}
export async function loadAudience(scene: THREE.Scene, bytes: (id: string) => Uint8Array<ArrayBuffer>) {
  const loader = new GLTFLoader(
    new THREE.LoadingManager().setURLModifier(() => {
      throw Error('Expected self-contained audience skins');
    }),
  );
  const models = await Promise.all(
    Array.from({ length: appearanceCount }, (_, i) => loader.parseAsync(bytes('audience-' + i).buffer, '')),
  );
  const meshes = models.map(asset => {
    const skin = asset.scene.children.find((m): m is THREE.SkinnedMesh => m instanceof THREE.SkinnedMesh);
    if (!skin) throw Error('Missing audience skin');
    return skin;
  });
  const cues: Response = JSON.parse(new TextDecoder().decode(bytes('audience-cues')));
  const paths = new Int16Array(bytes('audience-paths').buffer);
  return createAudience(scene, meshes, cues, paths);
}
