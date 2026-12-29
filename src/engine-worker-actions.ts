import { inspect_midi, plan_midi, Performance } from './wasm/drum_engine';
import { applyKitLayout } from './kit-calibration';
import type { EngineRequest, PreparedResponse } from './engine-protocol';
import type { PerformancePlan } from './types';

type PlanningRequest = Extract<EngineRequest, {kind: 'plan' | 'prepare'}>;

export function sourceForPlanning(request: PlanningRequest): PerformancePlan {
  if (request.kind === 'prepare') return request.plan;
  const plan = JSON.parse(plan_midi(request.bytes, JSON.stringify(request.selection)));
  return request.layout ? applyKitLayout(plan, request.layout) : plan;
}

export function preparedResponse(performance: Performance, fresh = false, comparison = performance.grip_comparison?.()): string {
  const response: PreparedResponse = {
    plan: JSON.parse(performance.plan_json()),
    prepared: performance.prepared_json(),
    failures: comparison ? JSON.parse(comparison).failures : undefined,
  };
  // Only the reply to a newly planned MIDI request can carry this data.
  // Deliberately keep it out of Prepared, project files and cache entries.
  if (fresh && response.plan.hits?.length >= 512) response.workerMemo = performance.worker_memo?.();
  return JSON.stringify(response);
}

/** Called only after WASM initialization, in the planning worker. The transfer
 * remains opaque until Rust validates it in the rendering thread. */
export function executeEngineRequest(request: EngineRequest): string {
  if (request.kind === 'inspect') return inspect_midi(request.bytes);
  if (request.kind === 'source') return plan_midi(request.bytes, JSON.stringify(request.selection));
  const plan = JSON.stringify(sourceForPlanning(request));
  const performance = request.profile
    ? Performance.from_json_with_profile(plan, JSON.stringify(request.profile))
    : Performance.from_json(plan);
  try {
    return preparedResponse(performance, request.kind === 'plan');
  } finally {
    performance.free();
  }
}
