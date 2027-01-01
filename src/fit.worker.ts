import init, { fit_hardware, fit_kit, kit_geometry } from './wasm/drum_engine';
import type { FitRequest, FitResponse } from './fit-client';

let ready: Promise<unknown> | null = null;
self.onmessage = async ({ data }: MessageEvent<FitRequest>) => {
  const { requestId, profileJson, kitJson } = data;
  let response: FitResponse;
  try {
    ready ??= init();
    try { await ready; } catch (error) { ready = null; throw error; }
    const json = data.mounting
      ? fit_hardware(profileJson, kitJson, data.mounting.preferRide,
          JSON.parse(kit_geometry(data.mounting.previousKitJson)).unresolvedPieceIds.length === 0)
      : fit_kit(profileJson, kitJson);
    response = { requestId, ok: true, json };
  } catch (error) { response = { requestId, ok: false, error: error instanceof Error ? error.message : String(error) }; }
  self.postMessage(response);
};
