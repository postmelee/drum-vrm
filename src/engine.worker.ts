import init from './wasm/drum_engine';
import type { EngineRequest } from './engine-protocol';
import { planInWorker } from './parallel-grip';
self.onmessage = async (event: MessageEvent<EngineRequest & {requestId:number}>) => {
  const request=event.data;
  try {
    await init();
    const json=await planInWorker(request);
    self.postMessage({requestId:request.requestId,ok:true,json});
  } catch (error) { self.postMessage({requestId:request.requestId,ok:false,error:String(error)}); }
};
