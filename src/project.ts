import { readStickFit, type StickFit } from './stick-fit';
import { validEnding } from './ending';
import { validTempo } from './tempo-sync';
import { bool, choice, number, readCalibration, readEdits, readPerformance, readSelection, record, text } from './performance-fields';
import type { Correction, Move } from './performance-analysis';
import type { StrokeEdit } from './stroke-analysis';
import { crashAngles, crashes, lenses, styles, minimumShot, type CameraTrack } from './camera-track';
import { PRE_ROLL, outputDuration, songAtOutput } from './studio-time';
import { fitVideo, MAX_SYNC_POINTS, type SyncPoints } from './two-point-sync';
import type { VideoSync } from './youtube-preview';
import { validateFBXConfig, imageKey, type FBXConfig } from './fbx-config';
import { MAX_MIDI_SECONDS } from './studio-time';
import { msg } from './i18n';
import { sameKitLayout, validateKitLayout } from './kit-calibration';
import { validateHitResponse, type HitResponseSettings } from './hit-response';
import { resolvePieceVisual, type KitPresetId, type PieceVisualSettings } from './model-procedural';
import { NATIVE_RIG_ID, type HumanoidCalibration } from './rig-humanoid';
import { SPACE_PRESETS, type SpacePreset } from './studio-environment';
import type { SceneViewState } from './scene';
import type { KitPiece, PerformancePlan, PieceId, RigProfile, Selection } from './types';

export const PROJECT_SCHEMA_VERSION = 1;
export const MAX_PROJECT_BYTES = 32 * 1024 * 1024;
export type MotionMode = 'shared' | 'fitted';

/** Validate exactly the UTF-8 JSON that will be downloaded and reopened. */
export function projectDownload(project: DrumProject): Blob {
  const json = JSON.stringify(project);
  parseProject(json);
  return new Blob([json], { type: 'application/json' });
}
export interface ProjectAsset { kind:'midi'|'wav'|'vrm'|'fbx'|'fbxTexture'|'drumPart'; name:string; sha256:string; bytes:number; pieceId?:PieceId; }
export interface DrumProject {
  stickFit?: StickFit;
  format:'drum-vrm-project';schemaVersion:1;
  engineModuleSha256:string;
  plan:PerformancePlan;profile:RigProfile;selection:Selection;
  calibration:HumanoidCalibration;kit:KitPiece[];
  /** The motion profile can belong to the native skeleton even when a model is visible. */
  motionMode?:MotionMode;
  rig:'native'|'vrm'|'fbx';fbx?:FBXConfig;assets:ProjectAsset[];
  appearance:{preset:KitPresetId;pieces:{id:PieceId;settings:PieceVisualSettings}[]};
  camera:SceneViewState;cameraTrack?:CameraTrack;hitResponse:HitResponseSettings;
  strokeEdits?: StrokeEdit[];
  correction?: Correction;
  youtube?: VideoSync;
  audio:{source:'synthesized'|'wav';offsetSeconds:number;keepEnding?:boolean;tempo?:SyncPoints;ending?:Move[];volume:number};
  view:{theme:'light'|'dark';background:string;skeleton:boolean;model:boolean;character:boolean;timelineZoom:number;
    space?:SpacePreset;lighting?:number;gestures?:boolean;motionBlur?:boolean};
  outputTime:number;
}
/** Older model projects always used the measured character for planning. */
export function projectMotionMode(project: Pick<DrumProject, 'motionMode' | 'rig'>): MotionMode {
  return project.motionMode ?? (project.rig === 'native' ? 'shared' : 'fitted');
}
const color=(value:unknown)=>{const result=text(value);if(!/^#[0-9a-f]{6}$/i.test(result))throw new Error(msg("Invalid project color.", "프로젝트 색상이 잘못되었습니다."));return result;};

export function validateProjectView(value:unknown):SceneViewState {
  const camera=record(value),vector=(v:unknown):[number,number,number]=>{
    if(!Array.isArray(v)||v.length!==3)throw new Error(msg("Invalid camera vector.", "카메라 벡터가 잘못되었습니다."));
    return v.map(n=>number(n,-100,100)) as [number,number,number];
  };
  const position=vector(camera.position),target=vector(camera.target);
  if(Math.hypot(...position.map((v,i)=>v-target[i]))<.01)throw new Error(msg("The camera position is too close to its target.", "카메라 위치와 목표가 너무 가깝습니다."));
  return {view:choice(camera.view,['stage','front','top','left','right','player']),position,target,
    fov:number(camera.fov,15,100),near:number(camera.near,.005,.5)};
}

export function validateCameraTrack(value: unknown, duration:number):CameraTrack {
  const track = record(value);
  const invalid = () => new Error(msg('Invalid camera track.', '카메라 트랙이 올바르지 않습니다.'));
  if (!Array.isArray(track.shots) || !track.shots.length || track.shots.length > 3100) throw invalid();
  const end = songAtOutput(outputDuration({duration}));
  let previous = -Infinity;
  const shots = track.shots.map((item,i) => {
    const shot = record(item);
    const start = number(shot.start,-PRE_ROLL,end - minimumShot + 1e-8);
    if ((!i && start !== -PRE_ROLL) || start - previous < minimumShot - 1e-8) throw invalid();
    previous = start;
    const manual = bool(shot.manual);
    if ((shot.from === undefined) !== (shot.to === undefined) || (shot.from && !manual)) throw invalid();
    const motion = number(shot.motion,-1.5,1.5);
    const margin = .75 - Math.abs(motion)/2;
    const lens = choice(shot.lens,lenses);
    if ((lens === 'crashFocus') !== (shot.focus !== undefined)) throw invalid();
    const focus = lens === 'crashFocus' ? record(shot.focus) : undefined;
    return {start, manual, locked:bool(shot.locked), lens, motion,
      ...(focus ? {focus:{piece:choice(focus.piece,crashes),at:number(focus.at,-PRE_ROLL,end),
        ...(focus.angle !== undefined ? {angle:choice(focus.angle,crashAngles)} : {}),
        duration:number(focus.duration,.1,2),blur:number(focus.blur,0,1)}} : {}),
      ...(shot.offset !== undefined ? {offset:number(shot.offset,-margin-1e-12,margin+1e-12)} : {}),
      ...(shot.from !== undefined ? {from:validateProjectView(shot.from),to:validateProjectView(shot.to)} : {})};
  });
  return {enabled:bool(track.enabled),style:choice(track.style,styles),strength:number(track.strength,0,1),shots};
}

/** The browser validates bounded presentation fields; Rust validates the full
 * source/interpretation/plan contract before an evaluator is committed. */
export function parseProject(json:string):DrumProject {
  if(new TextEncoder().encode(json).length>MAX_PROJECT_BYTES)throw new Error(msg("The project must be no larger than 32 MiB.", "프로젝트는 32 MiB 이하여야 합니다."));
  const input=record(JSON.parse(json));
  if(input.format!=='drum-vrm-project'||input.schemaVersion!==PROJECT_SCHEMA_VERSION)throw new Error(msg("Unsupported project format or version.", "지원하지 않는 프로젝트 형식 또는 버전입니다."));
  const { profile, plan } = readPerformance(input);
  const kit=validateKitLayout(input.kit as KitPiece[]);
  // Rust and the displayed kit may serialize the same nested descriptors in
  // different key orders. Use the same physical comparison as the renderer.
  if(!sameKitLayout(kit,validateKitLayout(plan.kit)))throw new Error(msg("The saved layout differs from the performance plan.", "저장한 배치와 계획의 배치가 다릅니다."));
  const selection=readSelection(input.selection,plan),appearance=record(input.appearance),audio=record(input.audio),view=record(input.view);
  const rig=choice(input.rig,['native','vrm','fbx']);
  if(!Array.isArray(input.assets)||input.assets.length>77)throw new Error(msg("Invalid project asset references.", "프로젝트 파일 참조가 잘못되었습니다."));
  const assetIds=new Set<string>();
  const assets=input.assets.map(value=>{
    const a=record(value),kind=choice(a.kind,['midi','wav','vrm','fbx','fbxTexture','drumPart']),name=text(a.name),sha256=text(a.sha256),bytes=number(a.bytes,1,100*1024*1024);
    if(!/^[0-9a-f]{64}$/.test(sha256)||!Number.isInteger(bytes))throw new Error(msg("Invalid project asset hash or size.", "프로젝트 입력 해시·크기가 잘못되었습니다."));
    const pieceId=kind==='drumPart'?choice(a.pieceId,kit.map(piece=>piece.id)):undefined;
    const id=`${kind}:${kind==='fbxTexture'?imageKey(name):pieceId??''}`;if(assetIds.has(id))throw new Error(msg("The project contains duplicate asset references.", "프로젝트 파일 참조가 중복됩니다."));assetIds.add(id);
    return {kind,name,sha256,bytes,...(pieceId?{pieceId}:{})};
  });
  if(!assetIds.has('midi:')||(rig==='vrm')!==assetIds.has('vrm:'))throw new Error(msg("A MIDI or VRM asset reference is missing or inconsistent.", "MIDI 또는 VRM 파일 참조가 누락되었거나 일치하지 않습니다."));
  const fbx=rig==='fbx'?validateFBXConfig(input.fbx):undefined;
  if((rig==='fbx')!==assetIds.has('fbx:')||(rig!=='fbx'&&(input.fbx!==undefined||assets.some(a=>a.kind==='fbxTexture'))))throw new Error(msg('FBX references or settings are inconsistent.', 'FBX 참조 또는 설정이 일치하지 않습니다.'));
  const motionMode=input.motionMode===undefined?undefined:choice(input.motionMode,['shared','fitted']);
  const stickFit=readStickFit(input.stickFit, motionMode, assets.find(a=>a.kind==='vrm')?.sha256 ?? '');
  const expectedProfileId=rig==='native'||projectMotionMode({rig,motionMode})==='shared'
    ? NATIVE_RIG_ID
    : `${rig==='vrm'?'vrm1':'fbx'}:${assets.find(asset=>asset.kind===rig)!.sha256}`;
  if(profile.id!==expectedProfileId)throw new Error(msg('The saved profile does not match the motion mode and character.', '저장한 프로필이 동작 적용 방식과 캐릭터에 맞지 않습니다.'));
  const images=assets.filter(a=>a.kind==='fbxTexture');
  if(images.length>64||images.reduce((n,a)=>n+a.bytes,0)>50*1024*1024||images.some(a=>! /\.(png|jpe?g)$/i.test(a.name)))throw new Error(msg('Invalid FBX texture references.', 'FBX 텍스처 참조가 올바르지 않습니다.'));
  if(fbx&&Object.values(fbx.textures).some(name=>!images.some(a=>imageKey(a.name)===name)))throw new Error(msg('An assigned FBX texture reference is missing.', '지정한 FBX 텍스처 참조가 없습니다.'));
  const audioSource=choice(audio.source,['synthesized','wav']);
  const tempo=audio.tempo;
  if(tempo!==undefined&&(audioSource!=='wav'||!validTempo(tempo,plan.duration)))throw Error(msg('Check the drum recording.','드럼 음원을 확인해 주세요.'));
  const ending=audio.ending;
  if(ending!==undefined&&!validEnding(ending,tempo,plan.hits.at(-1)?.time??NaN))throw Error(msg('Invalid performance corrections.', '연주 보정 값이 잘못되었습니다.'));
  if((audioSource==='wav')!==assetIds.has('wav:'))throw new Error(msg("A WAV asset reference is missing or inconsistent.", "WAV 파일 참조가 누락되었거나 일치하지 않습니다."));
  const preset=choice(appearance.preset,['studio','vintage','electronic','library','batoski','smoj']);
  if(!Array.isArray(appearance.pieces)||appearance.pieces.length>9)throw new Error(msg("Invalid drum appearance list.", "드럼 외형 목록이 잘못되었습니다."));
  const ids=new Set<PieceId>();
  const pieces=appearance.pieces.map(value=>{
    const p=record(value),id=choice(p.id,kit.map(piece=>piece.id));
    if(id==='openHat'||id==='pedalHat'||ids.has(id))throw new Error(msg("The drum appearance list contains duplicates.", "드럼 외형이 중복됩니다."));ids.add(id);
    const settings=record(p.settings),source=choice(settings.source,['procedural','library','imported']);
    if((source==='imported')!==assetIds.has(`drumPart:${id}`))throw new Error(msg("A drum model asset reference is missing or inconsistent.", "드럼 모델 파일 참조가 누락되었거나 일치하지 않습니다."));
    return {id,settings:{...resolvePieceVisual(preset,id,{finish:color(settings.finish),model:choice(settings.model,['standard','deep','compact']),scale:number(settings.scale,.65,1.4),rotation:number(settings.rotation,-360,360),tilt:number(settings.tilt??0,-30,30)}),finishOverride:bool(settings.finishOverride??false),source}};
  });
  if(pieces.length!==kit.filter(piece=>!['openHat','pedalHat'].includes(piece.id)).length)throw new Error(msg("Drum appearance settings are missing.", "드럼 외형 설정이 누락되었습니다."));
  let youtube: VideoSync | undefined;
  if (input.youtube !== undefined) {
    const sync = record(input.youtube), videoId = text(sync.videoId);
    if (!/^[\w-]{11}$/.test(videoId)) throw new Error(msg('Invalid YouTube video ID.', 'YouTube 영상 ID가 올바르지 않습니다.'));
    youtube = {videoId, offsetSeconds:number(sync.offsetSeconds,-360,86400), tempoPercent:number(sync.tempoPercent,50,200)};
    if (sync.points !== undefined) {
      const invalid = () => new Error(msg('Invalid video sync points.', '영상 싱크 기준점이 올바르지 않습니다.'));
      if (!Array.isArray(sync.points) || sync.points.length < 2 || sync.points.length > MAX_SYNC_POINTS) throw invalid();
      const points = sync.points.map(value => {
        const p = record(value);
        return {midi:number(p.midi,0,plan.duration), video:number(p.video,0,86400)};
      }) as SyncPoints;
      const fit = fitVideo(points,plan.duration);
      if (typeof fit === 'string' || youtube.offsetSeconds !== fit.offsetSeconds || youtube.tempoPercent !== fit.tempoPercent) throw invalid();
      youtube.points = points;
    }
  }
  const engineModuleSha256=text(input.engineModuleSha256);if(!/^[0-9a-f]{64}$/.test(engineModuleSha256))throw new Error(msg("Invalid engine identifier.", "엔진 식별자가 잘못되었습니다."));
  const {strokeEdits,correction}=readEdits(input,plan);
  return {format:'drum-vrm-project',schemaVersion:1,...(stickFit?{stickFit}:{}),...(correction?{correction}:{}),...(strokeEdits?{strokeEdits}:{}),engineModuleSha256,plan,profile,kit,rig,assets,...(motionMode?{motionMode}:{}),...(fbx?{fbx}:{}),
    calibration:readCalibration(input.calibration),
    selection,appearance:{preset,pieces},camera:validateProjectView(input.camera),
    ...(input.cameraTrack === undefined ? {} : {cameraTrack:validateCameraTrack(input.cameraTrack,plan.duration)}),
    hitResponse:validateHitResponse(record(input.hitResponse) as unknown as HitResponseSettings),
    ...(youtube ? {youtube} : {}),
    audio:{source:audioSource,...(tempo?{tempo}:{}),...(ending?{ending}:{}),...(bool(audio.keepEnding??false)&&audioSource==='wav'?{keepEnding:true}:{}),offsetSeconds:number(audio.offsetSeconds,-300,300),volume:number(audio.volume,0,1)},
    view:{theme:choice(view.theme,['light','dark']),background:color(view.background),skeleton:bool(view.skeleton),model:bool(view.model),character:bool(view.character),timelineZoom:number(view.timelineZoom,1,16),
      ...(view.space === undefined ? {} : {space:choice(view.space,SPACE_PRESETS)}),
      ...(view.lighting === undefined ? {} : {lighting:number(view.lighting,0,1.5)}),
      ...(view.gestures === undefined ? {} : {gestures:bool(view.gestures)}),
      ...(view.motionBlur === undefined ? {} : {motionBlur:bool(view.motionBlur)})},
    outputTime:number(input.outputTime,0,MAX_MIDI_SECONDS+1)};
}

export async function fileReference(kind:ProjectAsset['kind'],file:File,pieceId?:PieceId):Promise<ProjectAsset> {
  const hash=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
  return {kind,name:file.name,bytes:file.size,sha256:[...new Uint8Array(hash)].map(value=>value.toString(16).padStart(2,'0')).join(''),...(pieceId?{pieceId}:{})};
}
export function missingProjectAssets(project:DrumProject,files:ReadonlyMap<string,File>):ProjectAsset[] {
  return project.assets.filter(asset=>!files.has(asset.sha256)||files.get(asset.sha256)!.size!==asset.bytes);
}
let moduleHash:Promise<string>|undefined;
export function projectEngineHash():Promise<string> {
  return moduleHash??=(async()=>{
    const response=await fetch(new URL('./wasm/drum_engine_bg.wasm',import.meta.url));
    if(!response.ok)throw new Error(msg("The project engine identifier could not be read.", "프로젝트 엔진 식별자를 읽지 못했습니다."));
    const hash=await crypto.subtle.digest('SHA-256',await response.arrayBuffer());
    return [...new Uint8Array(hash)].map(value=>value.toString(16).padStart(2,'0')).join('');
  })().catch(error=>{moduleHash=undefined;throw error;});
}
