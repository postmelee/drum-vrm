import { beforeEach, expect, it, vi } from 'vitest';

const engine = vi.hoisted(() => ({
  init: vi.fn(),
  compiled: vi.fn(),
}));
vi.mock('../src/wasm/drum_engine', () => ({ default: engine.init, compiled_module: engine.compiled }));

const code = new WebAssembly.Module(Uint8Array.of(0, 97, 115, 109, 1, 0, 0, 0));
const message = { kind: 'inspect', requestId: 1, bytes: Uint8Array.of(1, 2, 3) };
beforeEach(() => {
  vi.resetModules();
  engine.init.mockReset().mockResolvedValue({});
  engine.compiled.mockReset().mockReturnValue(code);
});

it('passes only compiled code on startup without changing the score request or its cache key', async () => {
  const { initializeWasm, startWorkerJob } = await import('../src/wasm-runtime');
  const postMessage = vi.fn();
  const worker = { postMessage } as unknown as Worker;
  startWorkerJob(worker, message);
  expect(postMessage.mock.calls[0][0]).toBe(message);
  await Promise.all([initializeWasm(code), initializeWasm()]);
  expect(engine.init).toHaveBeenCalledExactlyOnceWith({ module_or_path: code });
  startWorkerJob(worker, message);
  const job = postMessage.mock.calls[1][0];
  expect(job.wasmModule).toBe(code);
  expect(Object.keys(job).sort()).toEqual([...Object.keys(message), 'wasmModule'].sort());
  expect(message).not.toHaveProperty('wasmModule');
  expect(structuredClone(job).wasmModule).toBeInstanceOf(WebAssembly.Module);
});

it('loads normally on a module mismatch and retries an unclonable job once without code', async () => {
  const { initializeWasm, startWorkerJob } = await import('../src/wasm-runtime');
  engine.init.mockRejectedValueOnce(new WebAssembly.LinkError('missing import'));
  await initializeWasm(code);
  expect(engine.init).toHaveBeenCalledTimes(2);
  expect(engine.init.mock.calls[1]).toEqual([]);
  const postMessage = vi.fn().mockImplementationOnce(() => { throw new DOMException('clone', 'DataCloneError'); });
  const worker = { postMessage } as unknown as Worker;
  startWorkerJob(worker, message);
  expect(postMessage).toHaveBeenCalledTimes(2);
  expect(postMessage.mock.calls[1][0]).toBe(message);
  postMessage.mockImplementationOnce(() => { throw new Error('other'); });
  expect(() => startWorkerJob(worker, message)).toThrow('other');
  expect(postMessage).toHaveBeenCalledTimes(3);
});
