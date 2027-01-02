import { readFileSync } from 'node:fs';
import { beforeAll, expect, it, vi } from 'vitest';
import { EngineClient, planningSettings } from '../src/engine';
import { LocalWorker, workerFixture, WASM_SHORT_PLAN_MS } from './wasm-integration';
import type { EngineRequest } from '../src/engine-protocol';
import { makeDemo } from '../src/demo';
import { NativeHumanoidRigAdapter } from '../src/rig-humanoid';
import { initSync, OpeningPlayer, Performance, plan_midi } from '../src/wasm/drum_engine';
import type { PerformancePlan, Selection } from '../src/types';

let execute:ReturnType<typeof workerFixture>;
beforeAll(()=>{
  initSync({module:readFileSync(new URL('../src/wasm/drum_engine_bg.wasm',import.meta.url))});
  const {rig,bytes,selection,profile,kit}=inputs();
  try{execute=workerFixture({kind:'plan',bytes,selection,profile,layout:kit});}
  finally{rig.dispose();}
},WASM_SHORT_PLAN_MS);

function inputs(){
  const rig=new NativeHumanoidRigAdapter(),profile=rig.getProfile();
  delete profile.bodyGeometry; // Geometry serialization has its own tests.
  const bytes=makeDemo(4),selection:Selection={tracks:[1],channel:9};
  const raw=JSON.parse(plan_midi(bytes,JSON.stringify(selection))) as PerformancePlan;
  const kit=raw.kit.map(piece=>{const next=structuredClone(piece);if(next.id!=='crashRight')delete next.instrument;return next;});
  return {rig,profile,bytes,selection,kit};
}

// Record every request, including repeated inputs and idle worker reuse.
function fixture(){
  const requests:EngineRequest['kind'][]=[];
  const engine=new EngineClient(()=>new LocalWorker(execute,requests) as unknown as Worker);
  return {requests,engine,...inputs()};
}

it('fingerprints only the committed evaluator across project restores', async () => {
  const {engine, rig, bytes, selection, profile, kit} = fixture();
  try {
    await engine.setSetup(profile,kit);
    const candidate = await engine.plan(bytes,selection,false);
    await expect(engine.motionHashFor(candidate)).rejects.toThrow();
    const plan = await engine.restorePlan(candidate,profile,kit);
    const hash = await engine.motionHashFor(plan);
    const times = [.415, .731, .017, .415];
    const samples = await engine.withRigEvaluator(plan, async evaluate => times.map(evaluate));
    expect(samples).toEqual((await engine.exact(times)).map(frame => frame.pose));
    await expect(engine.withRigEvaluator({ ...plan, duration: plan.duration + 2 }, async () => null)).rejects.toThrow();
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    await expect(engine.motionHashFor({ ...plan, duration: plan.duration + 1 })).rejects.toThrow();
    const other = engine.forkForProject();
    try {
      await expect(other.motionHashFor(plan)).rejects.toThrow();
      const reopened = await other.restorePlan(structuredClone(plan),profile,kit);
      expect(await other.motionHashFor(reopened)).toBe(hash);
      other.clearPerformance();
      await expect(other.motionHashFor(reopened)).rejects.toThrow();
    } finally { other.dispose(); }
    expect(await engine.motionHashFor(plan)).toBe(hash);
  } finally { engine.dispose(); rig.dispose(); }
}, WASM_SHORT_PLAN_MS);

it('accepts only a matching, validated landing performance and falls back to the worker', async () => {
  const { requests, rig, profile, kit, bytes, selection, engine } = fixture();
  try {
    const { plan, prepared } = JSON.parse(execute({ kind: 'plan', bytes, selection, profile, layout: kit }));
    const demo = { prepared, bytes: [...bytes], midiHash: plan.midiHash, settings: planningSettings(selection, profile, kit) };
    await engine.setSetup(profile, kit);
    engine.offerDemo(demo);
    const candidate = await engine.plan(bytes, selection, false);
    expect(engine.evaluate(.5)).toBeUndefined();
    expect(await engine.restorePlan(candidate, profile, kit)).toEqual(plan);
    const pose = engine.evaluate(.5);
    expect(pose).toBeDefined();
    expect(requests).toEqual([]);
    for (const invalid of [{ prepared: 'broken' }, { bytes: [...bytes].reverse() }, { settings: 'other' }, { midiHash: 'wrong' }]) {
      engine.clearPerformance();
      engine.offerDemo({ ...demo, ...invalid });
      await engine.plan(bytes, selection);
      expect(requests.splice(0)).toEqual(['plan']);
      expect(engine.evaluate(.5)).toEqual(pose);
    }
  } finally { engine.dispose(); rig.dispose(); }
}, WASM_SHORT_PLAN_MS);

it('discards a rejected live worker memo without caching it or relaxing prepared validation',async()=>{
  const {rig,profile,kit,bytes,selection}=inputs();
  const send=(request:EngineRequest)=>JSON.stringify({...JSON.parse(execute(request)),workerMemo:'damaged'});
  const engine=new EngineClient(()=>new LocalWorker(send) as unknown as Worker);
  const live=vi.spyOn(Performance,'from_worker_json');
  const ordinary=vi.spyOn(Performance,'from_prepared_json');
  try {
    await engine.setSetup(profile,kit);
    const first=await engine.plan(bytes,selection);
    expect(live).toHaveBeenCalledOnce();
    expect(ordinary).toHaveBeenCalledOnce();
    expect(await engine.plan(bytes,selection)).toEqual(first);
    const fork=engine.forkForProject();
    try {
      await fork.setSetup(profile,kit);
      expect(await fork.plan(bytes,selection)).toEqual(first);
      expect(live).toHaveBeenCalledOnce();
      expect(ordinary).toHaveBeenCalledTimes(2);
    }finally{fork.dispose();}
  }finally{ordinary.mockRestore();live.mockRestore();engine.dispose();rig.dispose();}
});

it('reuses a byte-identical planning request and snapshots mutable inputs before yielding', async () => {
  const {requests,rig,profile,bytes,selection,kit,engine}=fixture();
  try {
    await engine.setSetup(profile,kit);
    const copy=bytes.slice(), original=structuredClone(selection);
    const pending=engine.plan(bytes,selection);
    bytes[0]=0; selection.channel=null;
    const first=await pending;
    const candidate=await engine.plan(copy,{channel:original.channel,tracks:original.tracks},false);
    expect(candidate).toEqual(first);
    expect(await engine.restorePlan(candidate,profile,kit)).toEqual(first);
    expect(requests).toEqual(['plan']);
    await engine.plan(copy,selection);
    expect(requests).toEqual(['plan','plan']);
    await expect(engine.plan(bytes,selection)).rejects.toThrow();
    expect(requests).toEqual(['plan','plan','plan']);
    expect(engine.evaluate(.5)).toBeDefined();
  } finally { engine.dispose();rig.dispose(); }
},2*WASM_SHORT_PLAN_MS);

it('replays the same demo through audio preflight without reconstructing or freeing the active evaluator',async()=>{
  const {requests,rig,profile,bytes,selection,kit,engine}=fixture();
  const restore=vi.spyOn(Performance,'from_prepared_json');
  try{
    await engine.setSetup(profile,kit);
    const preview=vi.fn((draft:PerformancePlan)=>{
      expect(restore).not.toHaveBeenCalled();
    });
    const first=await engine.plan(bytes,selection,false,preview);
    expect(preview).toHaveBeenCalledOnce();
    expect(preview.mock.calls[0][0]).toEqual(first);
    const original=await engine.restorePlan(first,profile,kit);
    const live:Performance=restore.mock.results[0].value;
    const free=vi.spyOn(live,'free');
    const pose=engine.evaluate(.5);
    await engine.inspect(bytes.slice());
    const warm=await engine.plan(bytes.slice(),{channel:9,tracks:[1]},false,preview);
    expect(preview).toHaveBeenCalledOnce();
    expect(warm).toEqual(original);
    expect(warm).not.toBe(original);
    expect(engine.evaluate(.5)).toEqual(pose);
    const pending=engine.restorePlan(warm,profile,kit);
    warm.sourceEvents!.length=0;
    expect(await pending).toEqual(original);
    expect(await engine.plan(bytes,selection)).toEqual(original);
    expect(requests).toEqual(['plan','inspect']);
    expect(restore).toHaveBeenCalledOnce();
    expect(free).not.toHaveBeenCalled();
    engine.clearPerformance();
    expect(free).toHaveBeenCalledOnce();
    expect(engine.evaluate(.5)).toBeUndefined();
    await engine.plan(bytes,selection);
    expect(restore).toHaveBeenCalledTimes(2);
    expect(requests).toEqual(['plan','inspect','plan']);
  }finally{restore.mockRestore();engine.dispose();rig.dispose();}
});

it('keeps playback intact when a borrowed preflight is abandoned, canceled or fails',async()=>{
  const {rig,profile,bytes,selection,kit,engine}=fixture();
  const restore=vi.spyOn(Performance,'from_prepared_json');
  try{
    await engine.setSetup(profile,kit);
    for(const action of ['discard','cancel','changed profile','error']){
      await engine.plan(bytes,selection);
      const live:Performance=restore.mock.results.at(-1)!.value;
      const free=vi.spyOn(live,'free');
      const pose=engine.evaluate(.5);
      const candidate=await engine.plan(bytes,selection,false);
      if(action==='discard')engine.discardPreflight(candidate);
      else if(action==='cancel'){
        const pending=engine.restorePlan(candidate,profile,kit);
        engine.cancel();
        await expect(pending).rejects.toMatchObject({name:'AbortError'});
      }else if(action==='changed profile'){
        const invalid=structuredClone(profile);
        invalid.lengths[0][0]=-1;
        await expect(engine.restorePlan(candidate,invalid,kit)).rejects.toThrow();
      }else{
        vi.spyOn(live,'plan_json').mockReturnValueOnce('{');
        await expect(engine.restorePlan(candidate,profile,kit)).rejects.toThrow(SyntaxError);
      }
      expect(free).not.toHaveBeenCalled();
      expect(engine.evaluate(.5)).toEqual(pose);
      engine.clearPerformance();
      expect(free).toHaveBeenCalledOnce();
    }
  }finally{restore.mockRestore();engine.dispose();rig.dispose();}
});

it('reopens a matching project in the same tab without sharing the live evaluator',async()=>{
  const {requests,rig,profile,bytes,selection,kit,engine}=fixture();
  try{
    await engine.setSetup(profile,kit);
    const plan=await engine.plan(bytes,selection,false);
    await engine.restorePlan(plan,profile,kit);
    const expected=engine.evaluate(.5)!;
    const project=engine.forkForProject();
    try{
      expect(project.evaluate(.5)).toBeUndefined();
      await project.validateProjectSource(bytes,selection,plan);
      const saved=JSON.parse(JSON.stringify(plan));
      expect(await project.restorePlan(saved,profile,kit)).toEqual(plan);
      expect(project.evaluate(.5)).toEqual(expected);
      expect(requests).toEqual(['plan','source']);
    }finally{project.dispose();}
    expect(engine.evaluate(.5)).toEqual(expected);
  }finally{engine.dispose();rig.dispose();}
});

it('installs the same finalized candidate without repeating planning after audio preflight',async()=>{
  const {requests,rig,profile,bytes,selection,kit,engine}=fixture();
  try{
    await engine.setSetup(profile,kit);
    const candidate=await engine.plan(bytes,selection,false);
    expect(engine.evaluate(.5)).toBeUndefined();
    // Resolved articulation points differ from the anchors restorePlan accepts.
    expect(candidate.hits.some(hit=>JSON.stringify(hit.target)!==JSON.stringify(kit.find(piece=>piece.id===(hit.pieceId??hit.instrument))!.position))).toBe(true);
    expect(candidate.kit.every(piece=>piece.instrument!==undefined)).toBe(true);
    const committed=await engine.restorePlan(candidate,profile,kit);
    expect(requests).toEqual(['plan']);
    expect(committed).toEqual(candidate);
    const pose=Array.from(engine.evaluate(.5)!);
    engine.evaluate(.9);engine.evaluate(.1);
    expect(Array.from(engine.evaluate(.5)!)).toEqual(pose);
  }finally{engine.dispose();rig.dispose();}
});

it('parks one player for an exact hardware undo, survives canceled commits, and releases it on invalidation', async () => {
  const { requests, rig, profile, bytes, selection, kit, engine } = fixture();
  try {
    await engine.setSetup(profile, kit);
    const original = await engine.plan(bytes, selection);
    const pose = engine.evaluate(.5);
    const next = await engine.prepareSetup(profile, kit, 'change');
    next.commit();
    const count = requests.length;
    const stale = await engine.prepareSetup(profile, kit, 'restore');
    engine.cancel();
    expect(() => stale.commit()).toThrow();
    stale.dispose();
    const undo = await engine.prepareSetup(profile, kit, 'restore');
    expect(undo.evaluate(.5)).toEqual(pose);
    expect(undo.commit()).toEqual(original);
    expect(requests).toHaveLength(count);
    expect(engine.evaluate(.5)).toEqual(pose);
    const again = await engine.prepareSetup(profile, kit, 'change');
    again.commit();
    const expired = await engine.prepareSetup(profile, kit, 'restore');
    engine.releaseHardwareUndo();
    expect(() => expired.commit()).toThrow();
    expect(engine.evaluate(.5)).toEqual(pose);
  } finally { engine.dispose(); rig.dispose(); }
}, WASM_SHORT_PLAN_MS);

it('checks the proposed playhead pose without replacing the active performance',async()=>{
  const {rig,profile,bytes,selection,kit,engine}=fixture();
  try{
    await engine.setSetup(profile,kit);
    await engine.plan(bytes,selection);
    const before=engine.evaluate(.5);
    const staged=await engine.prepareSetup(profile,kit);
    try{
      expect(staged.evaluate(.5)).toEqual(before);
      const [active, proposed] = await Promise.all([engine.inspectLayout([.5]), staged.inspect([.5])]);
      expect(active[0].pose).toEqual(before);
      expect(proposed[0].pose).toEqual(before);
      expect(proposed[0].inspection).toEqual(active[0].inspection);
      expect(active[0].inspection?.scope).toBe('skeletal-proxies');
      engine.evaluate(.8);
      expect(staged.evaluate(.5)).toEqual(before);
    }finally{staged.dispose();}
    expect(()=>staged.evaluate(.5)).toThrow('consumed');
    expect(engine.evaluate(.5)).toEqual(before);
  }finally{engine.dispose();rig.dispose();}
});

it('requires full source, profile and requested layout identity for candidate reuse',async()=>{
  const {requests,rig,profile,bytes,selection,kit,engine}=fixture();
  try{
    await engine.setSetup(profile,kit);
    await engine.plan(bytes,selection);
    const candidate=await engine.plan(bytes,selection,false);
    const changedSource=structuredClone(candidate);
    const hand=changedSource.hits.find(hit=>hit.limb===0||hit.limb===1)!;
    changedSource.handOverrides={...changedSource.handOverrides,[hand.sourceEventId!]:hand.limb as 0|1};
    const sourceResult=await engine.restorePlan(changedSource,profile,kit);
    expect(requests).toEqual(['plan','prepare']);
    expect(sourceResult.handOverrides).toEqual(changedSource.handOverrides);
    await engine.restorePlan(changedSource,profile,kit);
    expect(requests).toEqual(['plan','prepare']);
    const changedProfile={...structuredClone(profile),id:'different-profile'};
    await engine.restorePlan(changedSource,changedProfile,kit);
    expect(requests).toEqual(['plan','prepare','prepare']);
    const changedKit=structuredClone(kit);changedKit.find(piece=>piece.id==='snare')!.position[2]+=.01;
    await engine.restorePlan(changedSource,changedProfile,changedKit);
    expect(requests).toEqual(['plan','prepare','prepare','prepare']);
  }finally{engine.dispose();rig.dispose();}
},3*WASM_SHORT_PLAN_MS); // Changed directive, profile and kit.

it('drops candidate reuse after failed replacement or explicit cancellation',async()=>{
  const {requests,rig,profile,bytes,selection,kit,engine}=fixture();
  try{
    await engine.setSetup(profile,kit);
    const candidate=await engine.plan(bytes,selection,false);
    const invalid=structuredClone(profile);invalid.lengths[0][0]=-1;
    await expect(engine.restorePlan(candidate,invalid,kit)).rejects.toThrow();
    expect(engine.evaluate(.5)).toBeUndefined();
    await engine.restorePlan(candidate,profile,kit);
    expect(requests).toEqual(['plan','prepare','prepare']);
    const pose=Array.from(engine.evaluate(.5)!);
    engine.cancel();
    await engine.restorePlan(candidate,profile,kit);
    expect(requests).toEqual(['plan','prepare','prepare','prepare']);
    expect(Array.from(engine.evaluate(.5)!)).toEqual(pose);
  }finally{engine.dispose();rig.dispose();}
},2*WASM_SHORT_PLAN_MS); // Successful preparations after rejection and cancellation.

it('captures restore source directives before async installation and later setup replanning',async()=>{
  const {rig,profile,bytes,selection,kit,engine}=fixture();
  try{
    await engine.setSetup(profile,kit);
    const candidate=await engine.plan(bytes,selection,false);
    const expected=structuredClone(candidate.omittedSourceEventIds);
    const pending=engine.restorePlan(candidate,profile,kit);
    // Audio/project UI may retain the caller's editable plan. The pending
    // transaction must keep the same source snapshot as its prepared evaluator.
    candidate.omittedSourceEventIds!.push(candidate.hits[0].sourceEventId!);
    const restored=await pending;
    expect(restored.omittedSourceEventIds).toEqual(expected);
    const next=await engine.prepareSetup(profile,kit);
    try{expect(next.plan!.omittedSourceEventIds).toEqual(expected);}
    finally{next.dispose();}
  }finally{engine.dispose();rig.dispose();}
});

it('reopens identical MIDI without exposing old poses before the audio commit',async()=>{
  const {requests,rig,profile,bytes,selection,kit,engine}=fixture();
  const restore=vi.spyOn(Performance,'from_prepared_json');
  try {
    await engine.setSetup(profile,kit);
    const first=await engine.plan(bytes,selection);
    const pose=engine.evaluate(.5);
    const free=vi.spyOn(restore.mock.results[0].value,'free');
    engine.beginMidiImport(bytes.slice());
    expect(engine.evaluate(.5)).toBeUndefined();
    await engine.inspect(bytes);
    const draft=await engine.plan(bytes.slice(),selection,false);
    expect(draft).toEqual(first);
    expect(engine.evaluate(.5)).toBeUndefined();
    expect(await engine.restorePlan(draft,profile,kit)).toEqual(first);
    expect(engine.evaluate(.5)).toEqual(pose);
    expect(requests).toEqual(['plan','inspect']);
    expect(restore).toHaveBeenCalledOnce();
    expect(free).not.toHaveBeenCalled();
    engine.beginMidiImport(bytes);
    engine.cancel();
    expect(free).toHaveBeenCalledOnce();
  } finally {restore.mockRestore();engine.dispose();rig.dispose();}
});

it('drops detached motion on a different input or a changed selection',async()=>{
  const {requests,rig,profile,bytes,selection,kit,engine}=fixture();
  try {
    await engine.setSetup(profile,kit);
    await engine.plan(bytes,selection);
    engine.beginMidiImport(bytes);
    await engine.plan(bytes,{...selection,countInNote75:true});
    const different=bytes.slice();
    different[different.length-1]^=1;
    engine.beginMidiImport(different);
    await engine.plan(bytes,{...selection,countInNote75:true});
    expect(requests).toEqual(['plan','plan','plan']);
  } finally {engine.dispose();rig.dispose();}
});

it('evaluates a new dense score on demand without publishing it to the cache or an editor', async () => {
  const {rig,profile,kit,selection,engine,bytes,requests}=fixture();
  try {
    await engine.setSetup(profile,kit);
    expect(await engine.opening(bytes,selection)).toBeUndefined();
    const long = makeDemo(112);
    const live = (await engine.opening(long,selection))!;
    try {
      const raw = JSON.parse(plan_midi(long,JSON.stringify(selection))) as PerformancePlan;
      expect(live.plan.hits.map(h=>h.time)).toEqual(raw.hits.map(h=>h.time));
      expect(requests).toEqual([]);
      expect(engine.snapshotDemo()).toBeUndefined();
      expect(engine.evaluate(0)).toBeUndefined();
      const times = [-.5,0,.4,5,31.3,110.5];
      const samples = times.map(t=>live.evaluate(t));
      for (const i of [5,2,1,4,0,3]) {
        expect(samples[i]).toHaveLength(77);
        expect(samples[i].every(Number.isFinite)).toBe(true);
        expect(live.evaluate(times[i])).toEqual(samples[i]);
      }
    } finally { live.dispose(); }
  } finally { engine.dispose(); rig.dispose(); }
},WASM_SHORT_PLAN_MS);

it('cancels a background installation on replacement, keeping the new worker usable', async () => {
  const {rig,profile,kit,selection,engine,bytes}=fixture();
  try {
    await engine.setSetup(profile,kit);
    const live = (await engine.opening(makeDemo(112),selection))!;
    const result = engine.refine(makeDemo(112),selection,live);
    expect(engine.evaluate(1)).toBeUndefined();
    engine.beginMidiImport(bytes);
    live.dispose();
    await expect(result).rejects.toMatchObject({name:'AbortError'});
    expect(engine.snapshotDemo()).toBeUndefined();
    await engine.plan(bytes,selection);
    expect(engine.evaluate(1)).toHaveLength(77);
  } finally { engine.dispose(); rig.dispose(); }
},WASM_SHORT_PLAN_MS);

it('solves rigid arms and sticks during the display transition, including exact endpoints', async () => {
  const {rig,profile,bytes,selection,engine,kit}=fixture();
  const live = new OpeningPlayer(plan_midi(bytes, JSON.stringify(selection)), JSON.stringify(profile));
  const difference = (pose:Float32Array, a:number, b:number) =>
    Math.hypot(...[0,1,2].map(axis=>pose[a+axis]-pose[b+axis]));
  try {
    await engine.setSetup(profile,kit);
    await engine.plan(bytes,selection);
    for (const t of [.5,1.13,1.25,1.88]) {
      const a = live.evaluate_rig_at(t), b = engine.evaluate(t)!;
      expect(live.transition_at(t,b,0)).toEqual(a);
      expect(live.transition_at(t,b,1)).toEqual(b);
      for (const weight of [.15,.5,.9]) {
        const mixed = live.transition_at(t,b,weight);
        for (const side of [0,1]) {
          const j=12*side;
          expect(difference(mixed,j,j+3)).toBeCloseTo(profile.lengths[side][0],5);
          expect(difference(mixed,j+3,j+6)).toBeCloseTo(profile.lengths[side][1],5);
          expect(difference(mixed,j+6,j+9)).toBeCloseTo(difference(a,j+6,j+9),5);
        }
        expect(mixed).toEqual(live.transition_at(t,b,weight));
      }
    }
  } finally {live.free();engine.dispose();rig.dispose();}
},WASM_SHORT_PLAN_MS);

it('does not promote incomplete display data or a different score into an editable plan', async () => {
  const {rig,profile,kit,selection}=inputs();
  const bytes=makeDemo(112);
  const workers:LocalWorker[]=[];
  const engine=new EngineClient(()=>{
    const worker=new LocalWorker();
    workers.push(worker);
    worker.postMessage=vi.fn();
    return worker as unknown as Worker;
  });
  try {
    await engine.setSetup(profile,kit);
    const opening=(await engine.opening(bytes,selection))!;
    try {
      for (const mismatch of [false,true]) {
        const pending=engine.refine(bytes,selection,opening);
        const worker=workers.at(-1)!;
        const [{requestId}]=vi.mocked(worker.postMessage).mock.calls[0];
        const plan=structuredClone(opening.plan);
        if (mismatch) {
          plan.midiHash+='-other';
          opening.append({times:Float64Array.of(-.5,plan.duration+10),poses:new Float32Array(2*77)});
          expect(opening.track.complete(plan)).toBe(true);
        }
        const editor={planJson:JSON.stringify(plan),prepared:'unusable',sameAudio:true};
        worker.onmessage!({data:{requestId,ok:true,editor}} as MessageEvent);
        await expect(pending).rejects.toThrow('Invalid editor transfer');
        expect(worker.terminated).toBe(true);
        expect(engine.workerBacked).toBe(false);
        expect(engine.snapshotDemo()).toBeUndefined();
        expect(engine.evaluate(1)).toBeUndefined();
      }
    } finally { opening.dispose(); }
  } finally { engine.dispose();rig.dispose(); }
},WASM_SHORT_PLAN_MS);
