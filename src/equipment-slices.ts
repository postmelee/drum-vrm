import { startWorkerJob } from './wasm-runtime';
import { Performance } from './wasm/drum_engine';
import type { GripInput } from './parallel-grip';

export interface SliceInput extends GripInput {
  conservative: boolean;
  offset: number;
  stride: number;
}

// Both grips can be running at once. Their owners wait asynchronously, so
// reserve two logical processors and require a positive memory hint.
export function equipmentSlices(hits: number, cores: number, memory?: number) {
  if (hits < 1024 || hits > 4096 || !(cores >= 8 && memory !== undefined && memory >= 8)) return 0;
  return cores >= 10 ? 4 : 3;
}

function sample(worker: Worker, input: SliceInput) {
  return new Promise<Uint8Array>((resolve, reject) => {
    worker.onmessage = ({ data }: MessageEvent<Uint8Array | null>) => {
      if (data instanceof Uint8Array && data.length % 2 === 0) resolve(data);
      else reject();
    };
    worker.onerror = event => { event.preventDefault(); reject(); };
    worker.onmessageerror = () => reject();
    startWorkerJob(worker, input);
  });
}

// All workers are single-use, with the same immutable source, profile and grip.
// Interleave pairs of choices by source index, never by completion order.
export async function planGrip(
  input: GripInput,
  conservative: boolean,
  makeWorker = () => new Worker(new URL('./equipment.worker.ts', import.meta.url), { type: 'module' }),
): Promise<Performance> {
  const { plan, profile, slices = 0 } = input;
  if (!slices) return Performance.from_grip_candidate(plan, profile, conservative);
  const workers: Worker[] = [];
  let choices: Uint8Array | undefined;
  try {
    for (let i = 0; i < slices; i++) workers.push(makeWorker());
    const parts = await Promise.all(workers.map((worker, offset) =>
      sample(worker, { plan, profile, conservative, offset, stride: slices })));
    const joined = new Uint8Array(parts.reduce((n, part) => n + part.length, 0));
    for (let i = 0; i < joined.length / 2; i++) {
      const part = parts[i % slices];
      const offset = 2 * Math.floor(i / slices);
      if (offset + 1 >= part.length) throw new Error('Incomplete equipment slice');
      joined[2 * i] = part[offset];
      joined[2 * i + 1] = part[offset + 1];
    }
    choices = joined;
  } catch {
    // An unavailable child only disables this stage of parallel preparation.
  } finally {
    workers.forEach(worker => worker.terminate());
  }
  return Performance.from_grip_candidate(plan, profile, conservative, choices);
}
