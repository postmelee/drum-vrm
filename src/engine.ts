import { assertSameSource, textDigest } from './performance-source';
import { engineMessage } from './engine-messages';
import { msg } from './i18n';
import { WorkerPerformance, type ExactFrame } from './worker-performance';
import { OpeningPlayback, scoreKey } from './opening-playback';
import { OpeningPlayer, Performance, plan_midi, ready_pose } from './wasm/drum_engine';
import { initializeWasm, startWorkerJob } from './wasm-runtime';
import type { KitPiece, KitFitProposal, MidiInfo, PerformancePlan, RigProfile, Selection } from './types';
import { applyKitLayout, sameKitLayout, validateKitLayout } from './kit-calibration';
import type { MountFit } from './kit-layout-presets';
import { FitClient } from './fit-client';
import type { EngineRequest, PreparedResponse, PathFailures } from './engine-protocol';

type Evaluator = Performance | WorkerPerformance;
async function inspectPlayer(player: Evaluator, times: number[]): Promise<ExactFrame[]> {
  if (player instanceof WorkerPerformance) return player.exact(times, true);
  return times.map(time => ({
    pose: player.evaluate_rig_at(time),
    inspection: JSON.parse(player.inspect_pose_at(time)),
  }));
}

interface EditorTransfer { planJson: string; prepared: string; sameAudio: boolean; failures?: PathFailures }

interface PreparedCache {
  failures?: PathFailures;
  keys: string[];
  prepared: string;
  // One immutable MIDI snapshot, only for plans built from original bytes.
  request?: { bytes: Uint8Array; settings: string; midiHash: string };
  // A non-owning identity check. Forked projects only copy the serialized data.
  installed?: Evaluator;
  // Exclusive ownership while the same file is being inspected again.
  detached?: Evaluator;
  // A null candidate borrows the installed evaluator during audio preflight.
  // Only inactive, independently owned candidates may be freed by the cache.
  preflight?: { candidate: Evaluator | null; plan: PerformancePlan };
}

// Demo defaults and the settings panel can assemble the same fields in
// different orders. Preserve array order and all nested values in the key.
export function planningSettings(selection: Selection, profile: RigProfile | null, layout: KitPiece[] | null) {
  return JSON.stringify([selection, profile, layout], (_, value) =>
    value !== null && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]]))
      : value);
}

export class EngineClient {
  // The local design launcher offers one precomputed demo. A miss, rebuild or
  // rejected transfer must always fall through to ordinary MIDI preparation.
  private demo?: { bytes: number[]; settings: string; midiHash: string; prepared: string };
  offerDemo(data: NonNullable<EngineClient['demo']>) { this.demo = structuredClone(data); }
  // The comparison tab may offer this snapshot back through the same
  // bytes, selection, setup and WASM validation as other local demos.
  snapshotDemo() {
    const cache=this.cache;
    if (!cache?.request || cache.preflight || !this.performance || cache.installed!==this.performance) return;
    return {...cache.request,bytes:[...cache.request.bytes],prepared:cache.prepared};
  }
  /** Bind a part to the committed motion without exporting the engine's private
   * worker cache. Project restores and kit refits may lack a MIDI request. */
  private committedMotion(plan: PerformancePlan) {
    const cache = this.cache;
    if (!cache || cache.preflight || this.reject || !this.performance || cache.installed !== this.performance ||
        JSON.stringify(JSON.parse(this.performance.plan_json())) !== JSON.stringify(plan)) {
      throw new Error(msg('Finish preparing this performance first.', '현재 연주 준비를 먼저 완료해 주세요.'));
    }
    return cache.prepared;
  }
  async motionHashFor(plan: PerformancePlan) {
    return textDigest(this.committedMotion(plan));
  }

  /** Real-time worker previews can interpolate. The path fitter needs exact
   * random access, including the adaptive samples in between display frames. */
  async withRigEvaluator<T>(plan: PerformancePlan, work: (evaluate: (t: number) => Float32Array) => Promise<T>): Promise<T> {
    const prepared = this.committedMotion(plan);
    const current = this.performance!;
    if (!(current instanceof WorkerPerformance)) return work(t => current.evaluate_rig_at(t));
    const exact = Performance.from_prepared_json(prepared, plan.midiHash ?? '',
      this.profile ? JSON.stringify(this.profile) : '');
    try { return await work(t => exact.evaluate_rig_at(t)); }
    finally { exact.free(); }
  }
  private readonly fitter = new FitClient();
  private worker: Worker | null = null;
  private reject: ((reason: Error) => void) | null = null;
  private generation = 0;
  private requestId = 0;
  private performance: Evaluator | null = null;
  private sourcePlan: PerformancePlan | null = null;
  private profile: RigProfile | null = null;
  private layout: KitPiece[] | null = null;
  private cache: PreparedCache | null = null;
  private installedFailures?: PathFailures;
  get pathFailures() { return this.installedFailures; }
  // Only a committed hardware change may park a previous player. It is never
  // transferred to another project or used by the ordinary prepared cache.
  private hardwareUndo?: { failures?: PathFailures; player: Evaluator; source: PerformancePlan; profile: RigProfile; kit: KitPiece[] };
  releaseHardwareUndo() {
    this.hardwareUndo?.player.free();
    this.hardwareUndo = undefined;
  }
  constructor(private readonly createWorker=()=>new Worker(new URL('./engine.worker.ts',import.meta.url),{type:'module'})) {}

  /** Reopening in this tab still validates the original assets and builds an
   * independent evaluator. Only the last completed worker response can be
   * reused, subject to the same exact input key as an ordinary restoration. */
  forkForProject(): EngineClient {
    const next = new EngineClient(this.createWorker);
    if (this.cache && !this.cache.preflight && this.performance) {
      if (this.sourcePlan) this.ensureKeys(this.cache,this.sourcePlan);
      next.cache = { keys: [...this.cache.keys], prepared: this.cache.prepared, request: this.cache.request, failures: this.cache.failures };
    }
    return next;
  }

  async fitKit(profile: RigProfile, kit: readonly KitPiece[], mounting?: MountFit): Promise<KitFitProposal> { return this.fitter.fit(profile,validateKitLayout(kit),mounting); }
  cancelFit() { this.fitter.cancel(); }
  private async initialize() {
    await initializeWasm();
  }
  async readyPose(profile: RigProfile, kit: readonly KitPiece[]): Promise<Float32Array> {
    await this.initialize();
    return ready_pose(JSON.stringify(profile),JSON.stringify(validateKitLayout(kit)));
  }
  setProfile(profile: RigProfile) { return this.setSetup(profile,this.layout); }
  private assertCurrent(generation:number) {
    if(generation!==this.generation)throw new DOMException(msg("Preparation canceled.", "준비를 취소했습니다."),'AbortError');
  }
  private stopWorker() {
    this.worker?.terminate();this.worker=null;
    const reject=this.reject;this.reject=null;reject?.(new DOMException(msg("Preparation canceled.", "준비를 취소했습니다."),'AbortError'));
  }
  private clearCache() {
    this.cache?.preflight?.candidate?.free();
    this.cache?.detached?.free();
    this.cache=null;
  }
  private install(candidate:Evaluator,cache:PreparedCache) {
    this.performance?.free();
    this.performance=candidate;
    cache.installed=candidate;
    this.installedFailures = cache.failures;
  }
  /** A late audio failure must never discard a newer request's candidate. */
  discardPreflight(plan:PerformancePlan) {
    if(this.cache?.preflight?.plan===plan)this.clearCache();
  }
  private begin(restoring=false) {
    if(this.reject)this.stopWorker();
    if(!restoring&&this.cache?.preflight)this.clearCache();
    return ++this.generation;
  }
  cancel() { ++this.generation;this.stopWorker();this.clearCache(); }
  private request<T>(payload:EngineRequest,generation:number,stream?:{
    opening: OpeningPlayback; accept: (worker: Worker, transfer: EditorTransfer) => T;
  }):Promise<T> {
    this.assertCurrent(generation);
    const requestId=++this.requestId;
    return new Promise((resolve,reject)=>{
      const firstRequest = !this.worker;
      const worker=this.worker??this.createWorker();this.worker=worker;this.reject=reject;
      const done=()=>{if(this.worker===worker)this.reject=null;};
      const fail=(error:Error)=>{if(this.worker!==worker)return;worker.terminate();this.worker=null;this.reject=null;reject(error);};
      worker.onmessage=({data})=>{
        if(this.worker!==worker||generation!==this.generation)return;
        if(!data||data.requestId!==requestId)return;
        if (stream && data.ok !== false) {
          try {
            if (data.block) { stream.opening.append(data.block); return; }
            if (!data.ok || !data.editor) throw new Error('Missing validated performance');
            const result = stream.accept(worker, data.editor);
            done();
            this.worker = null; // The editor owns this worker until freed.
            resolve(result);
          } catch (error) { fail(error instanceof Error ? error : new Error(String(error))); }
          return;
        }
        done();
        try{if(data.ok)resolve(JSON.parse(data.json));else reject(new Error(engineMessage(data.error)));}catch(error){reject(error);}
      };
      worker.onerror=()=>fail(new Error(msg("The analysis engine could not run. Try again.", "분석 엔진을 실행하지 못했습니다. 다시 시도해 주세요.")));
      worker.onmessageerror=()=>fail(new Error(msg("The analysis engine response could not be read. Try again.", "분석 엔진 응답을 읽지 못했습니다. 다시 시도해 주세요.")));
      try {
        const job = {...payload, requestId};
        if (firstRequest) startWorkerJob(worker, job);
        else worker.postMessage(job);
      } catch(error) { fail(error instanceof Error ? error : new Error(String(error))); }
    });
  }
  inspect(bytes:Uint8Array){return this.request<MidiInfo>({kind:'inspect',bytes},this.begin());}
  async validateProjectSource(bytes:Uint8Array,selection:Selection,stored:PerformancePlan):Promise<void> {
    const generation=this.begin(),parsed=await this.request<PerformancePlan>({kind:'source',bytes,selection},generation);this.assertCurrent(generation);
    assertSameSource(parsed,stored);
  }
  private key(plan:PerformancePlan,profile:RigProfile|null){return JSON.stringify([plan,profile]);}
  private async prepareEvaluator(source:PerformancePlan,profile:RigProfile|null,generation:number) {
    const key=this.key(source,profile);
    if (this.cache && this.sourcePlan) this.ensureKeys(this.cache,this.sourcePlan);
    const cached=this.cache?.keys.includes(key)?this.cache:null;
    // A failed replacement must not leave an unrelated candidate available.
    if(!cached)this.clearCache();
    const {prepared, failures}=cached??await this.request<PreparedResponse>({kind:'prepare',plan:source,profile},generation);
    if(!cached){this.assertCurrent(generation);await this.initialize();this.assertCurrent(generation);}
    // Take exclusive ownership before yielding again. A canceled caller frees
    // the claimed instance, never the active evaluator or a newer preflight.
    let candidate=cached?.preflight?.candidate ?? cached?.detached;
    if(cached){delete cached.preflight;delete cached.detached;}
    try{
      candidate??=Performance.from_prepared_json(prepared,source.midiHash??'',profile?JSON.stringify(profile):'');
      // Read the canonical plan even if the caller edited its preflight copy.
      const plan=JSON.parse(candidate.plan_json()) as PerformancePlan;
      const cache:PreparedCache=cached??{keys:[key,this.key(plan,profile)],prepared,failures};
      this.cache=cache;
      return {candidate,plan,cache};
    }catch(error){candidate?.free();if(generation===this.generation)this.clearCache();throw error;}
  }
  /** Expensive planning completes in a worker before the scene is changed.
   * Commit is synchronous and rejects a canceled/superseded candidate. */
  async prepareSetup(profile:RigProfile,layout:readonly KitPiece[]|null, hardware?: 'change' | 'restore') {
    const generation=this.begin(),validated=layout?validateKitLayout(layout):null,nextProfile=structuredClone(profile);
    const saved = this.hardwareUndo;
    const returning = hardware === 'restore' && saved && saved.source === this.sourcePlan && validated
      && sameKitLayout(saved.kit, validated) && JSON.stringify(saved.profile) === JSON.stringify(nextProfile) ? saved : undefined;
    const source = returning ? null : this.sourcePlan && validated ? applyKitLayout(this.sourcePlan,validated) : this.sourcePlan;
    const prepared=source?await this.prepareEvaluator(source,nextProfile,generation):null;
    try{this.assertCurrent(generation);}catch(error){prepared?.candidate.free();throw error;}
    let pending=true;
    const dispose = () => {
      if (!pending) return;
      pending = false;
      prepared?.candidate.free();
      if (hardware && prepared && this.cache === prepared.cache && generation === this.generation) this.clearCache();
    };
    const assertReady = () => {
      if(!pending)throw new Error('Prepared setup already consumed');
      this.assertCurrent(generation);
      if (returning && returning !== this.hardwareUndo) throw new DOMException('Expired setup', 'AbortError');
    };
    const plan: PerformancePlan | null = returning ? JSON.parse(returning.player.plan_json()) : prepared?.plan ?? null;
    return {
      plan,
      assertReady,
      failures: returning?.failures ?? prepared?.cache.failures,
      inspect: async (times: number[]): Promise<ExactFrame[]> => {
        assertReady();
        const player = prepared?.candidate;
        if (!player) throw new Error('No staged performance');
        const result = await inspectPlayer(player, times);
        assertReady();
        return result;
      },
      // Test the proposed rig at the paused playhead before releasing the old one.
      evaluate:(time:number)=>{
        assertReady();
        return (returning?.player ?? prepared?.candidate)?.evaluate_rig_at(time);
      },
      commit:()=>{
        try{assertReady();}catch(error){dispose();throw error;}
        pending = false;
        if (returning) {
          this.clearCache();
          this.performance?.free();
          this.performance = returning.player;
          this.installedFailures = returning.failures;
          this.hardwareUndo = undefined;
        } else {
          if (hardware) this.releaseHardwareUndo();
          if (hardware === 'change' && prepared && this.performance && this.sourcePlan && this.profile && this.layout) {
            this.hardwareUndo = { failures: this.installedFailures, player: this.performance, source: this.sourcePlan, profile: this.profile, kit: this.layout };
            this.performance = null;
          }
          if(prepared)this.install(prepared.candidate,prepared.cache);
        }
        this.profile=nextProfile;this.layout=validated;
        return plan;
      },dispose,
    };
  }
  async setSetup(profile:RigProfile,layout:readonly KitPiece[]|null){return (await this.prepareSetup(profile,layout)).commit();}
  /** Never put an opening evaluator in the prepared cache. Source parsing
   * and assignment are shared with ordinary planning, including overrides. */
  async opening(bytes: Uint8Array, selection: Selection) {
    if (!this.profile || this.performance || this.cache?.detached || this.demo) return;
    const generation = this.generation;
    await this.initialize();
    this.assertCurrent(generation);
    let player: OpeningPlayer | undefined;
    try {
      const source: PerformancePlan = JSON.parse(plan_midi(bytes, JSON.stringify(selection)));
      if (source.hits.length < 512) return;
      const plan = this.layout ? applyKitLayout(source, this.layout) : source;
      player = new OpeningPlayer(JSON.stringify(plan), JSON.stringify(this.profile));
      const opening = new OpeningPlayback(JSON.parse(player.plan_json()), player);
      opening.evaluate(-.5);
      return opening;
    } catch {
      player?.free();
      // Optional fast start never substitutes its failure for the full error.
      return;
    }
  }

  refine(bytes: Uint8Array, selection: Selection, opening: OpeningPlayback) {
    const generation = this.begin();
    const profile = structuredClone(this.profile), layout = structuredClone(this.layout);
    const snapshot = Uint8Array.from(bytes);
    const settings = planningSettings(selection, profile, layout);
    const hash = opening.plan.midiHash;
    if (!profile || !hash) throw new Error('Missing opening identity');
    this.clearCache();
    return this.request({
      kind:'plan', bytes:snapshot, selection:structuredClone(selection), profile, layout,
      displayScore:scoreKey(opening.plan), openingHash:hash,
    }, generation, {
      opening,
      accept: (worker, {planJson, prepared, sameAudio, failures}) => {
        const plan: PerformancePlan = JSON.parse(planJson);
        if (!prepared || plan.midiHash !== hash || plan.calibrationId !== profile.id ||
            !opening.track.complete(plan)) throw new Error('Invalid editor transfer');
        // No main-thread deserialization of the large prepared tracks. Build
        // restoration keys only if a later operation asks to reuse this plan.
        this.sourcePlan = structuredClone(plan);
        this.cache = {keys:[], prepared, failures, request:{bytes:snapshot,settings,midiHash:hash}};
        this.install(new WorkerPerformance(worker, opening.track, planJson), this.cache);
        return {plan, sameAudio};
      },
    });
  }

  private ensureKeys(cache: PreparedCache, plan: PerformancePlan) {
    if (cache.keys.length) return;
    cache.keys.push(this.key(plan,this.profile));
    if (this.layout) cache.keys.push(this.key(applyKitLayout(plan,this.layout),this.profile));
  }

  async plan(bytes:Uint8Array,selection:Selection,commit=true,onWorkerPlan?:(draft:PerformancePlan)=>Promise<void>|void) {
    const demo=this.demo;
    this.demo=undefined;
    const generation=this.begin(),profile=this.profile?structuredClone(this.profile):null,layout=this.layout?structuredClone(this.layout):null;
    const settings=planningSettings(selection,profile,layout);
    const previous=this.cache?.request;
    // The caller can mutate a file buffer or selection after yielding. Never
    // compare by object identity or use only the MIDI hash as a cache key.
    const reuse=previous && previous.settings===settings && previous.bytes.length===bytes.length
      && previous.bytes.every((value,index)=>bytes[index]===value);
    const active=this.cache;
    if(reuse && active?.detached){
      // The original MIDI and the complete normalized settings both match.
      // No active pose is exposed until the usual audio preflight commits.
      const candidate=active.detached;
      await this.initialize();this.assertCurrent(generation);
      try{
        const plan=JSON.parse(candidate.plan_json()) as PerformancePlan;
        this.ensureKeys(active,plan);
        if(commit){
          this.sourcePlan=structuredClone(plan);
          this.install(candidate,active);
        }else active.preflight={candidate,plan};
        delete active.detached;
        return plan;
      }catch(error){this.clearCache();throw error;}
    }
    if(reuse && this.performance && active?.installed===this.performance){
      await this.initialize();this.assertCurrent(generation);
      try{
        // The caller owns its copy, including during audio generation.
        const plan=JSON.parse(this.performance.plan_json()) as PerformancePlan;
        this.ensureKeys(active,plan);
        if(commit)this.sourcePlan=structuredClone(plan);
        else active.preflight={candidate:null,plan};
        return plan;
      }catch(error){this.clearCache();throw error;}
    }
    const snapshot=reuse?previous.bytes:Uint8Array.from(bytes);
    const directives=structuredClone(selection);
    const cached=reuse?this.cache:undefined;
    this.clearCache();
    let candidate:Performance|null=null;
    if(!cached && demo?.settings===settings && Array.isArray(demo.bytes)
        && demo.bytes.length===snapshot.length && snapshot.every((b,i)=>b===demo.bytes[i])){
      await this.initialize();this.assertCurrent(generation);
      try{
        const source=JSON.parse(plan_midi(snapshot,JSON.stringify(directives))) as PerformancePlan;
        if(source.midiHash && source.midiHash===demo.midiHash){
          candidate=Performance.from_prepared_json(demo.prepared,source.midiHash,profile?JSON.stringify(profile):'');
        }
      }catch{ /* Fall back to the worker, including across WASM revisions. */ }
    }
    const response=candidate && demo ? {prepared:demo.prepared,plan:{midiHash:demo.midiHash},failures:undefined}
      : cached && previous ? {prepared:cached.prepared,plan:{midiHash:previous.midiHash},failures:cached.failures}
      : await this.request<PreparedResponse>({kind:'plan',bytes:snapshot,selection:directives,profile,layout},generation);
    try{
      this.assertCurrent(generation);await this.initialize();this.assertCurrent(generation);
      const midiHash=response.plan.midiHash??'';
      // Allow speculative work on the worker's copy while WASM validates
      // the transfer. Only the canonical evaluator plan can be committed.
      if(onWorkerPlan && 'hits' in response.plan){
        // Synchronous evaluator installation can otherwise block the
        // browser from starting another worker until validation finishes.
        await onWorkerPlan(response.plan);
        this.assertCurrent(generation);
      }
      const expectedProfile=profile?JSON.stringify(profile):'';
      if ('workerMemo' in response && typeof response.workerMemo === 'string'
          && typeof Performance.from_worker_json === 'function') {
        try {
          candidate=Performance.from_worker_json(response.prepared,midiHash,expectedProfile,response.workerMemo);
        } catch {
          // Stale or invalid supplemental data must not affect the ordinary
          // prepared validation, its errors, or cancellation semantics.
        }
      }
      candidate??=Performance.from_prepared_json(response.prepared,midiHash,expectedProfile);
      const plan=JSON.parse(candidate.plan_json()) as PerformancePlan;
      // restorePlan resets derived targets to the requested kit anchors before
      // replanning. That exact input is another representation of this already
      // validated candidate, including all source, geometry and body fields.
      // Keep the captured request layout: Rust's resulting kit may add fields.
      const keys=[this.key(plan,profile)];
      if(layout)keys.push(this.key(applyKitLayout(plan,layout),profile));
      this.cache={keys,prepared:response.prepared,failures:response.failures,request:{bytes:snapshot,settings,midiHash:plan.midiHash??''}};
      if(commit){this.sourcePlan=structuredClone(plan);this.install(candidate,this.cache);}
      else this.cache.preflight={candidate,plan};
      return plan;
    }catch(error){candidate?.free();if(generation===this.generation)this.clearCache();throw error;}
  }
  /** Exact saved/source plans are rebuilt in the worker, never automatically fit.
   * Reuse an unchanged prepared candidate after file/audio preflight. */
  async restorePlan(plan:PerformancePlan,profile:RigProfile,layout:readonly KitPiece[],commit=true):Promise<PerformancePlan> {
    // applyKitLayout replaces targets, but retains nested source/directive data.
    // Capture all of it before yielding so the installed evaluator and future
    // setup replans cannot observe different versions of a caller-owned plan.
    const generation=this.begin(true);
    let candidate:Evaluator|undefined;
    try{
      const kit=validateKitLayout(layout),source=applyKitLayout(structuredClone(plan),kit),nextProfile=structuredClone(profile);
      const active=this.cache;
      let restored:PerformancePlan,cache:PreparedCache;
      if(this.performance && active?.installed===this.performance && active.preflight?.candidate===null
          && active.keys.includes(this.key(source,nextProfile))){
        // Claim the marker before yielding. Cancellation can invalidate the
        // transaction, but the running evaluator remains owned by this client.
        delete active.preflight;
        await this.initialize();this.assertCurrent(generation);
        restored=JSON.parse(this.performance.plan_json()) as PerformancePlan;
        cache=active;
      }else{
        const prepared=await this.prepareEvaluator(source,nextProfile,generation);
        candidate=prepared.candidate;
        this.assertCurrent(generation);
        restored=prepared.plan;
        cache=prepared.cache;
      }
      if(source.engineVersion!==restored.engineVersion||source.plannerVersion!==restored.plannerVersion)throw new Error(msg("The project uses a different engine version. Prepare the original MIDI again.", "프로젝트 엔진 버전이 다릅니다. 원본 MIDI를 다시 준비해 주세요."));
      if(commit){if(candidate)this.install(candidate,cache);this.sourcePlan=source;this.profile=nextProfile;this.layout=kit;}
      else cache.preflight={candidate:candidate??null,plan:restored};
      return restored;
    }catch(error){candidate?.free();if(generation===this.generation)this.clearCache();throw error;}
  }
  get workerBacked() { return this.performance instanceof WorkerPerformance; }
  evaluate(time:number) {
    const current = this.performance;
    return this.profile || current instanceof WorkerPerformance
      ? current?.evaluate_rig_at(time) : current?.evaluate_at(time);
  }

  async inspectLayout(times: number[]) {
    const active = this.performance;
    if (!active) throw new Error('No active performance');
    const samples = await inspectPlayer(active, times);
    if (active !== this.performance) throw new DOMException('Evaluation canceled', 'AbortError');
    return samples;
  }

  /** Never use display samples for review or the export shutter. */
  async exact(times: number[], inspect = false): Promise<ExactFrame[]> {
    const current = this.performance;
    if (!current) throw new Error('No active performance');
    if (current instanceof WorkerPerformance) {
      const frames = await current.exact(times, inspect);
      if (current !== this.performance) throw new DOMException('Evaluation canceled', 'AbortError');
      return frames;
    }
    return times.map(time => ({
      pose: this.profile ? current.evaluate_rig_at(time) : current.evaluate_at(time),
      inspection: inspect ? JSON.parse(current.inspect_pose_at(time)) : undefined,
    }));
  }
  beginMidiImport(bytes: Uint8Array) {
    const cache=this.cache;
    const previous=cache?.request?.bytes;
    if(!this.performance || cache?.installed!==this.performance || cache.preflight || this.reject
        || !previous || previous.length!==bytes.length || !previous.every((b,i)=>b===bytes[i])){
      this.clearPerformance();
      return;
    }
    ++this.generation;
    cache.detached=this.performance;
    delete cache.installed;
    this.performance=null;
    this.sourcePlan=null;
  }
  clearPerformance(){this.installedFailures=undefined;this.releaseHardwareUndo();this.cancel();this.performance?.free();this.performance=null;this.sourcePlan=null;}
  dispose(){this.cancel();this.fitter.dispose();this.clearPerformance();}
}
