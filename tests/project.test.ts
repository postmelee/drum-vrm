import { PRE_ROLL } from '../src/studio-time';
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { makeInterpretationDemo } from '../src/demo';
import { makeSongsterrStudy } from './songsterr-fixture';
import { WASM_FULL_SCORE_MS, WASM_SHORT_PLAN_MS } from './wasm-integration';
import { NativeHumanoidRigAdapter } from '../src/rig-humanoid';
import { SharedHumanoidRigAdapter } from '../src/rig-shared';
import { FBXHumanoidRigAdapter, fbxBones, suggestFBXBones } from '../src/fbx-rig';
import { loadLocalFBX, type LoadedFBX } from '../src/fbx-import';
import { encodeFBX, fbxDocument } from './fixtures/fbx';
import { cameraPresetState } from '../src/scene';
import { createPieceModel, disposeModel, resolvePieceVisual } from '../src/model-procedural';
import { measureInstrumentGeometry } from '../src/instrument-body';
import { fileReference, MAX_PROJECT_BYTES, missingProjectAssets, parseProject, projectDownload, projectMotionMode, type DrumProject } from '../src/project';
import { initSync, Performance, plan_midi } from '../src/wasm/drum_engine';
import type { PerformancePlan } from '../src/types';

let fixture:DrumProject,midiFile:File;
const seekTimes=[-.5,0,1,2.3456,4,6.1234,7.999];
let fixturePoses:Float32Array[];
// Independently authored sparse four-minute study: 120 BPM, then 80 BPM.
function makeTempoStudy():Uint8Array {
  const vlq=(value:number)=>{const out=[value&127];while((value>>=7))out.unshift((value&127)|128);return out;};
  const chunk=(name:string,data:number[])=>[...name].map(c=>c.charCodeAt(0)).concat([data.length>>>24,data.length>>>16&255,data.length>>>8&255,data.length&255],data);
  const change=192*480,end=384*480;
  const conductor=[0,255,81,3,7,161,32,...vlq(change),255,81,3,11,113,176,...vlq(end-change),255,47,0];
  const notes:number[]=[];let previous=0;
  for(const beat of [0,191.5,192,192.5,383.5]) {
    const tick=beat*480;notes.push(...vlq(tick-previous),0x99,38,90,24,0x89,38,0);previous=tick+24;
  }
  notes.push(...vlq(end-previous),255,47,0);
  return new Uint8Array([...chunk('MThd',[0,1,0,2,1,224]),...chunk('MTrk',conductor),...chunk('MTrk',notes)]);
}
beforeAll(async()=>{
  initSync({module:readFileSync(new URL('../src/wasm/drum_engine_bg.wasm',import.meta.url))});
  const selection={tracks:[1],channel:0,mappingProfile:'logicDkdGm' as const,countInNote75:true,hihatPolicy:'shortOpenClose' as const,hihatOpenness:.2,omittedSourceEventIds:[],handOverrides:{}};
  const bytes=makeInterpretationDemo();
  const rig=new NativeHumanoidRigAdapter(),profile=rig.getProfile();
  const candidate=Performance.from_json_with_profile(plan_midi(bytes,JSON.stringify(selection)),JSON.stringify(profile));
  const plan=JSON.parse(candidate.plan_json()) as PerformancePlan;
  // Preserve the actual pre-save poses rather than solving a third performance
  // from the saved data to stand in for the one the user saw.
  fixturePoses=seekTimes.map(time=>candidate.evaluate_rig_at(time));
  candidate.free();
  midiFile=new File([Uint8Array.from(bytes)],'Authored study.mid');
  const camera=cameraPresetState('stage');
  fixture={format:'drum-vrm-project',schemaVersion:1,engineModuleSha256:'a'.repeat(64),plan,profile,selection,calibration:rig.getCalibration(),kit:structuredClone(plan.kit),rig:'native',assets:[await fileReference('midi',midiFile)],
    appearance:{preset:'studio',pieces:plan.kit.filter(piece=>!['openHat','pedalHat'].includes(piece.id)).map(piece=>({id:piece.id,settings:{...resolvePieceVisual('studio',piece.id),finishOverride:false,source:'procedural'}}))},
    camera:{view:'stage',position:camera.position.toArray(),target:camera.target.toArray(),fov:camera.fov,near:camera.near},hitResponse:{enabled:false,strength:.4},
    audio:{source:'synthesized',offsetSeconds:.125,volume:.3},view:{theme:'dark',background:'#000000',skeleton:true,model:true,character:true,timelineZoom:4},outputTime:2.25};
  rig.dispose();
},WASM_SHORT_PLAN_MS);

describe('versioned local project',()=>{
  it('validates all sequence sources and both pedal times in a saved project',async()=>{
    const project=structuredClone(fixture);
    const events=[0,153,36,88,20,137,36,0,129,32,153,36,88,20,137,36,0,
      129,32,153,38,80,20,137,38,0,135,80,255,47,0];
    const bytes=new Uint8Array([77,84,104,100,0,0,0,6,0,0,0,1,3,232,77,84,114,107,0,0,0,events.length,...events]);
    project.selection={tracks:[0],channel:9,mappingProfile:'gm',countInNote75:false,hihatPolicy:'literal',hihatOpenness:.2};
    project.plan=JSON.parse(plan_midi(bytes,JSON.stringify(project.selection)));
    project.assets=[await fileReference('midi',new File([bytes],'Foot study.mid'))];
    project.kit=structuredClone(project.plan.kit);
    const [a,b,c]=project.plan.hits;
    const move={id:a.sourceEventId!,at:c.time,hand:3 as const,target:'kick' as const,method:'sequence' as const,
      strength:75,sequence:{kind:'layeredKicks' as const,start:a.time,end:c.time,second:c.time+.09,others:[b.sourceEventId!,c.sourceEventId!]}};
    const correction={moves:[move],accents:[]};
    expect(parseProject(await projectDownload({...project,correction}).text()).correction).toEqual(correction);
    for(const change of [{others:[move.id]},{others:[c.sourceEventId,b.sourceEventId]},{kind:'extra'},
      {end:c.time+.02},{second:c.time+.01},{second:c.time+.2},{second:undefined},{others:null}]){
      const invalid={...move,sequence:{...move.sequence,...change}};
      expect(()=>parseProject(JSON.stringify({...project,correction:{moves:[invalid],accents:[]}}))).toThrow();
    }
  });
  it('round-trips visual corrections and rejects duplicate, displaced or conflicting hits',async()=>{
    const project=structuredClone(fixture);
    project.selection={tracks:[1],channel:9,mappingProfile:'gm',countInNote75:false,hihatPolicy:'literal',hihatOpenness:.2};
    project.plan=JSON.parse(plan_midi(makeTempoStudy(),JSON.stringify(project.selection)));
    project.kit=structuredClone(project.plan.kit);
    const hit=project.plan.hits[0],id=hit.sourceEventId!;
    const accent={id,value:-50,bounce:42};
    const move={id:'extra-2000000',at:2,hand:0 as const,target:'hihat' as const,strength:80};
    const correction={accents:[accent],moves:[move]};
    const saved=parseProject(await projectDownload({...project,correction}).text());
    expect(saved.correction).toEqual(correction);
    const roll={...move,target:'snare' as const,method:'roll' as const};
    const fill={accents:[],moves:[roll]};
    expect(parseProject(await projectDownload({...project,correction:fill}).text()).correction).toEqual(fill);
    expect(()=>parseProject(JSON.stringify({...project,correction:{...fill,moves:[{...roll,method:'skip'}]}}))).toThrow();
    expect(()=>parseProject(JSON.stringify({...project,correction:{...fill,moves:[{...roll,method:'metal'}]}}))).toThrow();
    const feet={accents:[],moves:[{...move,hand:3 as const,target:'kick' as const},
      {...move,hand:2 as const,target:'pedalHat' as const,at:3,id:'extra-3000000'}]};
    expect(parseProject(await projectDownload({...project,correction:feet}).text()).correction).toEqual(feet);
    const written=project.plan.hits[1];
    const toFoot={id:written.sourceEventId!,at:written.time,from:'snare' as const,target:'kick' as const,
      hand:3 as const,strength:73};
    const spacing={id:written.sourceEventId!,at:written.time-.012,target:'snare' as const,
      hand:written.limb as 0|1,strength:72,method:'shift' as const};
    for(const m of [{...toFoot,method:'cross' as const},{...toFoot,method:'layer' as const},spacing]){
      const correction={accents:[],moves:[m]};
      expect(parseProject(await projectDownload({...project,correction}).text()).correction).toEqual(correction);
    }
    for(const m of [{...spacing,at:written.time-.026},{...toFoot,method:'layer',from:'tomLow'},
      {...toFoot,method:'cross',at:written.time+.01}]){
      expect(()=>parseProject(JSON.stringify({...project,correction:{accents:[],moves:[m]}}))).toThrow();
    }
    for(const data of [{accents:[accent,accent]},{moves:[move,move]},{moves:[{...move,at:3}]},
      {moves:[{...move,at:0,id:'extra-0'}]},{moves:[{...move,target:'kick'}]},{accents:[{...accent,bounce:400}]}]){
      expect(()=>projectDownload({...project,correction:{...correction,...data}} as DrumProject)).toThrow();
    }
  });
  it('saves only selected snare motion parameters and rejects unsafe or duplicate overrides',async()=>{
    const project=structuredClone(fixture);
    project.selection={tracks:[1],channel:9,mappingProfile:'gm',countInNote75:false,hihatPolicy:'literal',hihatOpenness:.2};
    project.plan=JSON.parse(plan_midi(makeTempoStudy(),JSON.stringify(project.selection)));
    project.kit=structuredClone(project.plan.kit);
    const edit={id:project.plan.hits[0].sourceEventId!,choice:'flam' as const,gap:42,strength:60};
    const saved=parseProject(await projectDownload({...project,strokeEdits:[edit]}).text());
    expect(saved.strokeEdits).toEqual([edit]);
    const aligned={...edit,scoreGap:105};
    expect(parseProject(await projectDownload({...project,strokeEdits:[aligned]}).text()).strokeEdits).toEqual([aligned]);
    const shifted={...aligned,firstMs:63};
    expect(parseProject(await projectDownload({...project,strokeEdits:[shifted]}).text()).strokeEdits).toEqual([shifted]);
    for(const firstMs of [102,43.5,-101,95]){
      expect(()=>parseProject(JSON.stringify({...project,strokeEdits:[{...aligned,firstMs}]}))).toThrow();
    }
    for(const scoreGap of [0,19,42.5,141]){
      expect(()=>parseProject(JSON.stringify({...project,strokeEdits:[{...edit,scoreGap}]}))).toThrow();
    }
    expect(saved.plan.hits).toEqual(project.plan.hits);
    for(const strokeEdits of [[edit,edit],...[{gap:0},{gap:76},{strength:120},{strength:7.5},{choice:'auto'},{id:'unknown'}].map(fields=>[{...edit,...fields}])]){
      expect(()=>parseProject(JSON.stringify({...project,strokeEdits}))).toThrow();
    }
  });

  it('restores optional YouTube timing and rejects invalid IDs and non-numeric or unsafe bounds', async () => {
    const youtube={videoId:'a_B-1234567',offsetSeconds:-1.25,tempoPercent:101.5};
    expect(parseProject(JSON.stringify(fixture)).youtube).toBeUndefined();
    expect(parseProject(await projectDownload({...fixture,youtube}).text()).youtube).toEqual(youtube);
    for (const change of [{videoId:'https://example.org'},{videoId:'1234'},{offsetSeconds:null},
      {offsetSeconds:86401},{offsetSeconds:-361},{tempoPercent:'100'},{tempoPercent:201},{tempoPercent:49}]) {
      expect(()=>parseProject(JSON.stringify({...fixture,youtube:{...youtube,...change}}))).toThrow();
    }
  });

  it('reopens applied sync points only if they reproduce the stored fit',async()=>{
    const points:[{midi:number;video:number},{midi:number;video:number}]=[{midi:0,video:2},{midi:1,video:3}];
    const youtube={videoId:'a_B-1234567',offsetSeconds:2,tempoPercent:100,points};
    expect(parseProject(await projectDownload({...fixture,youtube}).text()).youtube).toEqual(youtube);
    const multi={...youtube,points:[points[0],{midi:1,video:3.2},{midi:3,video:5}]} satisfies import('../src/youtube-preview').VideoSync;
    expect(parseProject(await projectDownload({...fixture,youtube:multi}).text()).youtube).toEqual(multi);
    for (const middle of [{midi:1,video:4.2},{midi:1,video:4.01},{midi:0,video:3}]) {
      const invalid = {...youtube,points:[points[0],middle,{midi:3,video:5}]};
      expect(()=>parseProject(JSON.stringify({...fixture,youtube:invalid}))).toThrow();
    }
    for (const change of [{points:[]},{points:[points[1],points[0]]},{points:[points[0],{midi:361,video:363}]},
      {tempoPercent:101},{offsetSeconds:1}]) {
      expect(()=>parseProject(JSON.stringify({...fixture,youtube:{...youtube,...change}}))).toThrow();
    }
  });

  it('round trips independent stage and expression choices and rejects invalid presentation settings', async () => {
    const project = structuredClone(fixture);
    expect(parseProject(JSON.stringify(project)).view).toEqual(fixture.view);
    for (const space of ['clean', 'studio', 'concert', 'cinematic']) {
      Object.assign(project.view, { space, lighting: 1.12, gestures: true, motionBlur: true });
      expect(parseProject(await projectDownload(project).text()).view).toEqual(project.view);
    }
    for (const bad of [{space:'club'}, {lighting:-.01}, {lighting:1.51}, {gestures:1}, {motionBlur:'on'}])
      expect(() => parseProject(JSON.stringify({...project, view:{...project.view, ...bad}}))).toThrow();
  });
  it('accepts reordered geometry keys across JS and Rust but rejects a changed surface',async()=>{
    const project=structuredClone(fixture);
    const planned=project.plan.kit.find(piece=>piece.id==='ride')!;
    const displayed=project.kit.find(piece=>piece.id==='ride')!;
    planned.geometry={
      version:1,source:'procedural',referenceRadius:planned.radius,
      body:{center:[0,0,0],halfExtents:[.2,.01,.2]},
      surface:{center:[0,0,0],normal:[0,1,0],radius:.2,
        radialProfile:{bellRadius:.04,origin:[0,0,0],rotation:[0,0,0,1],points:[[0,.01],[.2,0]]}},
    };
    displayed.geometry=structuredClone(planned.geometry);
    const {bellRadius,...profile}=displayed.geometry.surface.radialProfile!;
    displayed.geometry.surface.radialProfile={...profile,bellRadius};
    expect(JSON.stringify(displayed.geometry)).not.toBe(JSON.stringify(planned.geometry));
    const saved=parseProject(await projectDownload(project).text());
    expect(saved.kit).toEqual(saved.plan.kit);
    displayed.geometry.surface.radius+=.001;
    expect(()=>projectDownload(project)).toThrow(/saved layout differs/);
  });
  it('reopens a locked focus shot, tempo correction, ending and lighting on the same score',async()=>{
    const project=structuredClone(fixture);
    const midi=project.plan.hits.at(-1)!.time,at=Math.round((midi+1)*1e6)/1e6;
    project.assets.push({kind:'wav',name:'Drums.wav',sha256:'b'.repeat(64),bytes:256});
    project.audio={...project.audio,source:'wav',tempo:[{midi:0,video:.1},{midi,video:midi*1.02+.1}],
      ending:[{id:'ending-'+Math.round(at*1e6),at,hand:3,target:'kick',strength:82}]};
    project.cameraTrack={enabled:true,style:'live',strength:.7,shots:[{
      start:-PRE_ROLL,manual:true,locked:true,lens:'crashFocus',motion:.2,
      focus:{piece:'crashRight',at:1.25,angle:'low',duration:.65,blur:.79},
    }]};
    project.view.space='cinematic';
    project.view.lighting=.95;
    const saved=parseProject(await projectDownload(project).text());
    expect(saved.audio).toEqual(project.audio);
    expect(saved.view.space).toBe('cinematic');
    expect(saved.view.lighting).toBe(.95);
    expect(saved.cameraTrack).toEqual(project.cameraTrack);
    expect(saved.plan.hits).toEqual(fixture.plan.hits);
    expect(saved.outputTime).toBe(project.outputTime);
  });
  it('stores ending gestures separately from MIDI edits and requires the WAV clock',()=>{
    const project=structuredClone(fixture);
    const midi=project.plan.hits.at(-1)!.time,at=Math.round((midi+2)*1e6)/1e6;
    project.assets.push({kind:'wav',name:'Drums.wav',sha256:'b'.repeat(64),bytes:256});
    project.audio.source='wav';
    project.audio.tempo=[{midi:0,video:0},{midi,video:midi}];
    project.audio.ending=[{id:'ending-'+Math.round(at*1e6),at,hand:3,target:'kick',strength:82}];
    expect(parseProject(JSON.stringify(project)).audio).toEqual(project.audio);
    delete project.audio.tempo;
    expect(()=>parseProject(JSON.stringify(project))).toThrow();
  });
  it('persists an opted-in WAV ending and keeps the legacy MIDI-length default',()=>{
    const project=structuredClone(fixture);
    project.assets.push({kind:'wav',name:'Ending.wav',sha256:'b'.repeat(64),bytes:256});
    project.audio.source='wav';
    expect(parseProject(JSON.stringify(project)).audio).toEqual(project.audio);
    project.audio.tempo=[{midi:0,video:1},{midi:2,video:3.1},{midi:4,video:5}];
    expect(parseProject(JSON.stringify(project)).audio.tempo).toEqual(project.audio.tempo);
    expect(()=>parseProject(JSON.stringify({...project,audio:{...project.audio,tempo:project.audio.tempo!.slice().reverse()}}))).toThrow();
    project.audio.keepEnding=true;
    expect(parseProject(JSON.stringify(project)).audio.keepEnding).toBe(true);
    expect(()=>parseProject(JSON.stringify({...project,audio:{...project.audio,keepEnding:'true'}}))).toThrow();
  });
  it('downloads the validated UTF-8 bytes at the size limit and rejects even one extra byte',async()=>{
    const project=structuredClone(fixture);
    project.assets[0].name='테스트.mid';
    const padding={code:'TEST',message:''};
    project.plan.diagnostics=[padding];
    padding.message='x'.repeat(MAX_PROJECT_BYTES-new TextEncoder().encode(JSON.stringify(project)).length);
    const download=projectDownload(project);
    expect(download.size).toBe(MAX_PROJECT_BYTES);
    expect(parseProject(await download.text()).assets[0].name).toBe('테스트.mid');
    padding.message+='x';
    expect(()=>projectDownload(project)).toThrow(/32 MiB/);
  });
  it('reopens the Songsterr Downloader profile with the same source keys and poses',async()=>{
    const project=structuredClone(fixture),bytes=makeSongsterrStudy();
    project.selection={tracks:[1],channel:9,mappingProfile:'songsterrDownloader',countInNote75:false,hihatPolicy:'literal',hihatOpenness:.2,omittedSourceEventIds:[],handOverrides:{}};
    const candidate=Performance.from_json_with_profile(plan_midi(bytes,JSON.stringify(project.selection)),JSON.stringify(project.profile));
    try {
      project.plan=JSON.parse(candidate.plan_json());project.kit=structuredClone(project.plan.kit);
      project.assets=[await fileReference('midi',new File([Uint8Array.from(bytes)],'Authored compatibility study.mid'))];
      const reopened=parseProject(JSON.stringify(project));
      expect(reopened.selection).toEqual(project.selection);
      expect(reopened.plan.sourceEvents).toEqual(project.plan.sourceEvents);
      const after=Performance.from_json_with_profile(JSON.stringify(reopened.plan),JSON.stringify(project.profile));
      try { for(const time of [2.4,0,1.5,.8])expect(after.evaluate_rig_at(time)).toEqual(candidate.evaluate_rig_at(time)); }
      finally { after.free(); }
    } finally { candidate.free(); }
  },2*WASM_SHORT_PLAN_MS); // Original and reopened plans.
  it('reconstructs the saved native measured profile from calibration and layout',()=>{
    const rig=new NativeHumanoidRigAdapter();
    try{expect(JSON.stringify(rig.setCalibration(fixture.calibration,fixture.kit))).toBe(JSON.stringify(fixture.profile));}
    finally{rig.dispose();}
  });
  it('remembers the next model choice on the native rig and rejects unknown motion modes',()=>{
    expect(projectMotionMode(parseProject(JSON.stringify(fixture)))).toBe('shared');
    for(const motionMode of ['shared','fitted']) {
      expect(projectMotionMode(parseProject(JSON.stringify({...fixture,motionMode})))).toBe(motionMode);
    }
    for(const motionMode of [null,'native',true,0]) {
      expect(()=>parseProject(JSON.stringify({...fixture,motionMode}))).toThrow();
    }
  });
  it('keeps shared VRM motion on the native plan but still requires the original avatar',async()=>{
    const model=new File(['model bytes'],'test.vrm');
    const avatar=await fileReference('vrm',model);
    const project:DrumProject={...structuredClone(fixture),motionMode:'shared',rig:'vrm',assets:[...fixture.assets,avatar]};
    const reopened=parseProject(await projectDownload(project).text());
    expect(projectMotionMode(reopened)).toBe('shared');
    expect(reopened.profile).toEqual(JSON.parse(JSON.stringify(fixture.profile)));
    expect(reopened.plan).toEqual(JSON.parse(JSON.stringify(fixture.plan)));
    const linked=new Map([[fixture.assets[0].sha256,midiFile]]);
    expect(missingProjectAssets(reopened,linked)).toEqual([avatar]);
    linked.set(avatar.sha256,model);
    expect(missingProjectAssets(reopened,linked)).toEqual([]);
    expect(()=>projectDownload({...project,assets:fixture.assets})).toThrow();
    expect(()=>projectDownload({...project,motionMode:'fitted'})).toThrow();
    expect(()=>projectDownload({...project,motionMode:undefined})).toThrow();
    project.profile.id=`vrm1:${avatar.sha256}`;
    expect(()=>projectDownload(project)).toThrow();
    project.motionMode='fitted';
    expect(projectMotionMode(parseProject(await projectDownload(project).text()))).toBe('fitted');
    delete project.motionMode;
    expect(projectMotionMode(parseProject(JSON.stringify(project)))).toBe('fitted');
  });
  it('round-trips settings, full source evidence and a validated plan with identical arbitrary-time poses',()=>{
    const restored=parseProject(JSON.stringify(fixture));
    expect(restored).toEqual(JSON.parse(JSON.stringify(fixture)));
    const after=Performance.from_json_with_profile(JSON.stringify(restored.plan),JSON.stringify(restored.profile));
    try {
      for(const index of [6,2,0,5,1,4,3])expect(after.evaluate_rig_at(seekTimes[index])).toEqual(fixturePoses[index]);
      expect(JSON.parse(after.plan_json()).sourceEvents).toEqual(fixture.plan.sourceEvents);
    }finally{after.free();}
  },WASM_SHORT_PLAN_MS);
  it('preserves measured collision descriptors exactly and still accepts projects without them',()=>{
    const project=structuredClone(fixture),geometry=project.profile.bodyGeometry!;
    geometry.source='mesh-estimate';geometry.sampleCount=320;
    geometry.torso.halfExtents[2]=.12;
    geometry.handCapsules=[{start:[0,0,.02],end:[0,0,.09],radius:.025},{start:[0,0,.03],end:[0,0,.08],radius:.03}];
    // JSON canonicalizes signed zero; compare the persisted numeric contract.
    expect(parseProject(JSON.stringify(project)).profile.bodyGeometry).toEqual(JSON.parse(JSON.stringify(geometry)));
    delete project.profile.bodyGeometry;
    expect(parseProject(JSON.stringify(project)).profile.bodyGeometry).toBeUndefined();
  });
  it('preserves curved contact geometry and explicit tilt while old appearances remain flat',()=>{
    const project=structuredClone(fixture),hat=project.kit.find(piece=>piece.id==='hihat')!;
    const settings=resolvePieceVisual('studio',hat.id,{tilt:6});
    const body=createPieceModel(hat,settings,'studio',project.kit,false);
    const geometry=measureInstrumentGeometry(body.root,hat,'procedural');disposeModel(body.root);
    for(const kit of [project.kit,project.plan.kit]) for(const piece of kit) if(piece.id==='hihat'||piece.id==='openHat') piece.geometry=structuredClone(geometry);
    project.appearance.pieces.find(piece=>piece.id==='hihat')!.settings.tilt=6;
    const restored=parseProject(JSON.stringify(project));
    expect(restored.kit.find(piece=>piece.id==='hihat')!.geometry!.surface.radialProfile).toEqual(geometry.surface.radialProfile);
    expect(restored.appearance.pieces.find(piece=>piece.id==='hihat')!.settings.tilt).toBe(6);
    expect(restored.kit.find(piece=>piece.id==='hihat')!.geometry!.surface.motion).toEqual({kind:'translation',axis:[0,1,0],travelMeters:.025});
    const legacy=JSON.parse(JSON.stringify(project));delete legacy.appearance.pieces[0].settings.tilt;
    expect(parseProject(JSON.stringify(legacy)).appearance.pieces[0].settings.tilt).toBe(0);
    for(const kit of [project.kit,project.plan.kit]) kit.find(piece=>piece.id==='hihat')!.geometry!.surface.radialProfile!.points[1][0]=-1;
    expect(()=>parseProject(JSON.stringify(project))).toThrow();
  });
  it('round-trips oriented body bounds without reinterpreting legacy axis-aligned geometry',()=>{
    const project=structuredClone(fixture);
    const geometry={version:1 as const,source:'mesh-bounds' as const,referenceRadius:.2,
      body:{center:[.03,-.1,.05] as [number,number,number],halfExtents:[.15,.1,.16] as [number,number,number],
        rotation:[Math.sin(Math.PI/18),0,0,Math.cos(Math.PI/18)] as [number,number,number,number]},
      surface:{center:[0,0,0] as [number,number,number],normal:[0,1,0] as [number,number,number],radius:.15}};
    for(const kit of [project.kit,project.plan.kit]) kit.find(piece=>piece.id==='tomHigh')!.geometry=structuredClone(geometry);
    const restored=parseProject(JSON.stringify(project));
    expect(restored.kit.find(piece=>piece.id==='tomHigh')!.geometry).toEqual(geometry);
    expect(restored.plan.kit.find(piece=>piece.id==='tomHigh')!.geometry).toEqual(geometry);
    const mismatched=structuredClone(project);
    mismatched.plan.kit.find(piece=>piece.id==='tomHigh')!.geometry!.body.rotation=[0,0,0,1];
    expect(()=>parseProject(JSON.stringify(mismatched))).toThrow('layout differs');
    for(const kit of [project.kit,project.plan.kit]) delete kit.find(piece=>piece.id==='tomHigh')!.geometry!.body.rotation;
    const legacy=parseProject(JSON.stringify(project));
    expect(legacy.kit.find(piece=>piece.id==='tomHigh')!.geometry!.body).toEqual({center:geometry.body.center,halfExtents:geometry.body.halfExtents});
    expect(legacy.plan.kit.find(piece=>piece.id==='tomHigh')!.geometry!.body.rotation).toBeUndefined();
  });
  it('requires same-content relinking; renamed same files match and same-name edits do not',async()=>{
    const renamed=new File([await midiFile.arrayBuffer()],'renamed.mid'),edited=new File(['changed'],midiFile.name);
    const good=await fileReference('midi',renamed),bad=await fileReference('midi',edited);
    expect(good.sha256).toBe(fixture.assets[0].sha256);
    expect(missingProjectAssets(fixture,new Map([[bad.sha256,edited]]))).toHaveLength(1);
    expect(missingProjectAssets(fixture,new Map([[good.sha256,renamed]]))).toEqual([]);
  });
  it('preserves a long-song tempo change, offset and random-seek pose after reopening',async()=>{
    const project=structuredClone(fixture),bytes=makeTempoStudy();
    project.selection={tracks:[1],channel:9,mappingProfile:'gm',countInNote75:false,hihatPolicy:'literal',hihatOpenness:.2};
    const before=Performance.from_json_with_profile(plan_midi(bytes,JSON.stringify(project.selection)),JSON.stringify(project.profile));
    project.plan=JSON.parse(before.plan_json());project.kit=structuredClone(project.plan.kit);
    project.assets=[await fileReference('midi',new File([Uint8Array.from(bytes)],'Tempo Study.mid'))];
    project.outputTime=180.125;project.audio.offsetSeconds=-.25;
    const restored=parseProject(JSON.stringify(project));
    const after=Performance.from_json_with_profile(JSON.stringify(restored.plan),JSON.stringify(restored.profile));
    try {
      expect(restored.plan.duration).toBeCloseTo(240,5);
      expect(restored.plan.tempoMap).toHaveLength(2);
      expect(restored.audio.offsetSeconds).toBe(-.25);
      expect(restored.outputTime).toBe(180.125);
      for(const time of [239.625,96,0,95.75,96.375,180.125])expect(after.evaluate_rig_at(time)).toEqual(before.evaluate_rig_at(time));
      expect(JSON.parse(after.plan_json()).tempoMap).toEqual(project.plan.tempoMap);
    }finally{before.free();after.free();}
  },WASM_FULL_SCORE_MS);
  it('reopens explicit omission and hand directives without editing source events',()=>{
    const project=structuredClone(fixture),omitted=project.plan.hits.find(hit=>hit.instrument==='snare')!.sourceEventId!;
    const forced=project.plan.hits.find(hit=>hit.instrument==='crash')!.sourceEventId!;
    project.selection={...project.selection,omittedSourceEventIds:[omitted],handOverrides:{[forced]:1}};
    const candidate=Performance.from_json_with_profile(plan_midi(makeInterpretationDemo(),JSON.stringify(project.selection)),JSON.stringify(project.profile));
    project.plan=JSON.parse(candidate.plan_json());project.kit=structuredClone(project.plan.kit);
    const reopened=parseProject(JSON.stringify(project));
    try {
      expect(reopened.plan.sourceEvents).toEqual(fixture.plan.sourceEvents);
      expect(reopened.plan.interpretations?.find(event=>event.sourceEventId===omitted)?.kind).toBe('omitted');
      expect(reopened.plan.hits.some(hit=>hit.sourceEventId===omitted)).toBe(false);
      expect(reopened.selection.handOverrides).toEqual({[forced]:1});
      expect(reopened.plan.handOverrides).toEqual({[forced]:1});
    }finally{candidate.free();}
  },WASM_SHORT_PLAN_MS);
  it('accepts the engine-valid zero-duration score with a tick-zero strike',async()=>{
    const bytes=new Uint8Array([77,84,104,100,0,0,0,6,0,0,0,1,1,224,77,84,114,107,0,0,0,8,0,0x99,38,100,0,255,47,0]);
    const project=structuredClone(fixture);project.selection={tracks:[0],channel:9,mappingProfile:'gm',countInNote75:false,hihatPolicy:'literal',hihatOpenness:.2,omittedSourceEventIds:[],handOverrides:{}};
    const candidate=Performance.from_json_with_profile(plan_midi(bytes,JSON.stringify(project.selection)),JSON.stringify(project.profile));
    try {
      project.plan=JSON.parse(candidate.plan_json());project.kit=structuredClone(project.plan.kit);
      project.assets=[await fileReference('midi',new File([bytes],'Tick Zero.mid'))];project.outputTime=0;
      expect(parseProject(JSON.stringify(project)).plan.duration).toBe(0);
    }finally{candidate.free();}
  });
  it('rejects inconsistent intent, layout, asset links and unknown versions before UI changes',()=>{
    const rejected=(change:(project:DrumProject)=>void)=>{const project=structuredClone(fixture);change(project);expect(()=>parseProject(JSON.stringify(project))).toThrow();};
    rejected(project=>{project.schemaVersion=99 as 1;});
    rejected(project=>{project.selection.hihatPolicy='literal';});
    rejected(project=>{project.kit[1].position[0]+=.1;});
    rejected(project=>{project.assets[0].sha256='not-a-hash';});
    rejected(project=>{project.audio.source='wav';});
    rejected(project=>{project.rig='vrm';});
    rejected(project=>{project.appearance.pieces[0].settings.source='imported';});
    rejected(project=>{project.selection.omittedSourceEventIds=['1:1'];});
    rejected(project=>{project.selection.handOverrides={'1:1':1};});
    rejected(project=>{project.profile.bodyGeometry!.armRadii[0][0]=-1;});
    rejected(project=>{project.profile.bodyGeometry!.torso.center[0]=NaN;});
  });
  it('rejects unsafe presentation values and does not fetch asset references',()=>{
    const rejected=(change:(project:DrumProject)=>void)=>{const project=structuredClone(fixture);change(project);expect(()=>parseProject(JSON.stringify(project))).toThrow();};
    rejected(project=>{project.camera.position=[NaN,0,0];});
    rejected(project=>{project.camera.position=[...project.camera.target];});
    rejected(project=>{project.audio.offsetSeconds=301;});
    rejected(project=>{project.view.background='url(https://example.invalid)';});
    rejected(project=>{project.selection.tracks=[.5];});
    rejected(project=>{project.appearance.pieces.push(project.appearance.pieces[0]);});
  });
});

describe('FBX project references',()=>{
  const mapping = () => Object.fromEntries(['hips','spine','head',...['left','right'].flatMap(side=>['UpperArm','LowerArm','Hand','UpperLeg','LowerLeg','Foot'].map(part=>side+part))].map((name,index)=>[name,`0/${index}`]));
  const fbxProject = ():DrumProject => {
    const sha256='b'.repeat(64),project=structuredClone(fixture);
    project.profile.id=`fbx:${sha256}`;
    return {...project,rig:'fbx',fbx:{bones:mapping(),metersPerUnit:.01,textures:{'0':'body.png'}},
      assets:[...project.assets,{kind:'fbx',name:'character.fbx',sha256,bytes:100},{kind:'fbxTexture',name:'Body.PNG',sha256:'c'.repeat(64),bytes:200}]};
  };
  it('retains shared FBX mappings and textures while preserving fitted legacy playback',async()=>{
    const project=fbxProject();
    project.motionMode='shared';
    project.profile=structuredClone(fixture.profile);
    const reopened=parseProject(await projectDownload(project).text());
    expect(projectMotionMode(reopened)).toBe('shared');
    expect(reopened.fbx).toEqual(project.fbx);
    expect(reopened.assets).toEqual(project.assets);
    expect(()=>projectDownload({...project,assets:project.assets.slice(0,2)})).toThrow();
    project.profile.id=`fbx:${project.assets[1].sha256}`;
    expect(()=>projectDownload(project)).toThrow();
    project.motionMode='fitted';
    expect(projectMotionMode(parseProject(await projectDownload(project).text()))).toBe('fitted');
    project.profile.id=`fbx:${project.assets[2].sha256}`;
    expect(()=>projectDownload(project)).toThrow();
    project.profile.id=`fbx:${project.assets[1].sha256}`;
    delete project.motionMode;
    expect(projectMotionMode(parseProject(JSON.stringify(project)))).toBe('fitted');
  });
  it('rebuilds shared FBX contact markers after relinking and seeking in reverse',async()=>{
    const file=new File([encodeFBX(fbxDocument())],'authored.fbx');
    const asset=await fileReference('fbx',file),original=await loadLocalFBX(file);
    const project:DrumProject={...structuredClone(fixture),motionMode:'shared',rig:'fbx',assets:[...fixture.assets,asset],
      fbx:{bones:suggestFBXBones(fbxBones(original.scene)),metersPerUnit:original.metersPerUnit,textures:{}}};
    const sample=(state:DrumProject,loaded:LoadedFBX,poses:Float32Array[])=>{
      const model=new FBXHumanoidRigAdapter(loaded.scene,state.fbx!,`fbx:${asset.sha256}`,loaded.release);
      const rig=new SharedHumanoidRigAdapter(model);
      try {
        expect(projectMotionMode(state)).toBe('shared');
        expect(JSON.stringify(rig.setCalibration(state.calibration,state.kit))).toBe(JSON.stringify(state.profile));
        return poses.map(pose=>{rig.applyPose(pose);return rig.getContactSamples();});
      } finally {rig.dispose();}
    };
    const before=sample(project,original,fixturePoses);
    const reopened=parseProject(await projectDownload(project).text());
    const renamed=new File([file],'renamed.fbx');
    const linked=await fileReference('fbx',renamed);
    expect(missingProjectAssets(reopened,new Map([[fixture.assets[0].sha256,midiFile],[linked.sha256,renamed]]))).toEqual([]);
    const reverse=sample(reopened,await loadLocalFBX(renamed),[...fixturePoses].reverse());
    expect(reverse.reverse()).toEqual(before);
  });
  it('round-trips all material modes and accepts older settings without a mode',()=>{
    for(const materialMode of ['original','matte','unlit'] as const){
      const project=fbxProject();project.fbx!.materialMode=materialMode;
      expect(parseProject(JSON.stringify(project)).fbx!.materialMode).toBe(materialMode);
    }
    expect(parseProject(JSON.stringify(fbxProject())).fbx!.materialMode).toBeUndefined();
    const bad=fbxProject();(bad.fbx! as unknown as {materialMode:string}).materialMode='glossy';
    expect(()=>parseProject(JSON.stringify(bad))).toThrow();
  });
  it('round-trips explicit bone paths, units, texture assignments and hashes without changing older projects',()=>{
    const project=fbxProject();expect(parseProject(JSON.stringify(project))).toEqual(JSON.parse(JSON.stringify(project)));
    expect(parseProject(JSON.stringify(fixture)).fbx).toBeUndefined();
  });
  it('rejects inconsistent rig/assets, missing mapped textures, duplicate basenames and invalid mapping',()=>{
    const mutations=[
      (p:DrumProject)=>{p.rig='native';},
      (p:DrumProject)=>{delete p.fbx;},
      (p:DrumProject)=>{p.assets=p.assets.filter(a=>a.kind!=='fbx');},
      (p:DrumProject)=>{p.assets=p.assets.filter(a=>a.kind!=='fbxTexture');},
      (p:DrumProject)=>{p.assets.push({...p.assets[2],name:'body.png'});},
      (p:DrumProject)=>{p.fbx!.bones.leftHand=p.fbx!.bones.rightHand;},
      (p:DrumProject)=>{p.fbx!.metersPerUnit=0;},
      (p:DrumProject)=>{p.fbx!.textures['0']='https://example.invalid/body.png';},
    ];
    for(const mutate of mutations){const p=fbxProject();mutate(p);expect(()=>parseProject(JSON.stringify(p))).toThrow();}
  });
});
