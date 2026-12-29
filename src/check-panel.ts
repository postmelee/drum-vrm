import { bindText, bindAttribute, joinMessages, msg } from './i18n';
import { options } from './correction-panel';
import { views, type audioChecks, type Check, type View } from './audio-checks';

const labels:Record<View,string>={
  focus:msg('Review order','추천 순'),bands:msg('Kick & toms','킥·탐'),
  compare:msg('Contact vs peak','타격·피크 비교'),
  runs:msg('Separate hits','연타 분리'),overlap:msg('Overlaps','경합·동시타'),
  different:msg('Detector differences','검출 차이'),fade:msg('Fading hits','생략 비교'),
  unresolved:msg('Unconfirmed','근거 부족'),
};
const measures=[msg('Reference','기존'),msg('App FFT','앱'),msg('Soft + pairs','약타·플램'),msg('With bands','킥·탐 포함')];
export const checkPanel=`
  <div id="stroke-check" hidden>
    <select id="stroke-view" aria-label="${msg('Audio check','음원 대조 항목')}">${options(labels)}</select>
    <button id="stroke-stats" type="button" aria-pressed="false" aria-label="${msg('Show timing F1','타이밍 F1 보기')}">F1</button>
    <output id="stroke-offsets"></output>
    <span id="stroke-context"></span>
  </div>`;

type Scores=ReturnType<typeof audioChecks>['scores'];
export function updateCheckMenu(select:HTMLSelectElement,checks:ReturnType<typeof audioChecks>){
  for(const [i,view] of views.entries()){
    const count=checks.counts.get(view)??0;
    const option=select.options[i];
    option.disabled=!count;
    bindText(option,msg('{0} · {1}','{0} · {1}',labels[view],count));
  }
  if(select.selectedOptions[0]?.disabled)select.value='focus';
}

const seconds=(t:number)=>{
  const n=Math.round(t*1000);
  return Math.floor(n/60000)+':'+(n%60000/1000).toFixed(3).padStart(6,'0');
};
const ms=(delta:number)=>msg('{0} ms','{0} ms',Math.round(delta*1000));
const states={rise:msg('Rise','상승'),held:msg('Sustain','잔향'),
  oneSide:msg('One side','한쪽'),unclear:msg('Unclear','불확실')};
function context(p:Check){
  const items=[seconds(p.time)];
  const owner=p.claims[0];
  if(owner)items.push(msg('Peak {0} → {1}','피크 {0} → {1}',seconds(owner.peak),seconds(owner.owner)));
  if(p.voices>1)items.push(msg('{0} voices','동시 {0}타',p.voices));
  if(p.run)items.push(msg('{0}/3 windows · {1} ms','{0}/3 분리 · {1} ms',
    p.run.votes,Math.round(Math.abs(p.time-p.run.other)*1000)));
  if(p.band)items.push(msg('{0} Hz','{0} Hz',Math.round(p.band.hz)));
  if(p.study){
    const {original,peak,near}=p.study;
    items.push(msg('{0} → {1} ({2})','{0} → {1} ({2})',states[original.state],states[peak.state],ms(near-p.time)));
  }
  if(p.fade)items.push(msg('Compare by ear','원음 비교'));
  return joinMessages(items);
}

export function showCheck(p:Check,scores:Scores,stats:boolean){
  const host=document.getElementById('stroke-offsets')!;
  if(host.children.length!==4)host.replaceChildren(...measures.map(()=>document.createElement('span')));
  const peaks=[p.fixed,p.live,p.soft,p.soft??p.band?.time];
  for(const [i,label] of measures.entries()){
    const item=host.children[i],time=peaks[i],s=scores[i];
    (item as HTMLElement).hidden=!s.available;
    const value=stats?s.f1.toFixed(2)+'%':time===undefined?'—':ms(time-p.time);
    item.classList.toggle('confirmed',stats||time!==undefined);
    bindText(item,msg('{0} {1}','{0} {1}',label,value));
    bindAttribute(item,'title',msg('Timing F1 · {0}/{1} hits · {2} peaks',
      '타이밍 F1 · {0}/{1}타 · 피크 {2}개',s.count,s.total,s.peaks));
  }
  const label=document.getElementById('stroke-context')!;
  bindText(label,context(p));
  bindAttribute(label,'title',p.study?joinMessages([p.study.original,p.study.peak].map((v,i)=>
    msg('{0} · {1} Hz · {2} dB','{0} · {1} Hz · {2} dB',seconds(i?p.study!.near:p.time),Math.round(v.hz),v.rise.toFixed(1)))):'');
}

// Paint each assignment in its own lane. Draw the competing contact as
// a horizontal bracket instead of colouring an unclaimed hit as matched.
export function drawChecks(ctx:CanvasRenderingContext2D,proof:Check[],x:(t:number)=>number,color:string){
  for(const item of proof){
    ctx.fillStyle='#dc8122';ctx.fillRect(x(item.time)-1.5,0,3,76);
    const peaks=[item.fixed,item.live,item.soft,item.band?.time];
    for(const [i,t] of peaks.entries())if(t!==undefined){
      ctx.fillStyle=i===3?'#118674':color;
      ctx.fillRect(x(t)-4,2+i*19,8,13);
    }
    if(item.run){
      const {time,other,offsets}=item.run;
      ctx.fillStyle='#118674';
      for(const [j,t] of [time,other].entries())ctx.fillRect(x(t+offsets[j]/1000)-3,64,6,12);
    }
    if(item.study){
      ctx.fillStyle='#118674';
      ctx.fillRect(x(item.study.near)-1,46,3,24);
    }
    ctx.fillStyle=color;
    for(const c of item.claims){
      const start=x(c.peak),end=x(c.owner);
      ctx.fillRect(start-3,0,6,10);ctx.fillRect(Math.min(start,end),10,Math.abs(start-end)+1,3);
      ctx.fillRect(end-1,10,3,66);
    }
  }
}
