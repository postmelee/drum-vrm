import { orientClampSupport } from './kit-layout-presets';
import init, { fit_kit, kit_geometry } from './wasm/drum_engine';
import type { FitRequest, FitResponse } from './fit-client';

let ready: Promise<unknown> | null = null;
self.onmessage = async ({ data }: MessageEvent<FitRequest>) => {
  const { requestId, profileJson, kitJson } = data;
  let response: FitResponse;
  try {
    ready ??= init();
    try { await ready; } catch (error) { ready = null; throw error; }
    const seed = data.mounting
      ? JSON.stringify(orientClampSupport(JSON.parse(kitJson), kit => JSON.parse(kit_geometry(JSON.stringify(kit))).unresolvedPieceIds))
      : kitJson;
    response = { requestId, ok: true, json: fit_kit(profileJson, seed) };
  } catch (error) { response = { requestId, ok: false, error: error instanceof Error ? error.message : String(error) }; }
  self.postMessage(response);
};
