import { readFileSync } from 'node:fs';
import { beforeAll, expect, it, vi } from 'vitest';
import { LocalWorker, workerFixture, WASM_SHORT_PLAN_MS } from './wasm-integration';
import { EngineClient } from '../src/engine';
import { applyKitLayout } from '../src/kit-calibration';
import { makeInterpretationDemo } from '../src/demo';
import { NativeHumanoidRigAdapter } from '../src/rig-humanoid';
import { initSync, Performance, plan_midi } from '../src/wasm/drum_engine';
import type { PerformancePlan, RigProfile } from '../src/types';

let execute:ReturnType<typeof workerFixture>;
beforeAll(()=>{
  initSync({module:readFileSync(new URL('../src/wasm/drum_engine_bg.wasm',import.meta.url))});
  const {rig,profile,plan}=fixture();
  try{execute=workerFixture({kind:'prepare',plan:applyKitLayout(plan,plan.kit),profile});}
  finally{rig.dispose();}
},WASM_SHORT_PLAN_MS);
const localWorker=()=>new LocalWorker(execute) as unknown as Worker;

it('keeps an initialized idle worker for subsequent MIDI inspection and replaces it after cancellation',async()=>{
  const workers:LocalWorker[]=[];
  const factory=vi.fn(()=>{const worker=new LocalWorker();workers.push(worker);return worker as unknown as Worker;});
  const engine=new EngineClient(factory);
  try{
    const first=await engine.inspect(makeInterpretationDemo());
    expect(await engine.inspect(makeInterpretationDemo())).toEqual(first);
    expect(factory).toHaveBeenCalledOnce();expect(workers[0].terminated).toBe(false);
    engine.cancel();expect(workers[0].terminated).toBe(true);
    await engine.inspect(makeInterpretationDemo());expect(factory).toHaveBeenCalledTimes(2);
  }finally{engine.dispose();}
  expect(workers.every(worker=>worker.terminated)).toBe(true);
});

it('rejects an in-flight request when a newer MIDI replaces it',async()=>{
  const workers:LocalWorker[]=[];
  const engine=new EngineClient(()=>{const worker=new LocalWorker();workers.push(worker);return worker as unknown as Worker;});
  try{
    const first=engine.inspect(makeInterpretationDemo());
    const rejected=expect(first).rejects.toMatchObject({name:'AbortError'});
    const second=engine.inspect(makeInterpretationDemo());
    await rejected;await second;
    expect(workers).toHaveLength(2);expect(workers[0].terminated).toBe(true);expect(workers[1].terminated).toBe(false);
  }finally{engine.dispose();}
});
function fixture(){
  const rig=new NativeHumanoidRigAdapter(),profile=rig.getProfile();
  // The optional geometry extension is exercised separately at its own boundary.
  delete profile.bodyGeometry;
  const selection={tracks:[1],channel:0,mappingProfile:'logicDkdGm',countInNote75:true,hihatPolicy:'shortOpenClose',hihatOpenness:.2};
  // As in the browser worker, read the source and apply the omission without
  // building unused default or calibrated motion before the transaction.
  const raw=JSON.parse(plan_midi(makeInterpretationDemo(),JSON.stringify(selection))) as PerformancePlan;
  const omitted=raw.hits.find(h=>h.instrument==='snare')!.sourceEventId!;
  const plan=JSON.parse(plan_midi(makeInterpretationDemo(),JSON.stringify({...selection,omittedSourceEventIds:[omitted]}))) as PerformancePlan;
  return {rig,profile,plan};
}

it('leaves the active evaluator unchanged while a replacement is prepared or abandoned',async()=>{
  const {rig,profile,plan}=fixture(),engine=new EngineClient(localWorker);
  try{
    await engine.restorePlan(plan,profile,plan.kit);
    const before=Array.from(engine.evaluate(.5)!);
    const changed:RigProfile={...structuredClone(profile),id:'replacement'};
    changed.roots[0][1]+=.02;
    const staged=await engine.prepareSetup(changed,plan.kit);
    expect(Array.from(engine.evaluate(.5)!)).toEqual(before);
    staged.dispose();
    expect(Array.from(engine.evaluate(.5)!)).toEqual(before);
    expect(()=>staged.commit()).toThrow('consumed');
  }finally{engine.dispose();rig.dispose();}
},WASM_SHORT_PLAN_MS);

it('keeps exact source directives through fit commit and restores saved setup without another fit',async()=>{
  const {rig,profile,plan}=fixture(),engine=new EngineClient(localWorker);
  try{
    await engine.restorePlan(plan,profile,plan.kit);
    const savedPose=Array.from(engine.evaluate(.75)!);
    const moved=structuredClone(plan.kit);moved.find(p=>p.id==='snare')!.position[2]+=.025;
    const staged=await engine.prepareSetup(profile,moved),next=staged.commit()!;
    expect(next.sourceEvents).toEqual(plan.sourceEvents);
    expect(next.omittedSourceEventIds).toEqual(plan.omittedSourceEventIds);
    expect(next.hits.map(h=>[h.sourceEventId,h.time,h.velocity])).toEqual(plan.hits.map(h=>[h.sourceEventId,h.time,h.velocity]));
    staged.dispose(); // a committed evaluator stays owned by the engine
    expect(engine.evaluate(.75)!.length).toBe(77);
    await engine.restorePlan(plan,profile,plan.kit);
    expect(Array.from(engine.evaluate(.75)!)).toEqual(savedPose);
  }finally{engine.dispose();rig.dispose();}
},WASM_SHORT_PLAN_MS);

it('rejects invalid setup before replacing a playable performance',async()=>{
  const {rig,profile,plan}=fixture(),engine=new EngineClient(localWorker);
  try{
    await engine.restorePlan(plan,profile,plan.kit);
    const before=Array.from(engine.evaluate(1)!);
    const invalid=structuredClone(profile);invalid.lengths[0][0]=-1;
    await expect(engine.prepareSetup(invalid,plan.kit)).rejects.toThrow();
    expect(Array.from(engine.evaluate(1)!)).toEqual(before);
  }finally{engine.dispose();rig.dispose();}
});


it('reuses a validated candidate when audio or project preflight is followed by commit',async()=>{
  const {rig,profile,plan}=fixture(),engine=new EngineClient(localWorker);
  const restore=vi.spyOn(Performance,'from_prepared_json');
  const requests=vi.spyOn(LocalWorker.prototype,'postMessage');
  try{
    const preflight=await engine.restorePlan(plan,profile,plan.kit,false);
    expect(engine.evaluate(.5)).toBeUndefined();
    expect(restore).toHaveBeenCalledOnce();
    const expectedPose=restore.mock.results[0].value.evaluate_rig_at(.5);
    expect(preflight.sourceEvents).toEqual(plan.sourceEvents);
    preflight.sourceEvents!.length=0;
    const committed=await engine.restorePlan(plan,profile,plan.kit);
    expect(restore).toHaveBeenCalledOnce();
    expect(requests).toHaveBeenCalledOnce();
    expect(committed.sourceEvents).toEqual(plan.sourceEvents);
    expect(engine.evaluate(.5)).toEqual(expectedPose);
  }finally{requests.mockRestore();restore.mockRestore();engine.dispose();rig.dispose();}
});

it('cannot commit a prepared setup after cancellation or supersession',async()=>{
  const {rig,profile,plan}=fixture(),engine=new EngineClient(localWorker);
  try{
    await engine.restorePlan(plan,profile,plan.kit);
    const before=Array.from(engine.evaluate(.5)!);
    const staged=await engine.prepareSetup(profile,plan.kit);
    engine.cancel();
    expect(()=>staged.commit()).toThrow('canceled');
    expect(Array.from(engine.evaluate(.5)!)).toEqual(before);
    staged.dispose();
  }finally{engine.dispose();rig.dispose();}
});

it('releases each uncommitted evaluator once without disturbing the active performance',async()=>{
  const {rig,profile,plan}=fixture(),engine=new EngineClient(localWorker);
  const restore=vi.spyOn(Performance,'from_prepared_json');
  try{
    await engine.restorePlan(plan,profile,plan.kit);
    const before=engine.evaluate(.5);
    const activeFree=vi.spyOn(restore.mock.results[0].value,'free');
    const pending=async()=>{
      const candidate=await engine.restorePlan(plan,profile,plan.kit,false);
      const free=vi.spyOn(restore.mock.results.at(-1)!.value,'free');
      return {candidate,free};
    };
    const first=await pending();
    engine.discardPreflight(first.candidate);
    expect(first.free).toHaveBeenCalledOnce();
    const second=await pending();
    engine.discardPreflight(first.candidate);
    expect(second.free).not.toHaveBeenCalled();
    engine.cancel();
    expect(second.free).toHaveBeenCalledOnce();
    const third=await pending();
    await expect(engine.restorePlan(plan,profile,[])).rejects.toThrow();
    expect(third.free).toHaveBeenCalledOnce();
    const fourth=await pending();
    const commit=engine.restorePlan(plan,profile,plan.kit);
    engine.cancel();
    await expect(commit).rejects.toMatchObject({name:'AbortError'});
    expect(fourth.free).toHaveBeenCalledOnce();
    expect(engine.evaluate(.5)).toEqual(before);
    expect(activeFree).not.toHaveBeenCalled();
    const fifth=await pending();
    engine.dispose();
    expect(fifth.free).toHaveBeenCalledOnce();
    expect(activeFree).toHaveBeenCalledOnce();
  }finally{restore.mockRestore();engine.dispose();rig.dispose();}
},WASM_SHORT_PLAN_MS);

it('frees the claimed candidate and preserves playback if its canonical plan cannot be read',async()=>{
  const {rig,profile,plan}=fixture(),engine=new EngineClient(localWorker);
  const restore=vi.spyOn(Performance,'from_prepared_json');
  try{
    await engine.restorePlan(plan,profile,plan.kit);
    const before=engine.evaluate(.5);
    await engine.restorePlan(plan,profile,plan.kit,false);
    const candidate:Performance=restore.mock.results.at(-1)!.value;
    const free=vi.spyOn(candidate,'free');
    vi.spyOn(candidate,'plan_json').mockReturnValueOnce('{');
    await expect(engine.restorePlan(plan,profile,plan.kit)).rejects.toThrow(SyntaxError);
    expect(free).toHaveBeenCalledOnce();
    expect(engine.evaluate(.5)).toEqual(before);
  }finally{restore.mockRestore();engine.dispose();rig.dispose();}
});

it('cancels background planning before it can replace the active evaluator',async()=>{
  const {rig,profile,plan}=fixture(),engine=new EngineClient(localWorker);
  try{
    await engine.restorePlan(plan,profile,plan.kit);
    const before=Array.from(engine.evaluate(.5)!);
    const changed=structuredClone(profile);changed.id='candidate';
    const pending=engine.prepareSetup(changed,plan.kit);
    engine.cancel();
    await expect(pending).rejects.toMatchObject({name:'AbortError'});
    expect(Array.from(engine.evaluate(.5)!)).toEqual(before);
  }finally{engine.dispose();rig.dispose();}
});

it('prepares MIDI and body motion once, then installs the identical candidate after audio preflight',async()=>{
  const {rig,profile,plan}=fixture(),engine=new EngineClient(localWorker);
  const restore=vi.spyOn(Performance,'from_prepared_json');
  const requests=vi.spyOn(LocalWorker.prototype,'postMessage');
  try{
    await engine.setSetup(profile,plan.kit);
    const candidate=await engine.plan(makeInterpretationDemo(),{tracks:[1],channel:0,mappingProfile:'logicDkdGm',countInNote75:true,hihatPolicy:'shortOpenClose',hihatOpenness:.2},false);
    expect(engine.evaluate(.5)).toBeUndefined();
    expect(restore).toHaveBeenCalledOnce();
    const committed=await engine.restorePlan(candidate,profile,plan.kit);
    expect(restore).toHaveBeenCalledOnce();
    expect(requests).toHaveBeenCalledOnce();
    expect(committed).toEqual(candidate);
    expect(engine.evaluate(.5)?.length).toBe(77);
  }finally{requests.mockRestore();restore.mockRestore();engine.dispose();rig.dispose();}
},WASM_SHORT_PLAN_MS);
