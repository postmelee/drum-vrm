import { initializeWasm, type WithModule } from './wasm-runtime';
import { EquipmentSearch } from './wasm/drum_engine';
import type { RouteInput, SliceInput } from './equipment-slices';

let search: EquipmentSearch | undefined;
let offset: number, stride: number;
self.onmessage = async ({ data }: MessageEvent<WithModule<SliceInput> | Float64Array | string | RouteInput>) => {
  try {
    if (typeof data === 'string') {
      self.postMessage(search?.curve_slice(data, offset, stride) ?? null);
      return;
    }
    if (data instanceof Float64Array) {
      self.postMessage(search?.sample(offset, stride, data) ?? null);
      return;
    }
    if ('route' in data) {
      self.postMessage(search?.route_slice(data.route, offset, stride) ?? null);
      return;
    }
    await initializeWasm(data.wasmModule);
    ({ offset, stride } = data);
    search = EquipmentSearch.start(data.plan, data.profile, data.conservative);
    self.postMessage(search.sample(offset, stride));
  } catch {
    self.postMessage(null);
  }
};
