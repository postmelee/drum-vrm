import type { WithModule } from '../src/wasm-runtime';
import type { EngineRequest } from '../src/engine-protocol';
import { executeEngineRequest } from '../src/engine-worker-actions';

// Wall-clock budgets for tests that run the real synchronous WASM planner.
// CI #98 (actions/runs/44929389696) measured 5.1–14.2 s for short transactions,
// 109.3 s for fitted Studio and 144.5 s for two independent four-minute plans.
// Under concurrent load, v28 took 161 s for fitted Studio, 20.27 s for two
// Songsterr plans and 26.04 s for three changed inputs. Budget independent
// short plans separately.
// Ordinary unit tests keep Vitest's default timeout.
export const WASM_SHORT_PLAN_MS = 20_000;
export const WASM_FULL_SCORE_MS = 180_000;

/** Share one immutable real worker response across independent test clients.
 * Only byte-identical requests qualify. Every delivery still goes through
 * the client's request counter, response parser and WASM validation. */
export function workerFixture(request:EngineRequest) {
  const key=JSON.stringify(request),json=executeEngineRequest(request);
  return (input:EngineRequest)=>JSON.stringify(input)===key?json:executeEngineRequest(input);
}

export class LocalWorker {
  onmessage: ((event:MessageEvent)=>void)|null=null;
  onerror: (()=>void)|null=null;
  onmessageerror: (()=>void)|null=null;
  terminated=false;
  constructor(
    private readonly execute=executeEngineRequest,
    private readonly requests:EngineRequest['kind'][]=[],
  ) {}
  terminate(){this.terminated=true;}
  postMessage(request:WithModule<EngineRequest & {requestId:number}>){
    const {requestId,wasmModule: _code,...snapshot}=structuredClone(request);
    this.requests.push(snapshot.kind);
    queueMicrotask(()=>{
      if(this.terminated)return;
      try{
        const json=this.execute(snapshot);
        this.onmessage?.({data:{requestId,ok:true,json}} as MessageEvent);
      }catch(error){this.onmessage?.({data:{requestId,ok:false,error:String(error)}} as MessageEvent);}
    });
  }
}
