import { calibrateLibraryRide } from './ride';
import { seatHiHat } from './kits/hihat';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { buildLibraryKit, type LibraryKit } from '../model-library';
import { canonicalPieceId, resolvePieceVisual, disposeModel } from '../model-procedural';
import { createMeasuredInstrumentBody } from '../instrument-body';
import { pieceInstrument, type KitPiece } from '../types';

export async function parseBackline(data: ArrayBuffer) {
  const kit = await new GLTFLoader().parseAsync(data, '');
  const library = buildLibraryKit(kit.scene, 'library');
  if (library.hihat) seatHiHat(library.hihat);
  calibrateLibraryRide(library.ride);
  return library;
}

// Give the planner the dimensions of the exact shells used in the browser.
// This follows DrumScene's per-body calibration and shared hi-hat convention.
export function measureBackline(pieces: KitPiece[], library: LibraryKit) {
  for (const piece of pieces) {
    if (canonicalPieceId(piece.id) !== piece.id) continue;
    const settings = resolvePieceVisual('library', piece.id);
    const body = createMeasuredInstrumentBody(piece, settings, 'library', pieces, library[pieceInstrument(piece)]);
    piece.geometry = body.geometry;
    disposeModel(body.root);
  }
  const top = pieces.find(p => p.id === 'hihat')!,
    open = pieces.find(p => p.id === 'openHat')!;
  open.geometry = structuredClone(top.geometry);
}
