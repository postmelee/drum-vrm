import { TimingPreview, type TimingHost } from './timing-preview';
import { alignedRecovery, preservesChoice } from './final-review';
import { AppliedLevels, followLevels } from './sync-dynamics';
import { highlights, mixAccent, prepareRecommendation, Recommendation, recommendationMix, reliableClock } from './recommended-review';
import { audition, dualFilter, manualOmission, reviewEntries, resonanceAuditions } from './miss-review';
import { attackWindows, audioBlock } from './quiet-attacks';
import { stereoWindows } from './stereo-attacks';
import { intervalWindows } from './roll-separation';
import { audioChecks, type View } from './audio-checks';
import { checkPanel, drawChecks, showCheck, updateCheckMenu } from './check-panel';
import { reviewTiming, type Evidence } from './attack-review';
import { tempoTime } from './tempo-sync';
import { bindText, msg, bindAttribute } from './i18n';
import { setButtonIcon } from './icons';
import { StrokePlayback, reviewClip } from './stroke-playback';
import { prepareFile } from './recording-analysis';
import { ANALYSIS_RATE, MAX_RECORDING_SECONDS } from './recording-sync';
import type { StrokeEdit, StrokeChoice } from './stroke-analysis';
import { conflictingMoves, emptyCorrection, groupOf, pedal, safeMove, foot, type Target, type Accent, type Analysis, type Correction, type Measurement } from './performance-analysis';
import type { EndingPick } from './ending';
import type { Move } from './performance-analysis';
import { chooseRecovery, chooseSequence, sequenceChoice } from './correction-panel';
import { isKickPair, sequenceIds, sequenceEnd, expandMoves } from './motion-sequence';
import { chooseDensity, phraseFor, batchFor, toggleBatch, names, moveEntry, options, reviewTabs, dynamicsTools, applied, kind, matchesFilter, asMove, filters, levelClips, restoreReview, mergeReview, type Entry } from './correction-panel';
import type { Lens } from './camera-track';
import { outputAtSong } from './studio-time';
import type { PerformancePlan } from './types';
import './stroke-review.css';

export const strokeSource=`
  <button id="stroke-wav" hidden disabled></button>
  <button id="stroke-import" disabled>${msg('Analyze drum audio…','드럼 음원 분석…')}</button>
  <input hidden type="file" id="stroke-file" accept="audio/*,.wav,.mp3,.flac,.m4a">
  <button id="stroke-release" hidden>${msg('Remove reference audio','참고 음원 제거')}</button>`;

const choices:Record<StrokeChoice,string>={
  original:msg('Original','원본'),flam:msg('Flam','플램'),double:msg('Double','더블'),
};
export const strokeBar=`
  <section id="stroke-quick" hidden aria-label="${msg('Performance corrections','연주 보정')}">
    <button id="stroke-recommend" aria-pressed="false"></button>
    <button id="stroke-picks" aria-controls="stroke-bar"></button>
    <button id="stroke-more" aria-controls="stroke-bar">${msg('Fine-tune','세부 조정')}</button>
  </section>
  <section id="stroke-bar" aria-label="${msg('Performance corrections','연주 보정')}" hidden>
    ${reviewTabs}
    ${checkPanel}
    ${dynamicsTools}
    <div id="stroke-nav">
      <button id="stroke-prev" aria-label="${msg('Previous stroke','이전 타격')}">‹</button>
      <span><span id="stroke-kind"></span> <output id="stroke-count"></output></span>
      <button id="stroke-next" aria-label="${msg('Next stroke','다음 타격')}">›</button>
    </div>
    <div id="stroke-transport">
      <button id="stroke-play"></button>
      <button id="stroke-loop" data-glyph="repeat" aria-pressed="false" aria-label="${msg('Repeat preview','미리보기 반복')}" title="${msg('Repeat preview','미리보기 반복')}"></button>
      <button id="stroke-speed" title="${msg('Review speed','비교 속도')}">0.5×</button>
    </div>
    <div id="stroke-choices">${Object.entries(choices).map(([key,label])=>`<button data-stroke="${key}">${label}</button>`).join('')}<button id="stroke-omit" hidden>${msg('Skip hit','타격 생략')}</button></div>
    <label id="stroke-wave"><canvas aria-hidden="true"></canvas>
      <input id="stroke-scrub" aria-label="${msg('Scrub stroke (ms)','타격 위치 탐색(ms)')}" type="range" min="-120" max="160" step="1" value="0">
    </label>
    <div id="stroke-actions">
      <button id="stroke-hand" hidden></button>
      <button id="stroke-jump" hidden>${msg('Review ↗','검토 ↗')}</button>
      <button id="stroke-scope" hidden></button>
      <button id="stroke-metric" hidden></button>
      <button id="stroke-adjust" aria-controls="stroke-tools" data-glyph="adjust" aria-expanded="false">${msg('Adjust','조절')}</button>
      <button id="stroke-close" aria-label="${msg('Close comparison','비교 닫기')}" title="${msg('Close comparison (Esc)','비교 닫기 (Esc)')}"></button>
    </div>
    <div id="stroke-tools" hidden>
      <label id="stroke-destination">${msg('Drum','악기')} <select id="stroke-target">${options(names)}</select></label>
      <label id="stroke-spacing">${msg('Gap','간격')} <input id="stroke-gap" type="range" min="20" max="75"><output id="stroke-ms"></output></label>
      <label><span id="stroke-strength"></span> <input id="stroke-force" type="range" min="10" max="100"><output id="stroke-percent"></output></label>
    </div>
  </section>`;

async function detect(buffer:AudioBuffer,plan:PerformancePlan,signal:AbortSignal) {
  if(buffer.duration<12||buffer.duration>MAX_RECORDING_SECONDS)
    throw msg('Choose a recording from 12 seconds to 7 minutes.', '12초~7분 길이의 음원을 선택하세요.');
  const context=new OfflineAudioContext(1,Math.floor(Math.min(buffer.duration,MAX_RECORDING_SECONDS)*ANALYSIS_RATE),ANALYSIS_RATE);
  const source=context.createBufferSource();
  source.buffer=buffer;
  source.connect(context.destination);
  source.start();
  const mono=await context.startRendering();
  signal.throwIfAborted();
  const samples=mono.getChannelData(0).slice();
  const worker=new Worker(new URL('./stroke-analysis.worker.ts',import.meta.url),{type:'module'});
  try{
    const results=await new Promise<Analysis>((resolve,reject)=>{
      signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
      worker.onerror=()=>reject(Error());
      worker.onmessage=e=>{
        if(!e.data.windows&&!e.data.block&&!e.data.stereo&&!e.data.intervals){resolve(e.data);return;}
        try{
          const channels=Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i));
          if(e.data.stereo||e.data.intervals){
            const slices=e.data.intervals?intervalWindows(channels,e.data.intervals):stereoWindows(channels,e.data.stereo);
            worker.postMessage(slices,slices.flatMap(w=>w.map(c=>c.buffer)));
            return;
          }
          if(e.data.block){
            const {start,count}=e.data.block;
            const block=audioBlock(channels,start,count);
            worker.postMessage(block,[block.buffer]);
            return;
          }
          const windows=attackWindows(channels,e.data.windows);
          worker.postMessage(windows,windows.map(w=>w.buffer));
        }catch(error){reject(error);}
      };
      const hits=plan.hits.map(({instrument,time,velocity,sourceEventId,limb,articulation})=>({instrument,time,velocity,sourceEventId,limb,articulation}));
      worker.postMessage({samples,hits,duration:plan.duration,stereo:buffer.numberOfChannels===2},[samples.buffer]);
    });
    return {results,mono,buffer};
  }finally{worker.terminate();}
}

interface ReviewHost extends TimingHost {
  align:(clock:NonNullable<ReturnType<TimingHost['tempo']>>)=>void;
  camera:(active:boolean,lens?:Lens|'footHat'|'feet'|'handFoot')=>void;
  apply:(edits:StrokeEdit[],correction:Correction,preview:boolean)=>void;
  volume:()=>number;
  reveal:()=>void;
  warn:(title:string)=>void;
  done:(title:string)=>void;
}

export function mountStrokeReview(host:ReviewHost){
  const timing=new TimingPreview(host);
  let automated=new AppliedLevels();
  const get=<T extends HTMLElement=HTMLButtonElement>(id:string)=>document.getElementById('stroke-'+id) as T;
  const bar=get<HTMLElement>('bar'), markers=get<HTMLElement>('markers'), toggle=get('toggle');
  const release=get('release');
  const input=get<HTMLInputElement>('file'), load=get('import');
  const analyzeWav=get('wav'),quick=get<HTMLElement>('quick'),recommend=get('recommend'),picks=get('picks');
  let featured:Entry[]=[],reliable=false,receipt:Recommendation|undefined;
  const manualLevels=new Set<string>();
  let cached:{wav:WeakRef<AudioBuffer>;base?:Evidence['clock']}|undefined;
  let suggestion:ReturnType<typeof prepareRecommendation>;
  const gap=get<HTMLInputElement>('gap'), force=get<HTMLInputElement>('force'), scrub=get<HTMLInputElement>('scrub');
  const loop=get('loop'), speed=get('speed'), wave=get<HTMLLabelElement>('wave').querySelector('canvas')!;
  const buttons=bar.querySelectorAll<HTMLButtonElement>('[data-stroke]');
  let plan:PerformancePlan|null=null, entries:Entry[]=[], index=0;
  let levels:Measurement[]=[],accents:Accent[]=[],dynamic=false,holding=false;
  const destination=get<HTMLSelectElement>('target');
  const filter=get<HTMLSelectElement>('filter'),group=get<HTMLSelectElement>('group');
  const view=get<HTMLSelectElement>('view'),stats=get('stats');
  let scores:ReturnType<typeof audioChecks>['scores']=[];
  const sliders=['mix','contrast','bounce'].map(key=>get<HTMLInputElement>(key));
  const [mix,contrast,bounce]=sliders;
  let range=levelClips(levels,'all');
  let visible:Entry[]=[];
  let evidence:Evidence|undefined,includeWeak=false,grouped=true;
  let hasChecks=false;
  let audit:Entry[]=[];
  const dual=()=>!dynamic&&dualFilter(filter.value)&&!!evidence?.spectrum;
  const auditMode=()=>!dynamic&&(filter.value==='missing'||dual())&&!!evidence;
  let comparison:StrokeChoice|'omit'|undefined;
  let returnAfterSync:{entry:Entry;index:number}|undefined;
  function checked(next:Entry[]){
    if(!plan||!evidence?.spectrum?.length)return true;
    const changed=new Map(next.map(n=>[n.id,n]));
    const current=[...correction().moves,...endingMoves()];
    const after=[...regular().flatMap(n=>asMove(changed.get(n.id)??n)),...endingMoves()];
    const added=next.flatMap(n=>n.selected&&n.proposal?.recovery?[n.proposal]:[]);
    const valid=after.every((m,i)=>!changed.has(m.id)||safeMove(m,plan!.hits,plan!.duration,edits())&&
      after.every((other,j)=>i===j||!conflictingMoves(m,other)));
    const safe=valid&&preservesChoice(evidence,plan.hits,edits(),current,after,added);
    if(!safe)host.warn(msg('That change would affect another hit.','다른 타격과 겹쳐 변경하지 않았습니다.'));
    return safe;
  }
  function omission(){
    const item=selection();
    if(!plan||!item?.audit||!evidence)return;
    if(filter.value==='proof'){
      const a=item.audit;
      if(!a.proof?.[0]?.fade||a.ids.length!==1||a.single.length!==1||a.shared)return;
      const match=entries.find(n=>n.id===a.single[0]);
      if(match?.proposal?.manual!=='unclear'||match.selected)return;
      const moves=[...correction().moves,...endingMoves()];
      const p=match.proposal;
      if(!safeMove(p,plan.hits,plan.duration,edits())||moves.some(m=>conflictingMoves(m,p)))return;
      return preservesChoice(evidence,plan.hits,edits(),moves,[...moves,p])?p:undefined;
    }
    // With full stereo evidence only offer manual omissions from the
    // isolated, fading list. A sustained head is still audible.
    if(evidence.support)return;
    if(filter.value==='learned'){
      const edge=evidence.learned?.find(v=>v.id===item.audit!.ids[0]);
      if(!edge||edge.support!=='unclear'||(edge.relativeDb??0)>-5)return;
      const t=tempoTime(edge.at,evidence.clock,'midi');
      if([evidence.primary,evidence.weak,evidence.spectrum??[]].some(list=>list.some(p=>Math.abs(p-t)<=.05)))return;
    }else if(filter.value==='ring'){
      const c=evidence.precision?.checks.find(c=>c.id===item.audit!.ids[0]);
      if(!c?.sustained||c.strong||c.ring||[evidence.primary,evidence.weak,evidence.spectrum??[]].some(list=>
        list.some(t=>Math.abs(t-item.anchor)<=.05)))return;
    }else if(filter.value!=='priority')return;
    const p=manualOmission(item,entries,plan.hits,plan.duration);
    if(!p)return;
    const moves=[...correction().moves,...endingMoves()];
    return preservesChoice(evidence,plan.hits,edits(),moves,[...moves,p])?p:undefined;
  }
  function commitTiming(all:boolean){
    if(!plan||!evidence||!selection()?.fine)return;
    const items=all?evidence.fine!:[selection().fine!];
    const on=all?!items.every(f=>timing.changed(evidence!,f)):comparison==='flam';
    const clock=timing.draft(evidence,items,on);
    if(entries.some(v=>v.selected&&v.proposal?.recovery&&!alignedRecovery(v.proposal,clock))){
      host.warn(msg('Restore the added hit before changing sync.','추가 타격을 원본으로 되돌린 뒤 싱크를 변경하세요.'));
      return;
    }
    const previous=evidence.clock;
    if(!timing.commit(evidence,items,on,plan,[...correction().moves,...endingMoves()],edits())){
      host.warn(timing.enabled(evidence)?msg('Keep the current timing to protect matched hits.','기존 타격을 보호하려고 현재 싱크를 유지했습니다.'):
        msg('Sync the same WAV before applying.','같은 WAV의 자동 싱크를 먼저 켜세요.'));
      return;
    }
    comparison=undefined;
    followLevels(evidence,levels);
    accents=automated.refresh(evidence,levels,accents);
    receipt?.retime(previous,evidence.clock,timing.manual);
    receipt?.follow(accents);
    const back=returnAfterSync;
    apply();
    if(back&&on&&items.some(f=>f.index===back.index)&&!waiting(back.entry)){
      filter.value='revisit';mode(false,true,back.entry);
    }else mode(false,true,selection());
  }
  function restorePreview(){
    timing.preview=undefined;
    if(!comparison)return;
    comparison=undefined;
    host.apply(edits(),correction(),true);
  }
  const phrases=()=>filter.value==='density'||filter.value==='revisit';
  const phrase=(e:Entry)=>grouped&&phrases()?phraseFor(entries,e):[e];
  const waiting=(e:Entry)=>!!evidence&&phrase(e).some(n=>n.proposal?.recovery&&!alignedRecovery(n.proposal,evidence!.clock));
  const offsetAt=(e:Entry,at:number)=>evidence&&Number.isFinite(e.anchor)?
    tempoTime(at,evidence.clock,'midi')-e.anchor:at-e.at;
  function clip(e:Entry){
    const context=phrase(e).length>1?e.proposal?.recovery:undefined;
    return reviewClip(e.at,e.anchor,previewAudio(),Math.max(0,
      e.proposal?.sequence?offsetAt(e,sequenceEnd(e.proposal.sequence)):0,
      ...(e.audit?.anchors.map(t=>t-e.anchor)??[]),...phrase(e).map(n=>n.anchor-e.anchor).filter(Number.isFinite),
      context?context.right-e.anchor:0),context?e.anchor-context.left+.1:undefined);
  }
  let endings:Entry[]=[],endingAudio:AudioBuffer|undefined;
  const regular=()=>entries.filter(e=>e.ending===undefined);
  const correction=():Correction=>({accents,moves:regular().flatMap(asMove)});
  const endingMoves=()=>endings.flatMap(asMove);
  const previewAudio=()=>selection()?.ending!==undefined?endingAudio:reference;
  function draft(){
    const ids=new Set(range.selected.map(m=>m.id));
    const next=accents.filter(a=>!ids.has(a.id));
    if(!holding&&mix.valueAsNumber>0){
      const saved=new Map(accents.map(a=>[a.id,a]));
      for(const m of range.selected){
        const scale=mix.valueAsNumber*contrast.valueAsNumber/10000;
        const base=reference?undefined:saved.get(m.id);
        next.push(mixAccent(m,scale,bounce.valueAsNumber/100,base?.bounce));
      }
    }
    return next;
  }
  function apply(preview=false){
    const changes=correction();
    if(preview)changes.accents=draft();
    host.apply(edits(),changes,preview);
  }
  let reference:AudioBuffer|undefined;
  let controller:AbortController|undefined, locked=false;
  const transport=get('play'),adjust=get('adjust'),tools=get<HTMLElement>('tools');
  setButtonIcon(get('close'),'close');
  const playback=new StrokePlayback(updatePlayback,()=>host.warn(msg('Cannot play this clip.','구간을 재생할 수 없습니다.')));
  const selection=()=>visible[index];
  const edits=():StrokeEdit[]=>entries.filter(e=>e.choice!=='original').map(({id,choice,gap,strength,scoreGap,firstMs})=>({id,choice,gap,strength,...(scoreGap?{scoreGap}:{}),...(firstMs?{firstMs}:{})}));
  function updatePlayback(){
    const running=playback.playing;
    const sound=previewAudio()&&Number.isFinite(selection()?.anchor);
    const label=running?msg('Pause preview','미리보기 일시정지')
      : sound?msg('Play preview','미리보기 재생'):msg('Play silent preview','무음 미리보기 재생');
    setButtonIcon(transport,running?'pause':'play');
    bindAttribute(transport,'aria-label',label);
    bindAttribute(transport,'title',label);
    loop.setAttribute('aria-pressed',String(playback.repeating));
    speed.textContent=playback.rate+'×';
    bindAttribute(speed,'aria-label',msg('Review speed {0}×','비교 속도 {0}배',playback.rate));
  }
  function time(){
    if(bar.hidden||!selection())return;
    const offset=playback.position();
    scrub.valueAsNumber=Math.round(1000*offset);
    const e=selection();
    if(evidence&&e.ending===undefined&&Number.isFinite(e.anchor)&&(e.audit||e.proposal||e.level||e.scoreGap))
      return outputAtSong(tempoTime(e.anchor+offset,timing.preview??evidence.clock,'video'));
    // Audition the two detected transients on the local reference clock.
    const delta=e.scoreGap&&e.gap&&offset>0
      ? offset+(e.scoreGap-e.gap)*.001*Math.min(1,offset*1000/e.gap):offset;
    return outputAtSong(e.at+delta);
  }
  function play(restart=false){
    if(locked||bar.hidden)return;
    const current=selection();
    if(!current)return;
    playback.setVolume(host.volume());
    void playback.play(clip(current),restart);
  }
  function togglePlayback(){
    if(playback.playing)playback.pause();
    else play();
  }
  function expand(show:boolean){
    tools.hidden=!show;
    adjust.setAttribute('aria-expanded',String(show));
  }
  function draw(){
    if(bar.hidden||!selection())return;
    const e=selection(),ctx=wave.getContext('2d')!;
    wave.width=Math.max(1,wave.clientWidth*2);wave.height=76;
    const {start,length}=clip(e);
    scrub.min=String(Math.ceil(start*1000));
    scrub.max=String(Math.floor((start+length)*1000));
    const rate=previewAudio()?.sampleRate??ANALYSIS_RATE;
    const samples=Math.round(length*rate);
    const w=wave.width,pcm=previewAudio()?.getChannelData(0);
    ctx.fillStyle=getComputedStyle(wave).color;
    if(pcm&&Number.isFinite(e.anchor)){
      const from=Math.round((e.anchor+start)*rate);
      const data=pcm.subarray(Math.max(0,from),from+samples);
      let max=.001;for(const sample of data)max=Math.max(max,Math.abs(sample));
      const scale=35/max;
      ctx.globalAlpha=.62;
      for(let x=0;x<w;x++){
        let peak=0;
        for(let i=Math.floor(x*samples/w);i<(x+1)*samples/w;i++)peak=Math.max(peak,Math.abs(pcm[from+i]??0));
        ctx.fillRect(x,38-peak*scale,1,2*peak*scale+1);
      }
    }
    ctx.globalAlpha=1;
    if(e.audit?.proof){
      drawChecks(ctx,e.audit.proof,t=>Math.round(w*(t-e.anchor-start)/length),getComputedStyle(wave).color);
      return;
    }
    if(filter.value==='shared'&&e.audit?.claims?.length){
      const x=(t:number)=>Math.round(w*(t-e.anchor-start)/length);
      for(const {time,peak,owner} of e.audit.claims){
        ctx.fillStyle=getComputedStyle(wave).color;
        ctx.fillRect(x(owner)-2,12,4,64);
        ctx.fillRect(Math.min(x(peak),x(owner)),10,Math.abs(x(peak)-x(owner))+1,3);
        ctx.fillRect(x(peak)-4,2,8,9);
        ctx.fillStyle='#dc8122';
        ctx.fillRect(x(time)-2,0,4,76);
      }
      return;
    }
    if(e.proposal?.recovery&&phrase(e).length>1){
      const {left,right}=e.proposal.recovery;
      for(const t of [left,right])ctx.fillRect(w*(t-e.anchor-start)/length,0,4,18);
      for(const n of phrase(e)){
        ctx.fillStyle=n.selected?getComputedStyle(wave).color:'#dc8122';
        ctx.fillRect(w*(n.anchor-e.anchor-start)/length,0,4,76);
      }
      return;
    }
    if(e.proposal?.sequence&&plan){
      const ids=sequenceIds(e.proposal);
      const original=plan.hits.filter(h=>ids.includes(h.sourceEventId!)).map(h=>h.time);
      const marks=(times:number[],top:number,height:number)=>{
        for(const t of new Set(times))ctx.fillRect(Math.round(w*(offsetAt(e,t)-start)/length)-2,top,4,height);
      };
      // Top ticks retain the written positions while the full lines follow
      // the selected contacts. A skipped phrase has only its top ticks.
      const changed=expandMoves(asMove(e),plan.hits);
      marks(applied(e)?changed.filter(m=>m.method!=='skip'&&m.method!=='merge').map(m=>m.at):original,15,61);
      ctx.fillStyle='#dc8122';
      marks(original,0,15);
      return;
    }
    ctx.fillRect(-w*start/length,0,3,76);
    ctx.fillStyle='#dc8122';
    if(e.proposal?.method==='shift'&&e.proposal.sourceAt!==undefined){
      const original=evidence?tempoTime(e.proposal.sourceAt,evidence.clock,'midi')-e.anchor:e.proposal.sourceAt-e.at;
      ctx.fillRect(w*(original-start)/length,0,3,76);
    }
    for(const n of phrase(e))if(n!==e)ctx.fillRect(w*(n.anchor-e.anchor-start)/length,0,3,76);
    for(const t of e.audit?.anchors.slice(1)??[])ctx.fillRect(w*(t-e.anchor-start)/length,0,3,76);
    if(e.gap)ctx.fillRect(w*(e.gap/1000-start)/length,0,4,76);
    if(dynamic)for(const m of range.selected){
      const dt=m.at-e.at;
      if(dt>=start&&dt<=start+length)ctx.fillRect(w*(dt-start)/length,76,4,-(m.value+110)*.22);
    }
  }
  function refresh(){
    const e=selection();
    const proof=e?.audit?.proof?.[0];
    get('check').hidden=!proof||dynamic;
    if(proof&&!dynamic)showCheck(proof,scores,stats.getAttribute('aria-pressed')==='true');
    if(bar.hidden){
      suggestion=undefined;
      if(reliable&&plan&&evidence&&!receipt){
        timing.follow(evidence);
        const same=timing.enabled(evidence);
        if(same||!cached)suggestion=prepareRecommendation(evidence,plan,entries,edits(),levels,accents,manualLevels,
          same?host.wav()?.duration:undefined,timing.manual);
      }
    }
    const overview=!!reference&&(reliable||featured.length>0);
    quick.hidden=!overview||!bar.hidden;
    recommend.hidden=!suggestion&&!receipt;
    recommend.setAttribute('aria-pressed',String(!!receipt));
    bindText(recommend,receipt?msg('Undo recommendations','추천 보정 해제'):msg('Apply recommendations','추천 보정 적용'));
    picks.hidden=!featured.length;
    bindText(picks,msg('Key passages · {0}','주요 구간 · {0}',featured.length));
    toggle.hidden=overview||!entries.length&&!levels.length&&!evidence?.fine?.length&&!hasChecks;
    markers.hidden=(!entries.length&&!auditMode())||(overview&&bar.hidden&&!featured.length);
    get('total').hidden=!entries.length;
    get('total').textContent=String(entries.length);
    toggle.setAttribute('aria-expanded',String(!bar.hidden));
    release.hidden=!reference;
    get('dynamics').disabled=!levels.length;
    get('review').disabled=!entries.length&&!evidence?.fine?.length&&!evidence?.learned?.length&&!hasChecks;
    for(const opt of filter.options)opt.disabled=opt.value==='highlights'?!featured.length:opt.value==='ring'&&resonanceAuditions(evidence,entries).length?false:opt.value==='fine'?!evidence?.fine?.length:
      opt.value==='learned'?!evidence?.learned?.length:dualFilter(opt.value)?!evidence?.spectrum:opt.value==='missing'?!evidence:!entries.some(t=>matchesFilter(t,opt.value));
    for(const opt of group.options)opt.disabled=opt.value!=='all'&&!levels.some(m=>opt.value==='ghost'?m.ghost:groupOf(m.instrument)===opt.value);
    for(const id of ['levels','batch','group'])get(id).hidden=!dynamic;
    for(const id of ['choices','adjust','filter'])get(id).hidden=dynamic;
    get('dynamics').setAttribute('aria-pressed',String(dynamic));
    get('review').setAttribute('aria-pressed',String(!dynamic));
    for(const input of sliders)get(input.id.slice(7)+'-value').textContent=input.value+'%';
    get('hold').setAttribute('aria-pressed',String(holding));
    const shown=new Set(visible);
    if(auditMode())markers.querySelectorAll('[data-audit]').forEach((mark,i)=>mark.classList.toggle('current',visible[i]===e));
    for(const [i,child] of Array.from(markers.children).entries()){
      if((child as HTMLElement).hasAttribute('data-audit')){(child as HTMLElement).hidden=!auditMode()||bar.hidden;continue;}
      child.classList.toggle('chosen',applied(entries[i]));
      child.classList.toggle('current',entries[i]===e&&!bar.hidden);
      (child as HTMLElement).hidden=overview&&bar.hidden?!featured.includes(entries[i]):!dynamic&&!bar.hidden&&!shown.has(entries[i]);
    }
    const batch=get<HTMLButtonElement>('ending');
    const set=batchFor(entries,filter.value),undo=set.some(t=>t.batch);
    batch.hidden=dynamic||!set.length;
    batch.disabled=!set.some(t=>t.batch||t.batch===undefined&&!applied(t));
    bindText(batch,filter.value==='pattern'?
      undo?msg('Undo kicks','킥 일괄 해제'):msg('Apply kicks','킥 일괄 적용'):
      undo?msg('Undo suggested','추천 해제'):msg('Apply suggested','추천 적용'));
    if(e?.fine&&evidence&&!dynamic){
      batch.hidden=false;batch.disabled=false;
      bindText(batch,evidence.fine!.every(f=>timing.changed(evidence!,f))?
        msg('Undo all','전체 해제'):msg('Apply all','전체 적용'));
    }
    const scope=get('scope'),metric=get('metric');
    metric.hidden=!auditMode()||dual();
    get('jump').hidden=!auditMode()||!e?.audit?.source;
    const count=dual()?e?.audit?.size??0:phrases()&&e?phraseFor(entries,e).length:0;
    scope.hidden=dynamic||count<=1;
    if(!scope.hidden)bindText(scope,grouped?msg('Group · {0}','구간 · {0}',count):msg('One hit','한 타'));
    scope.setAttribute('aria-pressed',String(grouped));
    if(!e)return;
    get('count').textContent=`${index+1} / ${visible.length}`;
    get('omit').hidden=dynamic||!omission();
    get('omit').setAttribute('aria-pressed',String(comparison==='omit'));
    const p=e.proposal;
    const skip=p?.method==='skip';
    get('choices').hidden=dynamic||!!e.audit&&!dual()&&filter.value!=='ring';
    adjust.hidden=dynamic||!!e.audit;
    bindText(get('kind'),e.audit?e.audit.shared?msg('Shared peak','피크 경합'):names[e.audit.instrument]:
      skip?names[p.target]:e.ending===false||e.uncertain||skip?filters.uncertain:
      p?.repeated?msg('Repeat fill','반복 필인'):e.level?names[e.level.instrument]:filters[kind(e)]);
    if(skip&&phrase(e).every(n=>n.proposal?.target.startsWith('tom'))&&phrase(e).some(n=>n.proposal?.target!==p.target))bindText(get('kind'),msg('Toms','탐'));
    bindAttribute(get('kind'),'title','');
    if(filter.value==='shared'&&e.audit?.claims?.length)bindAttribute(get('kind'),'title',
      msg('Orange · unmatched. Blue · matched hit and peak.','주황은 미대응 타격, 파랑은 연결된 타격과 피크입니다.'));
    if(p?.reason==='ring')bindText(get('kind'),msg('{0} · ring','{0} · 잔향',names[p.target]));
    if(filter.value==='ring'&&e.audit)bindText(get('kind'),msg('{0} · check','{0} · 확인',names[e.audit.instrument]));
    if(filter.value==='both'&&e.audit?.ids.length===1){
      const signal=evidence?.precision?.residual?.find(v=>Math.abs(v.time-e.anchor)<.001)?.signal;
      if(signal==='both')bindText(get('kind'),msg('{0} · stereo','{0} · 양 채널',names[e.audit.instrument]));
      if(signal==='side')bindText(get('kind'),msg('{0} · uneven','{0} · 좌우 차이',names[e.audit.instrument]));
    }
    if(p?.reason==='wash')bindText(get('kind'),msg('{0} · cymbals','{0} · 심벌 겹침',names[p.target]));
    if(p?.reason==='pedal')bindText(get('kind'),msg('Weak kick','약한 킥'));
    if(p?.reason==='decay')bindText(get('kind'),msg('{0} · decay','{0} · 저역 잔향',names[p.target]));
    if(p?.reason==='slow')bindText(get('kind'),msg('{0} · slowing','{0} · 감속',names[p.target]));
    if(p?.manual==='held')bindText(get('kind'),msg('{0} · ring','{0} · 잔향',names[p.target]));
    if(p?.manual==='side')bindText(get('kind'),msg('{0} · uneven','{0} · 좌우 차이',names[p.target]));
    if(p?.manual==='unclear')bindText(get('kind'),msg('{0} · check','{0} · 확인',names[p.target]));
    if(p?.recovery)bindText(get('kind'),phrase(e).length>1?msg('Rolls','연타'):names[p.target]);
    if(p?.sequence)bindText(get('kind'),p.sequence.kind==='single'?names[p.target]:
      isKickPair(p.sequence)?filters.voices:msg('Repeat fill','반복 필인'));
    if(e.fine)bindText(get('kind'),e.fine.neighbors?msg('Run · {0}','연타 · {0}',names[e.fine.target]):names[e.fine.target]);
    if(filter.value==='learned'&&e.audit){
      const edge=evidence?.learned?.find(v=>v.id===e.audit!.ids[0]);
      if(edge){
        const mixed=evidence!.learned!.some(v=>e.audit!.ids.includes(v.id)&&
          (v.support!==edge.support||v.quiet!==edge.quiet||v.instrument!==edge.instrument));
        const label=mixed?msg('Check','확인'):edge.quiet?msg('Soft','약타'):edge.support==='strong'&&edge.relativeDb!==undefined?
          msg('Keep','유지'):edge.support==='unclear'?msg('Unclear','불확실'):msg('Check','확인');
        bindText(get('kind'),msg('{0} · {1}','{0} · {1}',names[edge.instrument],label));
        if(edge.sticking)bindAttribute(get('kind'),'title',edge.sticking==='double'?msg('Double','더블'):msg('Alternating','교대'));
      }
    }
    if(p?.method==='merge'){
      const notes=plan?.hits.filter(h=>h.time===p.at&&h.instrument===p.target&&h.limb===p.hand);
      bindText(get('kind'),msg('{0} · {1}','{0} · {1}',names[p.target],notes?.map(n=>n.note).join('+')));
    }
    const band=evidence?.precision?.bands?.find(v=>e.audit?.ids.length===1?v.id===e.audit.ids[0]:p?.id===v.id&&p.target===v.instrument);
    if(band){
      bindAttribute(get('kind'),'title',msg('Both channels · {0}','양 채널 · {0}',names[band.instrument]));
      if(e.audit&&(filter.value==='both'||filter.value==='learned'))
        bindText(get('kind'),msg('{0} · {1}','{0} · {1}',names[band.instrument],
          band.quiet?msg('Soft','약타'):msg('Band rise','대역 상승')));
    }
    if(proof){
      if(proof.voices>1)bindText(get('kind'),msg('Together','동시타'));
      else if(proof.run)bindText(get('kind'),msg('Run · {0}','연타 · {0}',names[e.audit!.instrument]));
      else if(proof.claims.length)bindText(get('kind'),msg('Shared peak','피크 경합'));
      else if(proof.band)bindText(get('kind'),names[e.audit!.instrument]);
    }
    const left=plan?.hits.find(h=>h.sourceEventId===e.id)?.limb===0;
    const hand=left?'L':'R',other=left?'R':'L';
    for(const button of buttons){
      const key=button.dataset.stroke as StrokeChoice;
      button.hidden=false;
      bindAttribute(button,'title','');
      if(e.fine&&evidence){
        const delta=Math.round(1000*(e.fine.next-e.fine.anchor));
        const on=timing.changed(evidence,e.fine);
        const preview=comparison?comparison==='flam':on;
        bindText(button,key==='original'?choices.original:key==='flam'?
          msg('Sync {0} ms','싱크 {0} ms',(delta>0?'+':'')+delta):msg('Apply','적용'));
        button.disabled=key==='double'&&preview===on;
        button.setAttribute('aria-pressed',String(key===(preview?'flam':'original')));
        continue;
      }
      button.disabled=false;
      if(p?.recovery){
        const group=phrase(e),delay=waiting(e);
        bindText(button,key==='original'?choices.original:key==='double'?msg('Soft hit','약하게'):
          delay?msg('Fine sync ↗','정밀 싱크 ↗'):group.length>1?msg('Add {0} hits','{0}타 추가',group.length):msg('+ {0}','+ {0}',names[p.target]));
        button.hidden=delay&&key==='double';
        button.setAttribute('aria-pressed',String(group.every(n=>key==='original'?!n.selected:!!n.selected&&(key==='double'?n.soft:!n.soft))));
        continue;
      }
      if(p?.sequence){
        const s=p.sequence;
        bindText(button,s.kind==='single'?key==='original'?msg('Two hits','두 타'):
            key==='flam'?msg('One · L','한 타 · 왼손'):msg('One · R','한 타 · 오른손'):
          isKickPair(s)?key==='original'?choices.original:key==='flam'?msg('Two kicks','킥 두 타'):msg('With snare','스네어 함께'):
          key==='original'?choices.original:key==='flam'?msg('Softer','약하게'):msg('Skip both','두 타 생략'));
        button.setAttribute('aria-pressed',String(sequenceChoice(e)===key));
        continue;
      }
      if(p?.method==='cross'||p?.method==='layer'){
        bindText(button,key==='original'?names[p.from!]:key==='flam'?names[p.target]:msg('Both together','동시 타격'));
        button.setAttribute('aria-pressed',String(key===(!e.selected?'original':e.layered?'double':'flam')));
        continue;
      }
      if(p?.method==='shift'){
        const delta=Math.round((p.at-p.sourceAt!)*1000);
        const audioDelta=evidence&&Number.isFinite(e.anchor)?
          Math.round((e.anchor-tempoTime(p.sourceAt!,evidence.clock,'midi'))*1000):undefined;
        if(key==='double'&&audioDelta!==undefined)
          bindAttribute(button,'title',msg('Audio {0} ms · motion {1} ms','원음 {0} ms · 동작 {1} ms',audioDelta,delta));
        bindText(button,key==='original'?choices.original:key==='flam'?msg('Soft hit','약하게'):
          msg('Motion {0} ms','동작 {0} ms',(delta>0?'+':'')+delta));
        button.setAttribute('aria-pressed',String(key===(!e.selected?'original':e.soft?'flam':'double')));
        continue;
      }
      if(p?.method==='merge'){
        button.hidden=key==='double';
        bindText(button,key==='original'?choices.original:msg('Merge hits','한 타로 합치기'));
        button.setAttribute('aria-pressed',String(key===(e.selected?'flam':'original')));
        continue;
      }
      if(e.audit){
        const hasSkip=!e.audit.proof&&entries.some(n=>e.audit!.single.includes(n.id)&&n.proposal?.method==='skip'&&!n.proposal.manual);
        bindText(button,key==='original'?choices.original:key==='double'?comparison==='flam'||comparison==='omit'?msg('Apply','적용'):msg('Current','현재'):
          hasSkip?msg('Suggested · skip','추천 · 생략'):e.audit.single.length?msg('Try softer','약하게 비교'):msg('Current','현재'));
        button.hidden=key==='double'&&!e.audit.single.length;
        button.setAttribute('aria-pressed',String((comparison??(e.audit.single.length?'double':'flam'))===key));
        continue;
      }
      if(skip){
        const group=phrase(e);
        if(key==='double'&&evidence?.support&&p.manual&&p.manual!=='unclear')button.hidden=true;
        button.setAttribute('aria-pressed',String(group.every(n=>key==='original'?!n.selected:!!n.selected&&(key==='flam'?n.soft:!n.soft))));
        bindText(button,key==='original'?choices.original:key==='flam'?msg('Soft hit','약하게'):msg('Skip hit','타격 생략'));
        continue;
      }
      const on=p?key==='original'?!e.selected:key==='flam'?e.selected===p.target&&!!(p.from||e.strength>35)
        :p.from?!!e.selected&&e.selected===p.alternative:!!e.selected&&e.strength<=35:key===e.choice;
      button.setAttribute('aria-pressed',String(on));
      if(key==='original')bindText(button,p?.from?msg('Original · {0}','원본 · {0}',names[p.from]):choices.original);
      else if(!p)bindText(button,msg('{0} {1}→{2}','{0} {1}→{2}',choices[key],hand,key==='double'?hand:other));
      else if(key==='flam')bindText(button,p.from?names[p.target]:msg('+ {0}','+ {0}',names[p.target]));
      else if(!p.from)bindText(button,msg('Soft hit','약하게'));
      else if(p.alternative)bindText(button,names[p.alternative]);
      else button.hidden=true;
    }
    updatePlayback();
    const noStrength=!!p?.sequence&&p.sequence.kind!=='single'&&!isKickPair(p.sequence)||!!p?.recovery&&phrase(e).length>1;
    adjust.hidden=dynamic||!!e.audit||noStrength;
    adjust.disabled=skip||p?.method==='merge'||noStrength||!applied(e);
    const changeHand=get('hand');
    changeHand.hidden=dynamic||p?.otherHand===undefined||!!p.recovery&&(waiting(e)||phrase(e).length>1);
    if(!changeHand.hidden&&p)bindText(changeHand,p.hand===0?msg('Left hand','왼손'):msg('Right hand','오른손'));
    if(adjust.disabled)expand(false);
    get('spacing').hidden=!!p;
    get('destination').hidden=!p||!!p.pattern||!!p.sequence||p.method==='shift'||p.method==='cross'||p.method==='layer'||
      !!p.method&&pedal(p.target)||(!!p.from||e.ending!==undefined)&&pedal(p.target);
    if(p){
      for(const option of destination.options){
        const target=option.value as Target;
        const similarity=p.tomScores?.[target];
        bindText(option,similarity===undefined?names[target]:msg('{0} · {1}/100','{0} · {1}/100',names[target],similarity));
        option.hidden=pedal(p.target)!==pedal(target)||!!p.pattern&&target!=='kick'||
          p.method==='roll'&&target!=='snare'&&!target.startsWith('tom')||
          p.method==='metal'&&(target==='snare'||target.startsWith('tom')||target==='kick');
        option.disabled=option.hidden||target===p.from||pedal(target)&&
          (!plan||!safeMove({...p,target,hand:foot(target)},plan.hits,plan.duration,[]));
      }
      destination.value=e.selected??p.target;
    }
    bindText(get('strength'),p?msg('Hit strength','세기'):msg('Rebound','반동'));
    force.disabled=gap.disabled=adjust.disabled;
    gap.valueAsNumber=e.gap;force.valueAsNumber=e.strength;
    get('ms').textContent=e.gap+' ms';get('percent').textContent=e.strength+'%';
    draw();
  }
  function select(i:number,run=true){
    if(locked||!visible.length)return;
    restorePreview();
    playback.seek(0);
    index=(i+visible.length)%visible.length;
    if(returnAfterSync&&selection().fine?.index!==returnAfterSync.index)returnAfterSync=undefined;
    if(bar.hidden){host.reveal();bar.hidden=false;}
    const {level,proposal}=selection();
    const family=groupOf(selection().audit?.instrument??level?.instrument??proposal?.target??'snare');
    const lenses={kick:'pedal',pedalHat:'footHat',hat:'right',toms:'fill',snare:'snare',cymbals:'high'} as const;
    host.camera(true,selection().audit?.proof?.some(v=>v.voices>1)||kind(selection())==='voices'||proposal?.sequence&&isKickPair(proposal.sequence)?'handFoot':proposal?.method==='skip'&&proposal.target==='kick'?'pedal':
      proposal&&pedal(proposal.target)?'feet':proposal?.from?'high':lenses[family]);
    scrub.value='0';refresh();
    if(run)play(true);
  }
  function mode(level:boolean,run=false,entry?:Entry){
    if(locked)return;
    restorePreview();
    if(evidence){
      const prior=evidence.clock;
      timing.follow(evidence);
      if(prior!==evidence.clock)followLevels(evidence,levels);
    }
    if(!level&&!entries.length&&!dual()){
      if(evidence?.fine?.length)filter.value='fine';
      else if(evidence?.learned?.length)filter.value='learned';
      else if(hasChecks)filter.value='proof';
    }
    const revert=dynamic&&!bar.hidden;
    holding=false;
    dynamic=level;
    range=levelClips(levels,group.value);
    markers.querySelectorAll('[data-audit]').forEach(m=>m.remove());
    if(auditMode()&&plan){
      const result=reviewTiming(evidence!,plan.hits,[...correction().moves,...endingMoves()],edits(),includeWeak);
      const metric=get('metric');
      bindText(metric,includeWeak?msg('Soft + pairs · {0}%','약타·플램 · {0}%',result.f1.toFixed(1)):msg('Strong · {0}%','강타 · {0}%',result.f1.toFixed(1)));
      metric.setAttribute('aria-pressed',String(includeWeak));
      bindAttribute(metric,'title',msg('Timing F1 · {0}/{1} hits · {2} peaks','타이밍 F1 · {0}/{1}타 · 피크 {2}개',result.matched,result.total,result.peaks));
      bindAttribute(metric,'aria-label',msg('Include ghost notes, flams and doubles · {0}%','약타·플램·더블 포함 · {0}%',result.f1.toFixed(1)));
      const editable=new Set(entries.map(item=>item.id));
      if(filter.value==='proof'){
        const checks=audioChecks(evidence!,plan.hits,[...correction().moves,...endingMoves()],edits(),entries);
        scores=checks.scores;
        updateCheckMenu(view,checks);
        audit=checks.select(view.value as View,grouped);
      }else audit=reviewEntries(filter.value,evidence!,plan.hits,[...correction().moves,...endingMoves()],edits(),
        editable,grouped,result.missing);
      const excluded=new Set([...edits(),...endingMoves()].map(m=>m.id));
      for(const entry of entries)if(entry.proposal?.sequence)for(const id of sequenceIds(entry.proposal))excluded.add(id);
      const hands=new Set(plan.hits.filter(h=>h.limb!==null).map(h=>h.sourceEventId));
      for(const m of correction().moves)if(m.strength<=10||m.method==='ghost')excluded.add(m.id);
      for(const a of accents)if(a.value<=-100&&!editable.has(a.id))excluded.add(a.id);
      for(const item of audit)item.audit!.single=item.audit!.single.filter(id=>
        !excluded.has(id)&&(hands.has(id)||editable.has(id)));
      if(!audit.length){
        host.done(msg('Unmatched · {0}','미대응 · {0}',0));
        if(!entries.length){filter.value='all';close();return;}
        filter.value='all';
      }
      else for(const [i,n] of audit.entries()){
        const button=document.createElement('button');
        button.dataset.audit=String(i);
        bindAttribute(button,'aria-label',msg('{0} · {1} s','{0} · {1}초',names[n.audit!.instrument],n.anchor.toFixed(3)));
        button.onclick=event=>{
          if(!event.detail)return select(i);
          // A dense fill fits under one pointer on a phone. Cycle the
          // overlapping contacts in time order even in the priority view.
          const stack=document.elementsFromPoint(event.clientX,event.clientY)
            .filter(el=>el.parentElement===markers&&el.hasAttribute('data-audit'))
            .map(el=>Number((el as HTMLElement).dataset.audit))
            .sort((a,b)=>audit[a].anchor-audit[b].anchor);
          select(stack.length?stack[(stack.indexOf(index)+1)%stack.length]:i);
        };
        markers.append(button);
      }
    }
    visible=dynamic?range.clips:auditMode()?audit:filter.value==='highlights'?featured:entries.filter(e=>matchesFilter(e,filter.value));
    if(!dynamic&&filter.value==='ring'){
      visible.push(...resonanceAuditions(evidence,entries));
      visible.sort((a,b)=>a.at-b.at);
    }
    if(grouped&&phrases()&&!dynamic){
      const seen=new Set<string>();
      visible=visible.filter(n=>{
        const key=n.proposal?.recovery?.group??n.proposal?.density??n.id;
        if(seen.has(key))return false;
        seen.add(key);return true;
      });
    }
    expand(false);
    if(!visible.length){close();return;}
    // Begin a pedal audition where the change is visible. Keep arrow
    // navigation chronological and preserve the position on reopening.
    const first=dynamic&&(group.value==='kick'||group.value==='pedalHat')
      ?visible.findIndex(e=>Math.abs(e.level!.value)>=50):0;
    const selected=entry&&phrases()&&grouped?phraseFor(entries,entry)[0]:entry;
    const same=selected?visible.findIndex(e=>e.id===selected.id):-1;
    const match=selected&&same<0?visible.findIndex(e=>e.audit?.anchors.includes(selected.anchor)):same;
    select(Math.max(0,selected?match:first),false);
    alignMarkers(duration);
    if(dynamic)apply(true);
    else if(revert)host.apply(edits(),correction(),true);
    if(run)play(true);
  }
  function close(){
    returnAfterSync=undefined;
    if(bar.hidden)return;
    restorePreview();
    playback.reset();
    bar.hidden=true;
    holding=false;
    if(dynamic)host.apply(edits(),correction(),true);
    expand(false);
    host.camera(false);
    refresh();
  }
  let duration=1;
  function alignMarkers(seconds:number){
    duration=seconds;
    const width=markers.clientWidth;
    let end=-Infinity, row=0;
    const targets=Array.from(markers.children).flatMap((mark,i)=>{
      const marker=mark as HTMLElement;
      const n=marker.hasAttribute('data-audit')?audit[Number(marker.dataset.audit)]:entries[i];
      return !n||marker.hidden?[]:[{button:marker,n}];
    }).sort((a,b)=>a.n.at-b.n.at);
    for(const {button,n} of targets){
      const x=outputAtSong(n.at)/seconds;
      row=x*width-end<14 ? row+1 : 0;
      button.style.left=x*100+'%';
      button.style.top=(row%2)*14+'px';
      end=x*width;
    }
  }
  function populate(next:Entry[],measurements:Measurement[],buffer?:AudioBuffer,keepUndo=false){
    if(!buffer||buffer!==reference){
      automated=new AppliedLevels();
      view.value='focus';stats.setAttribute('aria-pressed','false');
    }
    close();
    if(!buffer){evidence=undefined;hasChecks=false;reliable=false;cached=undefined;timing.load(undefined);}
    if(!keepUndo)receipt=undefined;
    index=0;entries=[...next,...endings].sort((a,b)=>a.at-b.at);reference=buffer;
    featured=buffer?highlights(entries):[];
    mix.value=buffer?'80':'100';contrast.value=bounce.value='100';
    levels=measurements;dynamic=!entries.length&&!!levels.length;filter.value=group.value='all';
    range=levelClips(levels,'all');visible=dynamic?range.clips:entries;
    markers.replaceChildren(...entries.map((entry,i)=>{
      const mark=document.createElement('button');

      mark.dataset.kind=kind(entry);
      if(entry.proposal&&pedal(entry.proposal.target))mark.dataset.foot='true';
      const jump=(n:number)=>{
        const item=entries[n];
        if(bar.hidden&&featured.includes(item)){filter.value='highlights';mode(false,true,item);return;}
        filter.value=kind(item)==='revisit'?'revisit':matchesFilter(item,'sequence')?'sequence':item.proposal?.method==='skip'?
          'density':['pattern','ending','metal','roll','voices','spacing'].includes(kind(item))?kind(item):'all';
        mode(false,true,item);
      };
      const label=Number.isFinite(entry.anchor)
        ?msg('{0} · MIDI {1} s · Audio {2} s','{0} · MIDI {1}초 · 음원 {2}초',filters[kind(entry)],entry.at.toFixed(3),entry.anchor.toFixed(3))
        :msg('{0} · {1} s','{0} · {1}초',filters[kind(entry)],entry.at.toFixed(3));
      bindAttribute(mark,'aria-label',label);
      bindAttribute(mark,'title',label);
      mark.onclick=event=>{
        // A short fill can put several markers under the same pointer.
        // Repeated taps cycle the overlapping targets in score order.
        if(!event.detail)return jump(i);
        const group=document.elementsFromPoint(event.clientX,event.clientY)
          .filter(el=>el.parentElement===markers)
          .map(el=>Number((el as HTMLElement).dataset.index)).sort((a,b)=>a-b);
        const current=bar.hidden?-1:group.indexOf(entries.indexOf(selection()));
        jump(group[(current+1)%group.length]??i);
      };
      mark.dataset.index=String(i);
      return mark;
    }));
    refresh();
    alignMarkers(duration);
  }
  function sync(next:PerformancePlan|null,disable:boolean,restore?:StrokeEdit[],saved?:Correction){
    locked=disable;
    if(locked){controller?.abort();close();}
    const replaced=!!cached&&(!host.wav()||cached.wav.deref()!==host.wav());
    if(next!==plan||restore||replaced){
      controller?.abort();
      const same=!restore&&next?.midiHash&&next.midiHash===plan?.midiHash;
      const kept=next?restoreReview(next,restore??(same?edits():[]),saved??(same?correction():emptyCorrection())):null;
      const keepAnalysis=same&&!replaced&&reference&&next&&plan&&plan.duration===next.duration&&plan.hits.length===next.hits.length&&next.hits.every((h,i)=>{
        const old=plan!.hits[i];
        return old.sourceEventId===h.sourceEventId&&old.time===h.time&&old.instrument===h.instrument&&old.limb===h.limb&&
          old.velocity===h.velocity&&old.articulation===h.articulation;
      });
      plan=next;
      if(!same)manualLevels.clear();
      accents=kept?.accents??[];
      if(!keepAnalysis)populate(kept?.entries??[],kept?.levels??[]);
      apply();
    }
    bar.inert=markers.inert=quick.inert=toggle.disabled=locked;
    analysisControls();
  }
  function setEnding(audio?:AudioBuffer,picks:EndingPick[]=[],saved:Move[]=[]){
    endingAudio=picks.length?audio:undefined;
    // A clock can be attached or removed even on a take with no ending.
    // Never leave a proposal bound to the previous clock on the timeline.
    if(!endings.length&&!picks.length){
      if(reference&&evidence&&cached){
        timing.follow(evidence);followLevels(evidence,levels);
        refresh();
      }
      return;
    }
    const prior=new Map(saved.map(m=>[m.id,m]));
    endings=picks.map(p=>{
      const m=prior.get(p.id);
      return {...moveEntry(m?{...p,target:m.target,hand:m.hand}:p,m),ending:p.recommended};
    });
    const knobs=[mix,contrast,bounce].map(k=>k.value);
    populate(regular(),levels,reference,true);
    [mix,contrast,bounce].forEach((k,i)=>{k.value=knobs[i];});
    apply();
  }
  get('ending').onclick=()=>{
    if(selection()?.fine){commitTiming(true);return;}
    const batch=batchFor(entries,filter.value);
    receipt?.release(batch);
    toggleBatch(batch);
    apply();refresh();
  };
  release.onclick=()=>{
    if(!plan)return;
    const kept=restoreReview(plan,edits(),correction());
    populate(kept.entries,kept.levels);
  };
  function analysisControls(){
    const available=!!host.wav(),running=!!controller;
    analyzeWav.hidden=!available;
    analyzeWav.disabled=load.disabled=!plan||locked;
    release.disabled=running||!plan||locked;
    recommend.disabled=running||locked;
    const cancel=msg('Analyzing… Cancel','분석 중… 취소');
    bindText(analyzeWav,running?cancel:host.tempo()?msg('Analyze loaded WAV','불러온 WAV 분석'):msg('Sync & analyze WAV','WAV 싱크·분석'));
    bindText(load,running?cancel:available?msg('Analyze another recording…','다른 음원 분석…'):msg('Analyze drum audio…','드럼 음원 분석…'));
    load.hidden=available&&running;
  }
  load.onclick=()=>controller?controller.abort():input.click();
  analyzeWav.onclick=()=>controller?controller.abort():analyze();
  input.onchange=()=>{
    const file=input.files?.[0];input.value='';
    if(file)return analyze(file);
  };
  async function analyze(file?:File){
    if(!plan||locked||controller)return;
    const current=plan,wav=host.wav(),clock=host.tempo();
    if(!file&&!wav)return;
    close();
    const task=controller=new AbortController(),{signal}=task;
    analysisControls();
    try{
      const buffer=file?(await prepareFile(file,'',signal)).recording.buffer:wav!;
      signal.throwIfAborted();
      if(cached?.wav.deref()===buffer&&reference){
        // The linked WAV and all analysis inputs are unchanged. Reuse the
        // current review, including explicit decisions and the undo receipt.
        if(!clock&&reliable&&cached.base)host.align(cached.base);
        if(evidence){
          timing.follow(evidence);
          followLevels(evidence,levels);
        }
        refresh();
      }else{
        const {results,mono}=await detect(buffer,current,signal);
        if(signal.aborted||locked||plan!==current||host.wav()!==wav||clock!==host.tempo())return;
        const n=results.pairs.length+results.proposals.length+(results.evidence?.fine?.length??0);
        const checks=results.evidence?.spectrum?.length&&!n?
          audioChecks(results.evidence,current.hits,[...correction().moves,...endingMoves()],edits(),entries).counts.get('focus')??0:0;
        if(!n&&!results.levels.length&&!checks){
          host.warn(msg('No clear matches found.','일치하는 타격을 찾지 못했습니다.'));
          return;
        }
        const good=reliableClock(results.evidence,current,buffer.duration);
        if(!file&&!clock&&good&&results.evidence)host.align(results.evidence.clock);
        cached=buffer===wav?{wav:new WeakRef(buffer),base:results.evidence?.clock}:undefined;
        evidence=results.evidence;
        hasChecks=!!checks;
        timing.load(evidence,buffer);
        if(evidence)followLevels(evidence,results.levels);
        reliable=good;
        const prior=regular();
        const declined=new Set(prior.filter(v=>(v.batch===false||v.declined)&&!applied(v)).map(v=>v.id));
        const next=mergeReview(results,prior);
        for(const entry of next)if(declined.has(entry.id))entry.declined=true;
        populate(next,results.levels,mono);
      }
      host.reveal();
      if (reliable) host.done(msg('Drum analysis complete.','드럼 분석을 마쳤습니다.'));
      else host.warn(msg('Check the timing on the timeline.','타임라인에서 싱크를 확인하세요.'));
      // The source panel closed. Focus the next control once it is enabled.
      queueMicrotask(()=>{
        if (plan!==current || signal.aborted) return;
        const target=quick.hidden?toggle:!recommend.hidden?recommend:!picks.hidden?picks:get('more');
        target.focus({preventScroll:true});
      });
    }catch(error){
      if(!signal.aborted)host.warn(typeof error==='string'?error:msg('Check the drum recording.','드럼 음원을 확인해 주세요.'));
    }finally{
      if(controller===task)controller=undefined;
      analysisControls();
    }
  }
  picks.onclick=()=>{
    filter.value='highlights';mode(false,true,featured[0]);transport.focus({preventScroll:true});
  };
  get('more').onclick=()=>{
    filter.value='all';mode(!entries.length&&!!levels.length);transport.focus({preventScroll:true});
  };
  recommend.onclick=()=>{
    if(!plan||!evidence||locked||!reliable||controller||!bar.hidden)return;
    timing.follow(evidence);
    const same=timing.enabled(evidence);
    let keptTiming=false;
    if(receipt){
      automated.forget(receipt.levelIds);
      accents=receipt.undo(accents);
      const restore=same?receipt.restoreTiming(evidence,plan,entries,edits()):undefined;
      if(restore){
        keptTiming=restore.kept;
        if(restore.clock!==evidence.clock&&host.setTempo(restore.clock)){
          evidence.clock=restore.clock;
          followLevels(evidence,levels);
        }
      }
      receipt=undefined;
    }else{
      if(!suggestion||suggestion.before!==evidence.clock||cached&&!same){refresh();return;}
      const {before,clock,moves,selected}=suggestion;
      if(clock!==before){
        if(!same||!host.setTempo(clock))return;
        evidence.clock=clock;followLevels(evidence,levels);
      }
      const next=new Recommendation(suggestion);
      next.add(moves,selected,accents);
      automated.remember(selected,accents,recommendationMix,1);
      receipt=next;
    }
    range=levelClips(levels,group.value);
    apply();refresh();alignMarkers(duration);
    host.done(receipt?msg('Recommendations applied','추천 보정을 적용했습니다'):keptTiming?
      msg('Kept sync for edited hits','직접 편집한 타격에 필요한 싱크를 유지했습니다'):
      msg('Recommendations undone','추천 보정을 해제했습니다'));
  };
  get('prev').onclick=()=>select(index-1);get('next').onclick=()=>select(index+1);
  get('close').onclick=()=>{close();(toggle.hidden?get('more'):toggle).focus({preventScroll:true});};
  toggle.onclick=()=>bar.hidden?mode(dynamic,false,selection()):close();
  get('dynamics').onclick=()=>mode(true,true);
  get('review').onclick=()=>mode(false,true);
  filter.onchange=()=>mode(false,true);
  view.onchange=()=>mode(false,true);
  stats.onclick=()=>{
    stats.setAttribute('aria-pressed',String(stats.getAttribute('aria-pressed')!=='true'));
    refresh();
  };
  get('metric').onclick=()=>{includeWeak=!includeWeak;mode(false);};
  get('jump').onclick=()=>{
    const item=entries.find(n=>n.id===selection()?.audit?.source);
    if(!item)return;
    filter.value=kind(item)==='revisit'?'revisit':item.proposal?.method==='skip'?'density':kind(item);
    mode(false,true,item);
  };
  get('hand').onclick=()=>{
    const entry=selection(),p=entry?.proposal;
    if(!p||p.otherHand===undefined)return;
    const candidate={...p,hand:p.otherHand};
    if(!plan||!safeMove(candidate,plan.hits,plan.duration,edits())||
      regular().some(v=>v!==entry&&v.proposal&&conflictingMoves(v.proposal,candidate)))return;
    if(p.recovery&&(waiting(entry)||!checked([{...entry,proposal:candidate,selected:entry.selected??p.target}])))return;
    const previous=p.hand;
    p.hand=p.otherHand;p.otherHand=previous as 0|1;
    entry.batch=false;
    entry.selected??=p.target;
    apply();refresh();play(true);
  };
  get('scope').onclick=()=>{
    const current=selection();
    grouped=!grouped;
    mode(false,true,phrase(current)[0]);
  };
  group.onchange=()=>mode(true,true);
  for(const input of sliders){
    input.oninput=()=>{apply(true);refresh();};
    input.onchange=()=>{if(!playback.playing)play(true);};
  }
  const hold=get('hold');
  function compare(on:boolean){
    if(!dynamic||bar.hidden||on===holding)return;
    holding=on;apply(true);refresh();
    if(!playback.playing)play(true);
  }
  hold.onpointerdown=e=>{hold.setPointerCapture(e.pointerId);compare(true);};
  hold.onlostpointercapture=hold.onblur=()=>compare(false);
  hold.onkeydown=e=>{if([' ','Enter'].includes(e.key)){e.preventDefault();compare(true);}};
  hold.onkeyup=()=>compare(false);
  get('apply').onclick=()=>{
    holding=false;accents=draft();
    receipt?.manual(range.selected);
    for(const m of range.selected)manualLevels.add(m.id);
    if(reference)automated.remember(range.selected,accents,mix.valueAsNumber*contrast.valueAsNumber/10000,bounce.valueAsNumber/100);
    apply();refresh();
    host.done(msg('Dynamics applied','강약을 적용했습니다'));
  };
  get('reset').onclick=()=>{mix.value='0';contrast.value=bounce.value='100';apply(true);refresh();play(true);};
  transport.onclick=togglePlayback;
  loop.onclick=()=>playback.toggleRepeat();
  speed.onclick=()=>{
    playback.setRate(playback.rate===.5 ? .25 : playback.rate===.25 ? 1 : .5);
    updatePlayback();
  };
  adjust.onclick=()=>expand(!!tools.hidden);
  scrub.oninput=()=>playback.seek(scrub.valueAsNumber/1000);
  get('omit').onclick=()=>{
    const p=omission();
    if(!p)return;
    const changes=correction();
    changes.moves.push(...asMove(moveEntry(p,p)));
    comparison='omit';host.apply(edits(),changes,true);refresh();play(true);
  };
  for(const button of buttons)button.onclick=()=>{
    const choice=button.dataset.stroke as StrokeChoice;
    const e=selection(),p=e.proposal;
    if(e.audit&&plan){
      if(e.fine&&evidence){
        if(choice==='double'){commitTiming(false);return;}
        comparison=choice;timing.preview=timing.draft(evidence,[e.fine],choice==='flam');
        refresh();play(true);return;
      }
      if(choice==='double'&&comparison==='omit'){
        const proposed=omission();
        if(!proposed)return;
        comparison=undefined;
        const existing=regular().find(n=>n.id===proposed.id);
        if(existing){
          chooseDensity([existing],'skip');
          filter.value='revisit';apply();mode(false,true,existing);
          return;
        }
        const ring=filter.value==='ring';
        if(ring)proposed.reason='ring';
        const entry=moveEntry(proposed,proposed);
        populate([...regular(),entry],levels,reference);
        filter.value=ring?'ring':'density';apply();mode(false,true,entry);
        return;
      }
      if(choice==='double'&&comparison==='flam'&&e.audit.single.length){
        const {changes}=audition(e.audit,true,regular(),plan.hits,levels,correction(),edits());
        if(evidence?.spectrum?.length&&changes.moves.length!==correction().moves.length&&
          !preservesChoice(evidence,plan.hits,edits(),[...correction().moves,...endingMoves()],[...changes.moves,...endingMoves()])){
          restorePreview();refresh();host.warn(msg('That change would affect another hit.','다른 타격과 겹쳐 변경하지 않았습니다.'));
          return;
        }
        const changed=new Map(changes.moves.map(m=>[m.id,m]));
        for(const entry of regular()){
          const move=changed.get(entry.id);
          if(!move||!e.audit.single.includes(entry.id))continue;
          entry.selected=move.target;entry.strength=move.strength;
          if(move.method==='skip')entry.soft=false;
        }
        accents=changes.accents;
        comparison=undefined;apply();
        mode(false,true,e);return;
      }
      if(choice==='double')restorePreview();
      else{
        const preview=audition(e.audit,choice==='flam',regular(),plan.hits,levels,correction(),edits());
        comparison=choice;
        host.apply(preview.pairs,preview.changes,true);
      }
      refresh();play(true);return;
    }
    if(p?.recovery){
      const group=phrase(e);
      if(choice!=='original'&&waiting(e)&&evidence){
        const fine=evidence.fine?.find(item=>!timing.changed(evidence!,item)&&group.some(n=>n.proposal&&
          !alignedRecovery(n.proposal,evidence!.clock)&&alignedRecovery(n.proposal,timing.draft(evidence!,[item],true))));
        if(fine){
          returnAfterSync={entry:e,index:fine.index};
          filter.value='fine';
          mode(false,true,{...e,id:'fine-'+fine.index});
        }else host.warn(msg('Apply fine sync first.','정밀 싱크를 먼저 적용하세요.'));
        return;
      }
      const next=group.map(n=>({...n}));
      chooseRecovery(next,choice);
      if(choice!=='original'&&!checked(next))return;
      chooseRecovery(group,choice);
      apply();refresh();play(true);return;
    }
    if(p?.sequence){
      if(p.sequence.kind==='rest'&&choice==='double'){
        const next={...e};
        chooseSequence(next,choice);
        if(!checked([next]))return;
      }
      chooseSequence(e,choice);
      apply();refresh();play(true);return;
    }
    if(p?.method==='skip'){
      const action=choice==='original'?'original':choice==='flam'?'soft':'skip';
      if(action==='skip'&&evidence?.support&&p.manual&&p.manual!=='unclear')return;
      const next=phrase(e).map(n=>({...n}));
      chooseDensity(next,action);
      if(action==='skip'&&!checked(next))return;
      chooseDensity(phrase(e),action);
      apply();refresh();play(true);return;
    }
    if(p?.method==='cross'||p?.method==='layer'||p?.method==='shift'){
      e.selected=choice==='original'?undefined:p.target;
      e.layered=p.method!=='shift'&&choice==='double';
      e.soft=p.method==='shift'&&choice==='flam';
      e.strength=e.soft?23:p.strength;
      apply();refresh();play(true);return;
    }
    if(p||e.choice!==choice){
      if(p){
        e.batch=false;
        e.selected=choice==='original'?undefined:choice==='flam'?p.target:p.from?p.alternative:p.target;
        e.strength=choice==='double'&&!p.from?23:Math.max(p.from?10:40,p.strength);
      }else e.choice=choice;
      apply();
      refresh();
    }
    play(true);
  };
  destination.onchange=()=>{
    const e=selection();
    if(!e.proposal||get('destination').hidden||e.proposal.method==='skip'||!destination.selectedOptions[0]||destination.selectedOptions[0].disabled)return;
    e.batch=false;
    e.selected=destination.value as Target;
    e.proposal.target=e.selected;
    if(e.proposal.alternative===e.selected)e.proposal.alternative=undefined;
    apply();refresh();play(true);
  };
  gap.oninput=force.oninput=()=>{
    const e=selection();
    if(!e.proposal&&e.gap!==gap.valueAsNumber){e.gap=gap.valueAsNumber;delete e.scoreGap;delete e.firstMs;}
    e.batch=false;
    e.strength=force.valueAsNumber;
    if(e.proposal?.recovery)e.soft=e.strength<=23;
    if(!playback.playing)playback.seek(e.gap/1000);
    apply();refresh();
  };
  const resize=new ResizeObserver(()=>{draw();alignMarkers(duration);});
  resize.observe(wave);resize.observe(markers);
  return {
    sync,close,time,edits,correction,alignMarkers,togglePlayback,setEnding,endingMoves,
    get endingCount(){return endings.length;},
    openEnding(){if(endings.length){filter.value='ending';mode(false,false,endings[0]);}},
    get open(){return !bar.hidden;},
    get playing(){return playback.playing;},
    volume:()=>playback.setVolume(host.volume()),
    dispose(){controller?.abort();resize.disconnect();playback.dispose();},
  };
}
