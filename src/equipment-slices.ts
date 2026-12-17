import { startWorkerJob } from './wasm-runtime';
import { EquipmentSearch, Performance } from './wasm/drum_engine';
import type { GripInput } from './parallel-grip';

export interface RouteInput { route: string }
export interface SliceInput extends GripInput {
  conservative: boolean;
  offset: number;
  stride: number;
}

// Both grips can be running at once. Their owners wait asynchronously, so
// reserve two logical processors and require a positive memory hint.
export function equipmentSlices(hits: number, cores: number, memory?: number) {
  if (hits < 1024 || hits > 4096 || !(cores >= 8 && memory !== undefined && memory >= 8)) return 0;
  if (cores >= 12 && memory >= 16) return 5;
  return cores >= 10 ? 4 : 3;
}

function sample(worker: Worker, input: SliceInput | Float64Array): Promise<Uint8Array>;
function sample(worker: Worker, input: string | RouteInput): Promise<string>;
function sample(worker: Worker, input: SliceInput | Float64Array | string | RouteInput) {
  return new Promise<Uint8Array | string>((resolve, reject) => {
    worker.onmessage = ({ data }: MessageEvent<Uint8Array | string | null>) => {
      if (typeof input === 'string' || 'route' in input) {
        if (typeof data === 'string') resolve(data);
        else reject();
      } else if (data instanceof Uint8Array && data.length % 2 === 0) resolve(data);
      else reject();
    };
    worker.onerror = event => { event.preventDefault(); reject(); };
    worker.onmessageerror = () => reject();
    if (typeof input === 'string' || input instanceof Float64Array || 'route' in input) worker.postMessage(input);
    else startWorkerJob(worker, input);
  });
}

// Interleave pairs of choices by source index, never by completion order.
function join(parts: Uint8Array[]) {
  const joined = new Uint8Array(parts.reduce((n, part) => n + part.length, 0));
  for (let i = 0; i < joined.length / 2; i++) {
    const part = parts[i % parts.length];
    const offset = 2 * Math.floor(i / parts.length);
    if (offset + 1 >= part.length) throw new Error('Incomplete equipment slice');
    joined[2 * i] = part[offset];
    joined[2 * i + 1] = part[offset + 1];
  }
  return joined;
}

// Keep the same workers for this grip's successive adaptive rounds. Only
// the owner constructs the next grid, applies the limits and validates it.
export async function planGrip(
  input: GripInput,
  conservative: boolean,
  makeWorker = () => new Worker(new URL('./equipment.worker.ts', import.meta.url), { type: 'module' }),
): Promise<Performance> {
  const { plan, profile, slices = 0 } = input;
  if (!slices) return Performance.from_grip_candidate(plan, profile, conservative);
  const workers: Worker[] = [];
  let owner: EquipmentSearch | undefined;
  try {
    for (let i = 0; i < slices; i++) workers.push(makeWorker());
    // Both grids depend only on the immutable job. Start the owner's
    // grid while the children sample theirs. Observe child failures even
    // if initialization itself throws before we can await the replies.
    const first = Promise.all(workers.map((worker, offset) =>
      sample(worker, { plan, profile, conservative, offset, stride: slices }))).catch(() => null);
    owner = EquipmentSearch.start(plan, profile, conservative);
    const parts = await first;
    if (!parts) throw new Error('Equipment worker unavailable');
    let times = owner.advance(join(parts));
    while (times.length) {
      const next = await Promise.all(workers.map(worker => sample(worker, times)));
      times = owner.advance(join(next));
    }
    // Reuse the existing workers, then release their WASM memories before
    // replaying the results. Historical local modules only split equipment.
    if (typeof owner.begin_curves === 'function') {
      let tracks: string;
      if (typeof owner.begin_route === 'function') {
        const route = owner.begin_route();
        const hints = await Promise.all(workers.map(worker => sample(worker, { route })));
        tracks = owner.begin_routed_curves(hints);
      } else tracks = owner.begin_curves();
      const curves = await Promise.all(workers.map(worker => sample(worker, tracks)));
      workers.splice(0).forEach(worker => worker.terminate());
      const solver = owner;
      owner = undefined; // finish_curves consumes the handle even on failure.
      return solver.finish_curves(curves);
    }
  } catch {
    owner?.free();
    owner = undefined;
  } finally {
    workers.forEach(worker => worker.terminate());
  }
  // finish consumes the WASM owner. On failure discard partial refinements
  // and reproduce the entire grip from the same immutable inputs.
  return owner ? owner.finish() : Performance.from_grip_candidate(plan, profile, conservative, undefined);
}
