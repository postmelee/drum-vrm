import { bindText, msg, bindAttribute } from './i18n';
import { setButtonIcon } from './icons';
import { StrokePlayback, reviewClip } from './stroke-playback';
import { prepareFile } from './recording-analysis';
import { ANALYSIS_RATE, MAX_RECORDING_SECONDS } from './recording-sync';
import { strokeSites, type StrokeSuggestion, type StrokeEdit, type StrokeChoice } from './stroke-analysis';
import { outputAtSong } from './studio-time';
import type { PerformancePlan } from './types';
import './stroke-review.css';

export const strokeSource=`
  <button id="stroke-import" disabled>${msg('Analyze drum audio…','드럼 음원 분석…')}</button>
  <input hidden type="file" id="stroke-file" accept="audio/*,.wav,.mp3,.flac,.m4a">
  <button id="stroke-release" hidden>${msg('Remove reference audio','참고 음원 제거')}</button>`;

export const strokeResult=`
  <dialog id="stroke-result" aria-labelledby="stroke-message"><form method="dialog">
    <strong id="stroke-message"></strong>
    <button value="ok" autofocus>${msg('OK','확인')}</button>
  </form></dialog>`;

const choices:Record<StrokeChoice,string>={
  original:msg('Original','원본'),flam:msg('Flam','플램'),double:msg('Double','더블'),
};
export const strokeBar=`
  <section id="stroke-bar" aria-label="${msg('Compare snare strokes','스네어 동작 비교')}" hidden>
    <div id="stroke-nav">
      <button id="stroke-prev" aria-label="${msg('Previous stroke','이전 타격')}">‹</button>
      <span>${msg('Snare','스네어')} <output id="stroke-count"></output></span>
      <button id="stroke-next" aria-label="${msg('Next stroke','다음 타격')}">›</button>
    </div>
    <div id="stroke-transport">
      <button id="stroke-play"></button>
      <button id="stroke-loop" data-glyph="repeat" aria-pressed="false" aria-label="${msg('Repeat preview','미리보기 반복')}" title="${msg('Repeat preview','미리보기 반복')}"></button>
      <button id="stroke-speed" title="${msg('Review speed','비교 속도')}">0.5×</button>
    </div>
    <div id="stroke-choices">${Object.entries(choices).map(([key,label])=>`<button data-stroke="${key}">${label}</button>`).join('')}</div>
    <label id="stroke-wave"><canvas aria-hidden="true"></canvas>
      <input id="stroke-scrub" aria-label="${msg('Scrub stroke (ms)','타격 위치 탐색(ms)')}" type="range" min="-120" max="160" step="1" value="0">
    </label>
    <div id="stroke-actions">
      <button id="stroke-adjust" aria-controls="stroke-tools" data-glyph="adjust" aria-expanded="false">${msg('Adjust','조절')}</button>
      <button id="stroke-close" aria-label="${msg('Close comparison','비교 닫기')}" title="${msg('Close comparison (Esc)','비교 닫기 (Esc)')}"></button>
    </div>
    <div id="stroke-tools" hidden>
      <label>${msg('Gap','간격')} <input id="stroke-gap" type="range" min="20" max="75"><output id="stroke-ms"></output></label>
      <label>${msg('Rebound','반동')} <input id="stroke-force" type="range" min="10" max="100"><output id="stroke-percent"></output></label>
    </div>
  </section>`;

async function detect(file:File,plan:PerformancePlan,signal:AbortSignal) {
  const {recording:{buffer}}=await prepareFile(file,'',signal);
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
    const results=await new Promise<StrokeSuggestion[]>((resolve,reject)=>{
      signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
      worker.onerror=()=>reject(Error());
      worker.onmessage=e=>resolve(e.data);
      const hits=plan.hits.map(({instrument,time,sourceEventId,limb,articulation})=>({instrument,time,sourceEventId,limb,articulation}));
      worker.postMessage({samples,hits,duration:plan.duration},[samples.buffer]);
    });
    return {results,mono};
  }finally{worker.terminate();}
}

interface ReviewHost {
  camera:(active:boolean)=>void;
  apply:(edits:StrokeEdit[])=>void;
  volume:()=>number;
  reveal:()=>void;
  warn:(title:string)=>void;
}

export function mountStrokeReview(host:ReviewHost){
  const get=<T extends HTMLElement=HTMLButtonElement>(id:string)=>document.getElementById('stroke-'+id) as T;
  const bar=get<HTMLElement>('bar'), markers=get<HTMLElement>('markers'), toggle=get('toggle');
  const release=get('release');
  const input=get<HTMLInputElement>('file'), load=get('import'), dialog=get<HTMLDialogElement>('result');
  const gap=get<HTMLInputElement>('gap'), force=get<HTMLInputElement>('force'), scrub=get<HTMLInputElement>('scrub');
  const loop=get('loop'), speed=get('speed'), wave=get<HTMLLabelElement>('wave').querySelector('canvas')!;
  const buttons=bar.querySelectorAll<HTMLButtonElement>('[data-stroke]');
  let plan:PerformancePlan|null=null, entries:StrokeSuggestion[]=[], index=0;
  let reference:AudioBuffer|undefined;
  let controller:AbortController|undefined, locked=false;
  const transport=get('play'),adjust=get('adjust'),tools=get<HTMLElement>('tools');
  setButtonIcon(get('close'),'close');
  const playback=new StrokePlayback(updatePlayback,()=>host.warn(msg('Cannot play this clip.','구간을 재생할 수 없습니다.')));
  const selection=()=>entries[index];
  const edits=():StrokeEdit[]=>entries.filter(e=>e.choice!=='original').map(({id,choice,gap,strength})=>({id,choice,gap,strength}));
  function updatePlayback(){
    const running=playback.playing;
    const sound=reference&&Number.isFinite(selection()?.anchor);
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
    if(bar.hidden)return;
    const offset=playback.position();
    scrub.valueAsNumber=Math.round(1000*offset);
    return outputAtSong(selection().at+offset);
  }
  function play(restart=false){
    if(locked||bar.hidden)return;
    const current=selection();
    playback.setVolume(host.volume());
    void playback.play(reviewClip(current.at,current.anchor,reference),restart);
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
    if(bar.hidden)return;
    const e=selection(),ctx=wave.getContext('2d')!;
    wave.width=Math.max(1,wave.clientWidth*2);wave.height=76;
    const {start,length}=reviewClip(e.at,e.anchor,reference);
    scrub.min=String(Math.ceil(start*1000));
    scrub.max=String(Math.floor((start+length)*1000));
    const samples=Math.round(length*ANALYSIS_RATE);
    const w=wave.width,pcm=reference?.getChannelData(0);
    ctx.fillStyle=getComputedStyle(wave).color;
    if(pcm&&Number.isFinite(e.anchor)){
      const from=Math.round((e.anchor+start)*ANALYSIS_RATE);
      const data=pcm.subarray(Math.max(0,from),from+samples);
      const scale=35/Math.max(.001,...data.map(Math.abs));
      ctx.globalAlpha=.62;
      for(let x=0;x<w;x++){
        let peak=0;
        for(let i=Math.floor(x*samples/w);i<(x+1)*samples/w;i++)peak=Math.max(peak,Math.abs(pcm[from+i]??0));
        ctx.fillRect(x,38-peak*scale,1,2*peak*scale+1);
      }
    }
    ctx.globalAlpha=1;
    ctx.fillRect(-w*start/length,0,3,76);
    ctx.fillStyle='#dc8122';
    ctx.fillRect(w*(e.gap/1000-start)/length,0,4,76);
  }
  function refresh(){
    const e=selection();
    toggle.hidden=markers.hidden=!entries.length;
    get('total').textContent=String(entries.length);
    toggle.setAttribute('aria-expanded',String(!bar.hidden));
    release.hidden=!reference;
    if(!e)return;
    get('count').textContent=`${index+1} / ${entries.length}`;
    const left=plan?.hits.find(h=>h.sourceEventId===e.id)?.limb===0;
    const hand=left?'L':'R',other=left?'R':'L';
    for(const button of buttons){
      const key=button.dataset.stroke as StrokeChoice;
      button.setAttribute('aria-pressed',String(key===e.choice));
      if(key!=='original')bindText(button,msg('{0} {1}→{2}','{0} {1}→{2}',choices[key],hand,key==='double'?hand:other));
    }
    updatePlayback();
    adjust.disabled=e.choice==='original';
    if(adjust.disabled)expand(false);
    force.disabled=gap.disabled=e.choice==='original';
    gap.valueAsNumber=e.gap;force.valueAsNumber=e.strength;
    get('ms').textContent=e.gap+' ms';get('percent').textContent=e.strength+'%';
    for(const [i,child] of Array.from(markers.children).entries()){
      child.classList.toggle('chosen',entries[i].choice!=='original');
      child.classList.toggle('current',i===index&&!bar.hidden);
    }
    draw();
  }
  function select(i:number,run=true){
    if(locked||!entries.length)return;
    playback.seek(0);
    index=(i+entries.length)%entries.length;
    if(bar.hidden){
      host.reveal();
      bar.hidden=false;
      host.camera(true);
    }
    scrub.value='0';refresh();
    if(run)play(true);
  }
  function close(){
    if(bar.hidden)return;
    playback.reset();
    bar.hidden=true;
    expand(false);
    host.camera(false);
    refresh();
  }
  let duration=1;
  function alignMarkers(seconds:number){
    duration=seconds;
    const width=markers.clientWidth;
    let end=-Infinity, row=0;
    for(const [i,mark] of Array.from(markers.children).entries()){
      const x=outputAtSong(entries[i].at)/seconds;
      row=x*width-end<14 ? row+1 : 0;
      const button=mark as HTMLElement;
      button.style.left=x*100+'%';
      button.style.top=(row%2)*14+'px';
      end=x*width;
    }
  }
  function populate(next:StrokeSuggestion[],buffer?:AudioBuffer){
    close();index=0;entries=next;reference=buffer;
    markers.replaceChildren(...entries.map((entry,i)=>{
      const mark=document.createElement('button');

      const label=Number.isFinite(entry.anchor)
        ?msg('Snare · MIDI {0} s · Audio {1} s','스네어 · MIDI {0}초 · 음원 {1}초',entry.at.toFixed(3),entry.anchor.toFixed(3))
        :msg('Snare at {0} s','스네어 {0}초',entry.at.toFixed(3));
      bindAttribute(mark,'aria-label',label);
      bindAttribute(mark,'title',label);
      mark.onclick=event=>{
        // A short fill can put several markers under the same pointer.
        // Repeated taps cycle the overlapping targets in score order.
        if(!event.detail)return select(i);
        const group=document.elementsFromPoint(event.clientX,event.clientY)
          .filter(el=>el.parentElement===markers)
          .map(el=>Number((el as HTMLElement).dataset.index)).sort((a,b)=>a-b);
        const current=bar.hidden?-1:group.indexOf(index);
        select(group[(current+1)%group.length]??i);
      };
      mark.dataset.index=String(i);
      return mark;
    }));
    alignMarkers(Number((document.getElementById('seek') as HTMLInputElement).max));
    refresh();
  }
  function sync(next:PerformancePlan|null,disable:boolean,restore?:StrokeEdit[]){
    locked=disable;
    if(locked)close();
    if(next!==plan||restore){
      controller?.abort();
      const hadEdits=entries.some(e=>e.choice!=='original');
      const same=!restore && next?.midiHash && next.midiHash===plan?.midiHash;
      const sites=new Map(strokeSites(next?.hits??[]).map(s=>[s.id,s.hit.time]));
      const keep:StrokeEdit[]=restore??(same?entries:[]);
      const kept=keep.flatMap(e=>{
        const at=sites.get(e.id);
        return at===undefined?[]:[{anchor:NaN,...e,at}];
      });
      plan=next;
      populate(kept,same?reference:undefined);
      const active=edits();
      if(hadEdits||active.length)host.apply(active);
    }
    bar.inert=markers.inert=toggle.disabled=locked;
    load.disabled=release.disabled=!plan||locked;
  }
  release.onclick=()=>populate(entries.filter(e=>e.choice!=='original').map(e=>({...e,anchor:NaN})));
  dialog.onclose=()=>{if(!bar.hidden)transport.focus({preventScroll:true});};
  load.onclick=()=>controller?controller.abort():input.click();
  input.onchange=async()=>{
    const file=input.files?.[0];input.value='';
    if(!file||!plan||locked)return;
    controller=new AbortController();
    const {signal}=controller;
    bindText(load,msg('Analyzing… Cancel','분석 중… 취소'));
    try{
      const {results,mono}=await detect(file,plan,signal);
      if(signal.aborted||locked)return;
      const previous=new Map(edits().map(e=>[e.id,e]));
      if(results.length){
        const ids=new Set(results.map(e=>e.id));
        const retained=entries.filter(e=>!ids.has(e.id)&&e.choice!=='original').map(e=>({...e,anchor:NaN}));
        populate([...results.map(e=>({...e,...previous.get(e.id)})),...retained].sort((a,b)=>a.at-b.at),mono);
        select(entries.findIndex(e=>e.id===results[0].id),false);
      }
      bindText(get('message'),results.length?msg('Review {0} passages on the timeline.','타임라인에서 {0}개 구간을 확인해 보세요.',results.length):msg('No clear pairs found.','뚜렷한 연속 타격을 찾지 못했습니다.'));
      dialog.showModal();
    }catch(error){
      if(!signal.aborted)host.warn(typeof error==='string'?error:msg('Check the drum recording.','드럼 음원을 확인해 주세요.'));
    }finally{
      controller=undefined;
      bindText(load,msg('Analyze drum audio…','드럼 음원 분석…'));
    }
  };
  get('prev').onclick=()=>select(index-1);get('next').onclick=()=>select(index+1);
  get('close').onclick=()=>{close();toggle.focus({preventScroll:true});};
  toggle.onclick=()=>bar.hidden?select(index,false):close();
  transport.onclick=togglePlayback;
  loop.onclick=()=>playback.toggleRepeat();
  speed.onclick=()=>{
    playback.setRate(playback.rate===.5 ? .25 : playback.rate===.25 ? 1 : .5);
    updatePlayback();
  };
  adjust.onclick=()=>expand(!!tools.hidden);
  scrub.oninput=()=>playback.seek(scrub.valueAsNumber/1000);
  for(const button of buttons)button.onclick=()=>{
    const choice=button.dataset.stroke as StrokeChoice;
    if(selection().choice!==choice){
      selection().choice=choice;
      host.apply(edits());
      refresh();
    }
    play(true);
  };
  gap.oninput=force.oninput=()=>{
    const e=selection();
    e.gap=gap.valueAsNumber;e.strength=force.valueAsNumber;
    if(!playback.playing)playback.seek(e.gap/1000);
    host.apply(edits());refresh();
  };
  const resize=new ResizeObserver(()=>{draw();alignMarkers(duration);});
  resize.observe(wave);resize.observe(markers);
  return {
    sync,close,time,edits,alignMarkers,togglePlayback,
    get open(){return !bar.hidden;},
    get playing(){return playback.playing;},
    volume:()=>playback.setVolume(host.volume()),
    dispose(){controller?.abort();resize.disconnect();playback.dispose();},
  };
}
