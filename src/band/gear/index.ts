import * as THREE from 'three';
import { drumPlatform } from '../venue/shapes';
import { createCable as buildLead } from './cable';
import { addBody } from './body';
import { Hardware, type Kind } from './hardware';
import { addNeck, addStrings } from './neck';

export { createAmp } from './amplifier';
export function createCable(
  duration: number,
  start: (t: number) => THREE.Vector3,
  end: THREE.Vector3,
  floor: number,
  seed: number,
  player?: THREE.Object3D,
) {
  return buildLead(duration, start, end, floor, seed, player, player ? drumPlatform : undefined);
}
export { stringY, type StringContact } from './neck';

export function createInstrument(kind: Kind, variant: number, strings: number, frets: number) {
  if (
    !Number.isInteger(strings) ||
    strings < 1 ||
    strings > 8 ||
    !Number.isInteger(frets) ||
    frets < 1 ||
    frets > 36
  )
    throw Error('Invalid string or fret count');
  const root = new THREE.Group();
  const bass = kind === 'bass',
    offset = !bass && variant % 2 !== 0;
  const scale = bass ? 0.864 : 0.648;
  root.name = bass ? 'Amber bass' : offset ? 'Glacier offset' : 'Oxblood double cut';
  const hardware = new Hardware();
  const { jack, strap } = addBody(root, hardware, bass, offset, strings, scale, frets);
  addNeck(hardware, scale, strings, frets, bass, offset);
  hardware.attach(root);
  const update = addStrings(root, scale, strings, bass);
  return { root, scale, jack, strap, update };
}
