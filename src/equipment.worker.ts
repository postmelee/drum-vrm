import init, { Performance } from './wasm/drum_engine';
import type { SliceInput } from './equipment-slices';

self.onmessage = async ({ data }: MessageEvent<SliceInput>) => {
  try {
    await init();
    const { plan, profile, conservative, offset, stride } = data;
    self.postMessage(Performance.equipment_slice(plan, profile, conservative, offset, stride));
  } catch {
    self.postMessage(null);
  }
};
