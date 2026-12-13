import init, { Performance } from './wasm/drum_engine';
import { preparedResponse } from './engine-worker-actions';
import type { GripInput, GripResult } from './parallel-grip';

// One job per child. The parent owns its lifetime and the only public reply.
self.onmessage = async ({ data }: MessageEvent<GripInput>) => {
  try {
    await init();
    self.postMessage('ready');
    const fallback = Performance.from_grip_candidate(data.plan, data.profile, true);
    try {
      self.postMessage({
        comparison: fallback.grip_comparison(),
        response: preparedResponse(fallback),
      } satisfies GripResult);
    } finally {
      fallback.free();
    }
  } catch {
    self.postMessage(null);
  }
};
