import * as T from 'three';
import { DEFAULT_KIT } from '../../kit-default';
import { KitHardwareLayer } from '../../kit-hardware';
import { canonicalPieceId, resolvePieceVisual, disposeModel } from '../../model-procedural';
import { createMeasuredInstrumentBody } from '../../instrument-body';
import { pieceInstrument } from '../../types';
import { initializeWasm } from '../../wasm-runtime';
import { measureBackline, parseBackline } from '../backline';
import { applyKitModel, type KitId } from '../kits';

export function read(id: string) {
  const bin = atob(document.getElementById(id)!.textContent!);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export async function buildKit(id: KitId) {
  await initializeWasm(await WebAssembly.compile(read('engine')));
  const bodies = await parseBackline(read('drums').buffer);
  applyKitModel(bodies, id);
  const layout = structuredClone(DEFAULT_KIT);
  measureBackline(layout, bodies);
  const display = new T.Group();
  display.name = id;
  display.scale.x = -1;
  const hw = new KitHardwareLayer();
  hw.setLayout(layout);
  if (hw.root.userData.geometry.unresolvedPieceIds.length) {
    layout.find(p => p.id === 'tomHigh')!.position[1] += 0.01;
    hw.setLayout(layout);
  }
  if (hw.root.userData.geometry.unresolvedPieceIds.length) throw Error('Kit support layout unresolved');
  display.add(hw.root);
  for (const p of layout) {
    if (canonicalPieceId(p.id) !== p.id) continue;
    const part = createMeasuredInstrumentBody(
      p,
      resolvePieceVisual('library', p.id),
      'library',
      layout,
      bodies[pieceInstrument(p)],
    );
    part.ring.removeFromParent();
    disposeModel(part.ring);
    part.root.name = p.id;
    display.add(part.root);
  }
  Object.values(bodies).forEach(disposeModel);
  return display;
}

export { light } from './light';
