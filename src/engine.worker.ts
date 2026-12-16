import { initializeWasm, type WithModule } from './wasm-runtime';
import type { EngineRequest } from './engine-protocol';
import { planInWorker } from './parallel-grip';
self.onmessage = async (event: MessageEvent<WithModule<EngineRequest & {requestId:number}>>) => {
  const { wasmModule, ...request } = event.data;
  try {
    await initializeWasm(wasmModule);
    const json=await planInWorker(request);
    self.postMessage({requestId:request.requestId,ok:true,json});
  } catch (error) { self.postMessage({requestId:request.requestId,ok:false,error:String(error)}); }
};
