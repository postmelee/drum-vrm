import * as T from 'three';
import type { TabPart } from '../model';
import { type InstrumentId, type ModelId, stringModels } from './catalog';
import { Hardware } from './hardware';
import { vintageNeck } from './vintage-neck';
import { addStrings, stringY } from './neck';
import { rickenbacker } from './rickenbacker';
import { telecaster } from './telecaster';
import { jazzmaster } from './jazzmaster';

export function createModel(id: ModelId, customMaple = false) {
  const model = stringModels.find(s => s.id === id);
  if (!model) throw Error('Unknown instrument.');
  const { name, scale, strings, frets, kind } = model;
  const root = new T.Group();
  root.name = name;
  const maple = customMaple && kind === 'guitar';
  root.userData.spec = {
    ...model,
    board: kind === 'bass' ? 'rosewood-gloss' : maple ? 'maple-gloss' : 'rosewood',
  };
  const h = new Hardware();
  const body = { tl62b: telecaster, jazzmaster, '4001': rickenbacker }[id](root, h, scale, frets);
  vintageNeck(root, h, id, scale, strings, frets, maple);
  h.attach(root);
  // Polished parts share one draw per finish. Use the venue environment
  // for the clear metallic reflection without changing amps or older gear.
  root.traverse(node => {
    if (node instanceof T.Mesh && node.name === 'nickel') {
      node.material.metalness = 0.81;
      node.material.roughness = 0.22;
      node.material.envMapIntensity = 1.32;
    }
  });
  const update = addStrings(root, scale, strings, kind === 'bass');
  return { root, scale, frets, ...body, update };
}

// Keep the pick on the bridge side of the raised 4001 hand rest. Use
// the taper ratio so the contact remains centred on the intended course.
export function clearPickup(id: InstrumentId, tip: T.Vector3, scale: number) {
  if (id !== '4001' || tip.x <= 0.055) return;
  const x = 0.055 + 0.13 * (tip.x - 0.055);
  tip.y *= stringY(4, 1, x, scale) / stringY(4, 1, tip.x, scale);
  tip.x = x;
}

export function pickingFor<S extends { tip: T.Vector3 }>(
  id: InstrumentId,
  plan: (part: TabPart, scale: number) => (time: number) => S,
) {
  if (id !== '4001') return plan;
  return (part: TabPart, scale: number) => {
    const lane = plan(part, scale);
    return (time: number) => {
      const stroke = lane(time);
      clearPickup(id, stroke.tip, scale);
      return stroke;
    };
  };
}
