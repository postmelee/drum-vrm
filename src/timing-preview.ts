import { adjustClock, knots, safeClock, type Adjustment } from './fine-sync';
import type { Evidence } from './attack-review';
import type { StrokeEdit } from './stroke-analysis';
import type { Move } from './performance-analysis';
import type { PerformancePlan } from './types';
import type { SyncPoints } from './two-point-sync';

export type TimingHost={
  wav:()=>AudioBuffer|undefined;
  tempo:()=>SyncPoints|undefined;
  setTempo:(clock:SyncPoints)=>boolean;
};
export function sameRecording(a:AudioBuffer,b:AudioBuffer|undefined){
  if(a===b)return true;
  if(!b||a.length!==b.length||a.numberOfChannels!==b.numberOfChannels||a.sampleRate!==b.sampleRate)return false;
  for(let c=0;c<a.numberOfChannels;c++){
    const x=a.getChannelData(c),y=b.getChannelData(c);
    for(let i=0;i<x.length;i++)if(x[i]!==y[i])return false;
  }
  return true;
}

// Preview clocks belong only to the local clip. Persist only an explicit
// commit against the same WAV and the exact clock used for analysis.
export class TimingPreview{
  private host:TimingHost;
  private base?:SyncPoints;
  private active?:WeakRef<AudioBuffer>;
  // Indices belong to this analysis. Auditioning a point never claims it.
  readonly manual=new Set<number>();
  preview?:SyncPoints;
  constructor(host:TimingHost){this.host=host;}
  load(e:Evidence|undefined,source?:AudioBuffer){
    const wav=this.host.wav();
    this.preview=undefined;
    this.manual.clear();
    this.base=e?.clock;
    this.active=source&&wav&&sameRecording(source,wav)?new WeakRef(wav):undefined;
    if(e)this.follow(e);
  }
  follow(e:Evidence){
    const current=this.host.tempo(),base=this.base;
    if(!base)return;
    e.clock=base;
    if(!current||current.length!==base.length||!this.active||this.active.deref()!==this.host.wav())return;
    const selected=(e.fine??[]).filter(v=>current[v.index]?.video===v.next);
    const edits=new Map(knots(selected).map(v=>[v.index,v.next]));
    if(current.every((p,i)=>p.midi===base[i].midi&&(edits.get(i)??base[i].video)===p.video))e.clock=current;
  }
  enabled(e:Evidence){
    return this.active?.deref()===this.host.wav()&&!!this.host.wav()&&e.clock===this.host.tempo();
  }
  changed(e:Evidence,f:Adjustment){return e.clock[f.index].video===f.next;}
  draft(e:Evidence,items:Adjustment[],on:boolean){
    return adjustClock(e.clock,items,on);
  }
  commit(e:Evidence,items:Adjustment[],on:boolean,plan:PerformancePlan,moves:Move[],pairs:StrokeEdit[]){
    if(!this.enabled(e))return false;
    const clock=this.draft(e,items,on);
    if(on&&!safeClock(e,clock,plan.hits,moves,pairs))return false;
    if(!this.host.setTempo(clock))return false;
    for(const item of items)this.manual.add(item.index);
    this.preview=undefined;
    e.clock=clock;return true;
  }
}
