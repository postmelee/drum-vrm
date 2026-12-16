import init, * as wasm from './wasm/drum_engine';

// Each realm owns an instance. Only immutable compiled code may cross a
// worker boundary, never the current instance, its memory, or a live plan.
let ready: Promise<unknown> | null = null;
let compiled: WebAssembly.Module | undefined;
export type WithModule<T> = T & { wasmModule?: WebAssembly.Module };

export function initializeWasm(module?: WebAssembly.Module): Promise<unknown> {
  ready ??= (module ? init({ module_or_path: module }).catch(() => init()) : init())
    .then(instance => {
      // A locally replayed historical build may predate the module export.
      const code: unknown = 'compiled_module' in wasm && typeof wasm.compiled_module === 'function'
        ? wasm.compiled_module() : undefined;
      if (code instanceof WebAssembly.Module) compiled = code;
      return instance;
    })
    .catch(error => { ready = null; throw error; });
  return ready;
}

// A worker may be needed before the renderer has loaded. Keep that path
// independent and allow hosts that cannot clone a module to fetch normally.
export function startWorkerJob<T extends object>(worker: Worker, job: T) {
  if (compiled) {
    try {
      worker.postMessage({ ...job, wasmModule: compiled });
      return;
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'DataCloneError')) throw error;
    }
  }
  worker.postMessage(job);
}
