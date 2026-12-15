import { initializeWasm, type WithModule } from './wasm-runtime';
import { Performance } from './wasm/drum_engine';
import type { SliceInput } from './equipment-slices';

self.onmessage = async ({ data: { wasmModule, ...data } }: MessageEvent<WithModule<SliceInput>>) => {
  try {
    await initializeWasm(wasmModule);
    const { plan, profile, conservative, offset, stride } = data;
    self.postMessage(Performance.equipment_slice(plan, profile, conservative, offset, stride));
  } catch {
    self.postMessage(null);
  }
};
