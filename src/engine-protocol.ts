import type { KitPiece, PerformancePlan, RigProfile, Selection } from './types';

export type EngineRequest =
  | { kind: 'inspect'; bytes: Uint8Array }
  | { kind: 'source'; bytes: Uint8Array; selection: Selection }
  | { kind: 'plan'; displayScore?: string; openingHash?: string; bytes: Uint8Array; selection: Selection; profile: RigProfile | null; layout: KitPiece[] | null }
  | { kind: 'prepare'; plan: PerformancePlan; profile: RigProfile | null };
// Fresh, selected Rust planner evidence. A deserialized player alone does
// not carry these counts. They never become part of the saved project.
export type PathFailures = Readonly<Record<string, readonly [number, number | null]>>;
export interface PreparedResponse { plan: PerformancePlan; prepared: string; workerMemo?: string; failures?: PathFailures }
