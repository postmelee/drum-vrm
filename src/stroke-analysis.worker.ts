import { analysePerformance } from './performance-analysis';
import { fullBandGuards, blockFrames, blockFlux, recordingPeaks, spectralAttacks } from './quiet-attacks';
import { fixedFlux, fixedPeaks } from './fixed-spectrum';
import { finalizeRuns, reviewWindows } from './run-review';
import { rollAttacks } from './fill-sync';
import { ANALYSIS_RATE, ONSET_RATE } from './recording-sync';
import { calibration, precisionProbes, readProbe, refinePerformance, type Reading } from './precision-review';
import { sequenceReview } from './sequence-review';
import { finalReview } from './final-review';
import { lowOrTom, stereoAttack } from './stereo-attacks';
import { bandCandidate, bandProbes, selectBands } from './support-peaks';
import { runChecks } from './support-review';
import { separate, type Separation } from './roll-separation';

type Request={samples:Float32Array;hits:Parameters<typeof analysePerformance>[1];duration:number;stereo:boolean};
self.onmessage=({data}:{data:Request})=>{
  const {samples,hits,duration,stereo}=data;
  const result=analysePerformance(samples,hits,duration);
  const {evidence}=result;
  if(!evidence){self.postMessage(result);return;}
  const times=reviewWindows(hits,result);
  const roll=rollAttacks(samples),extra:number[]=[],strong:number[]=[];
  const flux=new Float32Array(Math.floor(samples.length*ONSET_RATE/ANALYSIS_RATE));
  const reference=new Float32Array(flux.length);
  let start=0,i=0;
  function finish(scans:Reading[],extra:Pick<Reading,'time'|'m'>[]=[]){
    const limits=calibration(scans);
    if(!evidence||!stereo||limits.controls<32){
      runChecks(hits,duration,result,limits,samples,[]);
      self.postMessage(result);
      return;
    }
    const probes=bandProbes(evidence,roll,spectralAttacks(samples));
    const candidates:Parameters<typeof selectBands>[0]=[];
    const observations:Pick<Reading,'time'|'m'>[]=[];
    let index=0;
    function more(){
      if(index<probes.length){
        self.postMessage({stereo:probes.slice(index,index+12).map(p=>p.time)});
        return;
      }
      evidence!.support={peaks:selectBands(candidates),runs:[]};
      const check=runChecks(hits,duration,result,limits,samples,[...scans,...extra,...observations]);
      if(!check){self.postMessage(result);return;}
      const readings:(Separation|undefined)[]=[];
      let probe=0;
      function nextPair(){
        if(probe<check!.times.length){
          self.postMessage({stereo:check!.times.slice(probe,probe+12)});
          return;
        }
        if(readings.length<check!.intervals.length){
          self.postMessage({intervals:check!.intervals.slice(readings.length,readings.length+6)});
          return;
        }
        check!.apply(readings);
        self.postMessage(result);
      }
      self.onmessage=({data}:{data:Float32Array[][]})=>{
        for(const w of data){
          if(probe<check.times.length)check.observed.set(check.times[probe++],stereoAttack(w,true));
          else readings.push(separate(check.intervals[readings.length],w,readings.length>=check.ordinary));
        }
        nextPair();
      };
      nextPair();
    }
    self.onmessage=({data}:{data:Float32Array[][]})=>{
      for(const channels of data){
        const p=probes[index++];
        if(!lowOrTom(channels))continue;
        const m=stereoAttack(channels,true);
        observations.push({time:p.time,m});
        const candidate=bandCandidate(p,m,limits);
        if(candidate)candidates.push(candidate);
      }
      more();
    };
    more();
  }
  function recheck(){
    const probes=stereo?precisionProbes(samples,hits,result):[];
    const scans:ReturnType<typeof readProbe>[]=[];
    function request(){
      if(scans.length<probes.length){
        self.postMessage({stereo:probes.slice(scans.length,scans.length+12).map(p=>p.time)});
        return;
      }
      refinePerformance(hits,duration,result,scans);
      const check=sequenceReview(samples,hits,duration,result,scans);
      if(!check){finish(scans);return;}
      type Pass=NonNullable<typeof check>;
      function run(pass:Pass,done:(extra:Parameters<Pass['apply']>[0])=>void){
        const extra:Parameters<Pass['apply']>[0]=[];
        function more(){
          if(extra.length<pass.times.length){
            self.postMessage({stereo:pass.times.slice(extra.length,extra.length+12)});
            return;
          }
          pass.apply(extra);
          done(extra);
        }
        self.onmessage=({data}:{data:Float32Array[][]})=>{
          for(const channels of data)extra.push({time:pass.times[extra.length],m:stereoAttack(channels,true)});
          more();
        };
        more();
      }
      run(check,extra=>{
        const review=finalReview(hits,duration,result,scans,extra);
        if(review)run(review,measured=>finish(scans,[...extra,...measured]));
        else finish(scans,extra);
      });
    }
    self.onmessage=({data}:{data:Float32Array[][]})=>{
      for(const channels of data)scans.push(readProbe(probes[scans.length],channels));
      request();
    };
    request();
  }
  function next(){
    if(start<flux.length){
      self.postMessage({block:{start,count:Math.min(blockFrames,flux.length-start)}});
    }else if(i<times.length){
      self.postMessage({windows:times.slice(i,i+32)});
    }else{
      evidence!.spectrum=recordingPeaks(flux);
      evidence!.fixed=fixedPeaks(reference);
      finalizeRuns(samples,hits,duration,result,extra,roll,strong);
      recheck();
    }
  }
  self.onmessage=({data}:{data:Float32Array|Float32Array[]})=>{
    if(Array.isArray(data)){
      extra.push(...fullBandGuards(times.slice(i,i+data.length),data,roll,strong));
      i+=data.length;
    }else{
      const part=blockFlux(data);
      reference.set(fixedFlux(data),start);
      flux.set(part,start);start+=part.length;
    }
    next();
  };
  next();
};
