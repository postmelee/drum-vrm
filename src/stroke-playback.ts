export interface ReviewClip {
  start:number;
  length:number;
  audio?:AudioBuffer;
  anchor:number;
}

/** Offsets are relative to the first strike. Keep the entire window inside
 * the reference file, including for a hit near a recording boundary. */
export function reviewClip(at:number,anchor:number,reference?:AudioBuffer,extension=0,lead=.32):ReviewClip {
  const audio=Number.isFinite(anchor)?reference:undefined;
  const start=-Math.min(Math.max(.32,lead),at+.5,audio?anchor:Infinity);
  return {start,length:Math.min(.36+extension,audio?audio.duration-anchor:Infinity)-start,audio,anchor};
}

/** Rebuilding a source (pause, speed, repeat) keeps its position within the
 * two-pass audition. Releasing repeat finishes the currently audible pass. */
export function reviewProgress(elapsed:number,length:number,limit:number){
  return {offset:elapsed%length,remaining:Math.max(0,limit-elapsed)};
}

export class StrokePlayback {
  private context?:AudioContext;
  private gain?:GainNode;
  private source?:AudioBufferSourceNode;
  private clip?:ReviewClip;
  private epoch=0;
  private clock?:number;
  private elapsed=0;
  private limit=0;
  private held=0;
  private pending=false;
  private started=false;
  private volume=1;
  rate=.5;
  repeating=false;
  get playing(){return this.clock!==undefined||this.pending;}

  constructor(private changed:()=>void,private failed:()=>void){}

  setVolume(value:number){
    this.volume=value;
    if(this.gain)this.gain.gain.value=value;
  }
  private now(){
    if(!this.source)return performance.now()/1000;
    const ctx=this.context!,stamp=ctx.getOutputTimestamp?.();
    if(stamp?.contextTime && stamp.performanceTime)
      return Math.min(ctx.currentTime,stamp.contextTime+(performance.now()-stamp.performanceTime)/1000);
    return ctx.currentTime;
  }
  private progress(){
    const dt=this.clock===undefined?0:Math.max(0,this.now()-this.clock);
    return this.elapsed+dt*this.rate;
  }
  private stopSource(){
    this.epoch++;
    this.pending=false;
    this.clock=undefined;
    if(this.source){
      this.source.onended=null;
      this.source.stop();
      this.source.disconnect();
      this.source=undefined;
    }
  }
  seek(offset:number){
    this.stopSource();
    this.held=offset;
    this.started=false;
    this.changed();
  }
  reset(){
    this.repeating=false;
    this.clip=undefined;
    this.seek(0);
  }
  position(){
    if(!this.clip||this.clock===undefined)return this.held;
    const {offset,remaining}=reviewProgress(this.progress(),this.clip.length,this.limit);
    if(!remaining){this.seek(0);return 0;}
    return this.clip.start+offset;
  }
  pause(){
    if(!this.playing)return;
    this.elapsed=this.progress();
    if(this.elapsed>=this.limit){this.seek(0);return;}
    this.held=this.clip!.start+this.elapsed%this.clip!.length;
    this.stopSource();
    this.changed();
  }
  setRate(rate:number){
    const resume=this.playing;
    this.pause();
    this.rate=rate;
    if(resume&&this.started)void this.run();
  }
  toggleRepeat(){
    const resume=this.playing;
    this.pause();
    this.repeating=!this.repeating;
    if(this.started){
      const length=this.clip!.length;
      this.limit=this.repeating?Infinity:(Math.floor(this.elapsed/length)+1)*length;
      if(resume)void this.run();
    }
    this.changed();
  }
  play(clip:ReviewClip,restart=false){
    if(restart||!this.started){
      this.clip=clip;
      this.started=true;
      this.elapsed=0;
      this.held=clip.start;
      this.limit=this.repeating?Infinity:2*clip.length;
    }
    return this.run();
  }
  private async run(){
    this.stopSource();
    const token=this.epoch,clip=this.clip!;
    if(clip.audio){
      this.pending=true;
      this.changed();
      try{
        if(!this.context){
          this.context=new AudioContext({latencyHint:'interactive'});
          this.gain=this.context.createGain();
          this.gain.connect(this.context.destination);
        }
        const ctx=this.context;
        await ctx.resume();
        if(token!==this.epoch)return;
        this.pending=false;
        this.setVolume(this.volume);
        const source=this.source=ctx.createBufferSource();
        source.buffer=clip.audio;
        source.playbackRate.value=this.rate;
        source.loop=true;
        source.loopStart=clip.anchor+clip.start;
        source.loopEnd=source.loopStart+clip.length;
        source.connect(this.gain!);
        this.clock=ctx.currentTime+.015;
        const {offset,remaining}=reviewProgress(this.elapsed,clip.length,this.limit);
        source.onended=()=>{if(token===this.epoch)this.seek(0);};
        source.start(this.clock,source.loopStart+offset);
        // Schedule in Web Audio so background tabs and slow frames cannot
        // turn two passes into a continuous loop.
        if(Number.isFinite(remaining))source.stop(this.clock+remaining/this.rate);
      }catch{
        if(token===this.epoch){this.seek(0);this.failed();}
        return;
      }
    }else this.clock=performance.now()/1000;
    this.changed();
  }
  dispose(){this.reset();void this.context?.close();}
}
