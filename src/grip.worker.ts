import { initializeWasm, type WithModule } from './wasm-runtime';
import { preparedResponse } from './engine-worker-actions';
import { planGrip } from './equipment-slices';
import type { GripInput, GripResult } from './parallel-grip';

// One job per child. The parent owns its lifetime and the only public reply.
self.onmessage = async ({ data: { wasmModule, ...data } }: MessageEvent<WithModule<GripInput>>) => {
  try {
    await initializeWasm(wasmModule);
    self.postMessage('ready');
    const fallback = await planGrip(data, true);
    try {
      const comparison = fallback.grip_comparison();
      self.postMessage({
        comparison,
        response: preparedResponse(fallback, data.fresh, comparison),
      } satisfies GripResult);
    } finally {
      fallback.free();
    }
  } catch {
    self.postMessage(null);
  }
};
