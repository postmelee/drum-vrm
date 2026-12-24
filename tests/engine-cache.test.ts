import { readFileSync } from 'node:fs';
import { beforeAll, expect, it, vi } from 'vitest';
import { EngineClient, planningSettings } from '../src/engine';
import { LocalWorker, workerFixture, WASM_SHORT_PLAN_MS } from './wasm-integration';
import type { EngineRequest } from '../src/engine-protocol';
import { makeDemo } from '../src/demo';
import { NativeHumanoidRigAdapter } from '../src/rig-humanoid';
import { initSync, Performance, plan_midi } from '../src/wasm/drum_engine';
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

it('checks the proposed playhead pose without replacing the active performance',async()=>{
  const {rig,profile,bytes,selection,kit,engine}=fixture();
  try{
    await engine.setSetup(profile,kit);
    await engine.plan(bytes,selection);
    const before=engine.evaluate(.5);
    const staged=await engine.prepareSetup(profile,kit);
    try{
      expect(staged.evaluate(.5)).toEqual(before);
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
