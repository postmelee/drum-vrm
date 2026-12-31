// Shared fields of the solo project and the portable performance.
// Neither reader needs the other editor's camera, audio or asset loader.
import { conflictingMoves, safeMove, assigned, targets, type Correction, type Move } from './performance-analysis';
import { validFirst, validScoreGap, strokeSites, type StrokeEdit } from './stroke-analysis';
import { msg } from './i18n';
import type { HumanoidCalibration } from './rig-humanoid';
import { MAX_MIDI_SECONDS } from './studio-time';
import { validateBodyGeometry } from './body-geometry';
import type { PerformancePlan, RigProfile, Selection } from './types';

export const record=(value:unknown):Record<string,unknown>=>{
  if(!value||typeof value!=='object'||Array.isArray(value))throw new Error(msg("Invalid project object format.", "프로젝트 객체 형식이 잘못되었습니다."));
  return value as Record<string,unknown>;
};
export const number=(value:unknown,min:number,max:number)=>{
  if(typeof value!=='number'||!Number.isFinite(value)||value<min||value>max)throw new Error(msg("A project value is outside the supported range.", "프로젝트 수치가 지원 범위를 벗어납니다."));
  return value;
};
export const choice=<const T extends string>(value:unknown,values:readonly T[]):T=>{
  if(typeof value!=='string'||!values.includes(value as T))throw new Error(msg("Unsupported project setting.", "프로젝트 설정 값이 지원되지 않습니다."));
  return value as T;
};
export const bool=(value:unknown)=>{if(typeof value!=='boolean')throw new Error(msg("Invalid project selection value.", "프로젝트 선택 값이 잘못되었습니다."));return value;};
export const text=(value:unknown)=>{if(typeof value!=='string'||value.length>512||value.includes('\0'))throw new Error(msg("Invalid project string.", "프로젝트 문자열이 잘못되었습니다."));return value;};

/** Bound incoming data before the engine validates and rebuilds the full plan. */
export function readPerformance(input: Record<string, unknown>) {
  const profile=record(input.profile);
  if(profile.bodyGeometry!==undefined)validateBodyGeometry(profile.bodyGeometry);
  const plan=record(input.plan) as unknown as PerformancePlan;
  if(plan.schemaVersion!==2||!Array.isArray(plan.hits)||!Array.isArray(plan.sourceEvents)||plan.hits.length>50000||plan.sourceEvents.length>200000)throw new Error(msg("The project performance plan is invalid or too large.", "프로젝트 연주 계획이 잘못되었거나 너무 큽니다."));
  number(plan.duration,0,MAX_MIDI_SECONDS);
  return { plan, profile: profile as unknown as RigProfile };
}

export function readCalibration(value: unknown): HumanoidCalibration {
  const calibration=record(value);
  return {seatHeight:number(calibration.seatHeight,.3,1.2),seatForward:number(calibration.seatForward,-.5,.5),palmOrientation:choice(calibration.palmOrientation,['natural','up','inward','down'])};
}

export function readSelection(value: unknown, plan: PerformancePlan): Selection {
  const selection=record(value);
  if(!Array.isArray(selection.tracks)||!selection.tracks.length||selection.tracks.length>512)throw new Error(msg("Invalid project track selection.", "프로젝트 트랙 선택이 잘못되었습니다."));
  const tracks=selection.tracks.map(track=>{const n=number(track,0,511);if(!Number.isInteger(n))throw new Error(msg("Track numbers must be integers.", "트랙 번호가 정수가 아닙니다."));return n;});
  const mappingProfile=choice(selection.mappingProfile,['gm','logicDkdGm','songsterrDownloader']),hihatPolicy=choice(selection.hihatPolicy,['literal','shortOpenClose']);
  const countInNote75=bool(selection.countInNote75),hihatOpenness=number(selection.hihatOpenness,.05,1);
  const omittedInput=selection.omittedSourceEventIds??[],handInput=record(selection.handOverrides??{});
  if(!Array.isArray(omittedInput)||omittedInput.length>50000||Object.keys(handInput).length>50000)throw new Error(msg("The project contains too many note edits.", "프로젝트 음표 편집이 너무 큽니다."));
  const omittedSourceEventIds=omittedInput.map(text);
  if(new Set(omittedSourceEventIds).size!==omittedSourceEventIds.length)throw new Error(msg("The project contains duplicate note omissions.", "프로젝트 음표 제외가 중복됩니다."));
  const handOverrides:Record<string,0|1>=Object.create(null);
  for(const [id,value] of Object.entries(handInput)){text(id);if(value!==0&&value!==1)throw new Error(msg("Invalid playing-hand assignment.", "연주 손 지정이 잘못되었습니다."));handOverrides[id]=value;}
  const sortedHands=(value:Record<string,0|1>)=>Object.entries(value).sort(([a],[b])=>a.localeCompare(b));
  if(JSON.stringify([...omittedSourceEventIds].sort())!==JSON.stringify([...(plan.omittedSourceEventIds??[])].sort())||JSON.stringify(sortedHands(handOverrides))!==JSON.stringify(sortedHands(plan.handOverrides??{})))throw new Error(msg("The saved note edits differ from the performance plan.", "저장한 음표 편집과 계획이 다릅니다."));
  if(mappingProfile!==plan.mappingProfile||hihatPolicy!==plan.hihatPolicy||countInNote75!==plan.countInNote75||hihatOpenness!==plan.hihatOpenness)throw new Error(msg("The saved interpretation settings differ from the performance plan.", "저장한 해석 설정과 계획이 다릅니다."));
  const channel=selection.channel===null?null:number(selection.channel,0,15);
  if(channel!==null&&!Number.isInteger(channel))throw new Error(msg("Channel numbers must be integers.", "채널 번호가 정수가 아닙니다."));
  return {tracks,channel,mappingProfile,countInNote75,hihatPolicy,hihatOpenness,omittedSourceEventIds,handOverrides};
}

export function readEdits(input: Record<string,unknown>, plan: PerformancePlan) {
  let strokeEdits:StrokeEdit[]|undefined;
  if(input.strokeEdits!==undefined){
    const invalid=()=>new Error(msg('Invalid snare stroke edits.', '스네어 동작 설정이 잘못되었습니다.'));
    if(!Array.isArray(input.strokeEdits)||input.strokeEdits.length>plan.hits.length)throw invalid();
    const ids=new Map(strokeSites(plan.hits).map(e=>[e.id,e]));
    strokeEdits=input.strokeEdits.map(value=>{
      const e=record(value),id=text(e.id),gap=number(e.gap,20,75),strength=number(e.strength,10,100);
      const site=ids.get(id);
      const scoreGap=e.scoreGap===undefined?undefined:number(e.scoreGap,20,140);
      if(scoreGap!==undefined&&(!site||!validScoreGap(scoreGap,site.rest,plan.duration-site.hit.time)))throw invalid();
      const firstMs=e.firstMs===undefined?undefined:number(e.firstMs,-100,100);
      if(firstMs!==undefined&&(!site||!validFirst(firstMs,scoreGap,site.hit.time,site.lead)))throw invalid();
      if(!ids.delete(id)||!Number.isInteger(gap)||!Number.isInteger(strength))throw invalid();
      return {id,choice:choice(e.choice,['flam','double']),gap,strength,...(scoreGap?{scoreGap}:{}),...(firstMs?{firstMs}:{})};
    });
  }
  let correction:Correction|undefined;
  if(input.correction!==undefined){
    const data=record(input.correction);
    const invalid=()=>new Error(msg('Invalid performance corrections.', '연주 보정 값이 잘못되었습니다.'));
    if(!Array.isArray(data.moves)||!Array.isArray(data.accents)||data.accents.length>plan.hits.length||data.moves.length>512)throw invalid();
    const ids=new Set(plan.hits.filter(h=>assigned(h.instrument,h.limb)).map(h=>h.sourceEventId));
    const accents=data.accents.map(raw=>{
      const a=record(raw),id=text(a.id),value=number(a.value,-180,180),bounce=number(a.bounce,-324,324);
      if(!ids.delete(id)||!Number.isInteger(value)||!Number.isInteger(bounce))throw invalid();
      return {id,value,bounce};
    });
    const moves:Move[]=[];
    for(const item of data.moves){
      const m=record(item),hand=number(m.hand,0,3);
      if(hand!==0&&hand!==1&&hand!==2&&hand!==3)throw invalid();
      const move:Move={id:text(m.id),hand,...(m.method!==undefined?{method:choice(m.method,['skip','metal','roll','ghost','merge','cross','layer','shift','sequence'])}:{}),at:number(m.at,0,plan.duration),target:choice(m.target,targets),
        strength:number(m.strength,10,100),...(m.from!==undefined?{from:choice(m.from,targets)}:{})};
      if(m.sequence!==undefined){
        const s=record(m.sequence);
        if(!Array.isArray(s.others)||s.others.length<1||s.others.length>3)throw invalid();
        move.sequence={kind:choice(s.kind,['single','kicks','layeredKicks','rest','lighter']),
          start:number(s.start,0,plan.duration),end:number(s.end,0,plan.duration),others:s.others.map(id=>text(id)),
          ...(s.second!==undefined?{second:number(s.second,0,plan.duration)}:{})};
      }
      if(!safeMove(move,plan.hits,plan.duration,strokeEdits??[])||moves.some(other=>conflictingMoves(other,move)))throw invalid();
      moves.push(move);
    }
    correction={accents,moves};
  }
  return {strokeEdits,correction};
}
