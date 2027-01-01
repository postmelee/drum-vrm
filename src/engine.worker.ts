import { Performance } from './wasm/drum_engine';
import { displayBlocks, scoreKey } from './opening-playback';
import { initializeWasm, type WithModule } from './wasm-runtime';
import type { EngineRequest, PreparedResponse } from './engine-protocol';
import type { PoseQuery, PoseReply } from './worker-performance';
import { planInWorker } from './parallel-grip';

function evaluator(response: PreparedResponse, profile: string, hash: string) {
  if (response.workerMemo) {
    try {
      return Performance.from_worker_json(response.prepared, hash, profile, response.workerMemo);
    } catch { /* A bad disposable memo cannot bypass the full validator. */ }
  }
  return Performance.from_prepared_json(response.prepared, hash, profile);
}

// After validation this worker belongs exclusively to the installed player.
// No further planning job can evict its evaluator or intercept its replies.
function serve(player: Performance) {
  self.onmessage = ({data}: MessageEvent<PoseQuery>) => {
    const { id, times, inspect } = data;
    try {
      const frames = times.map(time => ({
        pose: player.evaluate_rig_at(time),
        inspection: inspect ? JSON.parse(player.inspect_pose_at(time)) : undefined,
      }));
      self.postMessage({id,frames} satisfies PoseReply, {transfer:frames.map(f=>f.pose.buffer)});
    } catch (error) {
      self.postMessage({id,error:String(error)} satisfies PoseReply);
    }
  };
}

self.onmessage = async (event: MessageEvent<WithModule<EngineRequest & {requestId:number}>>) => {
  const { wasmModule, ...request } = event.data;
  const {requestId} = request;
  try {
    await initializeWasm(wasmModule);
    const json=await planInWorker(request);
    if (request.kind === 'plan' && request.profile && request.displayScore) {
      const response: PreparedResponse = JSON.parse(json);
      const player = evaluator(response, JSON.stringify(request.profile), request.openingHash ?? '');
      const planJson = player.plan_json();
      const canonical = JSON.parse(planJson);
      const sameAudio = scoreKey(canonical) === request.displayScore;
      for (const block of displayBlocks(canonical, time => player.evaluate_rig_at(time))) {
        self.postMessage({requestId, block}, {transfer:[block.times.buffer, block.poses.buffer]});
      }
      serve(player);
      self.postMessage({requestId, ok:true, editor:{planJson,prepared:response.prepared,sameAudio,failures:response.failures}});
      return;
    }
    self.postMessage({requestId,ok:true,json});
  } catch (error) { self.postMessage({requestId,ok:false,error:String(error)}); }
};
