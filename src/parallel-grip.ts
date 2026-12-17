import { startWorkerJob } from './wasm-runtime';
import { Performance } from './wasm/drum_engine';
import { executeEngineRequest, preparedResponse, sourceForPlanning } from './engine-worker-actions';
import type { EngineRequest } from './engine-protocol';
import { equipmentSlices, planGrip } from './equipment-slices';

export interface GripInput { plan: string; profile: string; slices?: number; fresh?: boolean }
export interface GripResult { comparison: string; response: string }

// Bound speculative work and peak memory. A missing CPU hint keeps serial planning.
export function canSplitGrips(hits: number, cores: number, memory?: number) {
  return cores >= 4 && (memory === undefined || memory >= 4) && hits >= 512 && hits <= 4096;
}

function runFallback(worker: Worker, input: GripInput) {
  // Let the child finish loading before blocking its owner in synchronous
  // WASM. A blocked parent can otherwise delay the child's module fetch.
  let started!: (available: boolean) => void;
  const ready = new Promise<boolean>(resolve => { started = resolve; });
  const result = new Promise<GripResult | null>(resolve => {
    const fail = () => { started(false); resolve(null); };
    worker.onmessage = ({ data }: MessageEvent<'ready' | GripResult | null>) => {
      started(data !== null);
      if (data !== 'ready') resolve(data);
    };
    worker.onmessageerror = fail;
    worker.onerror = event => { event.preventDefault(); fail(); };
  });
  startWorkerJob(worker, input);
  return { ready, result };
}

export async function planInWorker(
  request: EngineRequest,
  makeWorker = () => new Worker(new URL('./grip.worker.ts', import.meta.url), { type: 'module' }),
  hardware = navigator as Pick<Navigator, 'hardwareConcurrency'> & { deviceMemory?: number },
): Promise<string> {
  if (request.kind === 'inspect' || request.kind === 'source' || !request.profile) {
    return executeEngineRequest(request);
  }
  const plan = sourceForPlanning(request);
  const serial = () => executeEngineRequest({kind: 'prepare', plan, profile: request.profile});
  if (!canSplitGrips(plan.hits.length, hardware.hardwareConcurrency, hardware.deviceMemory)) return serial();
  const profile = JSON.stringify(request.profile);
  if (!Performance.compares_grips(profile)) return serial();

  let worker: Worker | undefined;
  let open: Performance | undefined;
  try {
    worker = makeWorker();
    const slices = equipmentSlices(plan.hits.length, hardware.hardwareConcurrency, hardware.deviceMemory);
    const input = { plan: JSON.stringify(plan), profile, slices, fresh: request.kind === 'plan' };
    const pending = runFallback(worker, input);
    if (await pending.ready) {
      open = await planGrip(input, false);
      if (open.prefers_open_grip()) return preparedResponse(open, input.fresh);
      const fallback = await pending.result;
      if (fallback) {
        return open.prefers_open_grip(fallback.comparison) ? preparedResponse(open, input.fresh) : fallback.response;
      }
    }
  } catch {
    // Nested workers can be disabled. Let the ordinary Rust path reproduce
    // its own candidate error handling and canonical error message.
  } finally {
    open?.free();
    worker?.terminate();
  }
  return serial();
}
