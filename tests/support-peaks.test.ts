import { describe, expect, it } from 'vitest';
import { matchAttacksOnce, type Evidence } from '../src/attack-review';
import { fixedFlux, fixedPeaks } from '../src/fixed-spectrum';
import { audioBlock, recordingPeaks } from '../src/quiet-attacks';
import { intervalWindows, separate } from '../src/roll-separation';
import { bandCandidate, bandProbes, comparisons, ownerAt, selectBands } from '../src/support-peaks';
import { lowOrTom, stereoAttack } from '../src/stereo-attacks';
import type { Hit } from '../src/types';

const hit=(time:number,instrument:Hit['instrument']='snare')=>({time,instrument,limb:0,
  velocity:88,sourceEventId:String(time)} as Hit);
const evidence=(primary:number[],fixed=primary):Evidence=>({
  primary,weak:[],spectrum:fixed,fixed,clock:[{midi:0,video:0},{midi:5,video:5}],
});
const band=(time:number)=>({time,voice:'tom' as const,hz:138});

describe('historical unpadded timing reference',()=>{
  it('agrees with a direct Hann DFT across a short last block and a 10 ms lag',()=>{
    const x=Float32Array.from({length:240*16+21},(_,j)=>.12*Math.sin(.25*j)+.14*Math.cos(j*j/135));
    const block=audioBlock([x],0,16),whole=fixedFlux(block);
    const a=fixedFlux(audioBlock([x],0,13)),b=fixedFlux(audioBlock([x],13,3));
    expect([...a,...b]).toEqual([...whole]);
    function magnitude(start:number,k:number){
      let re=0,im=0;
      for(let j=0;j<960;j++){
        const value=block[start+j]*(.5-.5*Math.cos(2*Math.PI*j/959)),phase=2*Math.PI*k*j/960;
        re+=value*Math.cos(phase);im-=value*Math.sin(phase);
      }
      return Math.log1p(Math.sqrt(8)*Math.hypot(re,im));
    }
    for(const j of [3,8,14]){
      let sum=0;
      for(let k=0;k<280;k++)sum+=Math.max(0,magnitude((j+2)*240,k)-magnitude(j*240,k));
      expect(Math.abs(whole[j]-sum)).toBeLessThan(.002);
    }
  });
  it('does not include padded comparisons or shift the original peak times',()=>{
    const x=new Float32Array(160); x[1]=x[159]=99;x[20]=x[80]=5;
    expect(fixedPeaks(x)).toEqual([.1,.4]);
    expect(recordingPeaks(x)).toContain(.005);
    for(const n of [0,2,5,160])expect(fixedPeaks(new Float32Array(n))).toEqual([]);
  });
});

describe('supplemental recording measurements',()=>{
  it('rejects sustained, one-sided, insufficient and off-centre candidates',()=>{
    const x=new Float32Array(10752);
    for(let i=x.length/2;i<x.length;i++)x[i]=.2*Math.sin(2*Math.PI*i*72/48000);
    const pair=[x,x.map(t=>-t)];
    expect(lowOrTom(pair)).toBe(true);
    expect(lowOrTom([x])).toBe(false);
    const m={...stereoAttack(pair,true),edge:{value:2,offset:-1},spectrum:{value:2,offset:0}};
    const control={edge:1.4,spectrum:1.3,levels:new Map(),controls:32};
    const p={time:.2,power:.7,spectral:1.6};
    expect(bandCandidate(p,m,control)?.voice).toBe('kick');
    expect(bandCandidate(p,m,{...control,controls:31})).toBeUndefined();
    for(const h of [{...m,level:.0001},{...m,channels:1},{...m,spectrum:{value:2,offset:10}},
      {...m,commonRise:{...m.commonRise,bass:0}},{...m,bassHz:103}])
      expect(bandCandidate(p,h,control)).toBeUndefined();
    const tom={...m,bass:.15,resonance:{...m.resonance!,share:.57,tone:150,jump:1}};
    expect(bandCandidate(p,tom,control)?.voice).toBe('tom');
    expect(bandCandidate(p,{...tom,resonance:{...tom.resonance,share:.2}},control)).toBeUndefined();
  });
  it('reserves 45 ms around both ordinary and conditional peaks and samples the full take',()=>{
    const e=evidence([1]);e.weak=[.3];e.doubles=[{first:1,second:1.03,gap:30}];
    const roll=new Float32Array(300);
    for(const i of [51,52,191,192,206,214,215])roll[i]=1;
    expect(bandProbes(e,roll,new Float32Array(0)).map(p=>p.time)).toEqual([.255,.955,1.075]);
    const many=bandProbes(e,new Float32Array(4200).fill(1),roll);
    expect(many).toHaveLength(4096);
    expect(many.at(-1)!.time).toBeGreaterThan(20.9);
    const ranked=[{...band(.95),rank:1},{...band(.957),rank:4},{...band(1.002),rank:2}];
    expect(selectBands(ranked)).toEqual([band(.957),band(1.002)]);
  });
  it('resolves two distinct crests in both directions but rejects a single pulse or dead channel',()=>{
    const x=new Float32Array(24000),silent=x.slice();
    x[9600]=.7;x[14880]=.6;
    for(const p of [{time:.2,other:.31},{time:.31,other:.2}]){
      const good=intervalWindows([x,x.map(t=>-t)],[p])[0];
      expect(separate(p,good)?.votes).toBe(3);
      expect(separate(p,good,true)?.votes).toBe(3);
      for(const channels of [[x],[x,silent],[silent,silent]])expect(separate(p,intervalWindows(channels,[p])[0])).toBeUndefined();
    }
    x[9600]=0;
    for(const p of [{time:.2,other:.31},{time:.3,other:.31},{time:.03,other:.31}]){
      expect(separate(p,intervalWindows([x,x],[p])[0])).toBeUndefined();
    }
  });
});

describe('supplemental assignment',()=>{
  it('preserves acquired pairs and counts even unused supplemental peaks',()=>{
    const e=evidence([1,2],[1,1.1,2]);e.doubles=[{first:1,second:1.03,gap:30}];
    e.support={peaks:[band(1.1),band(1.7)],runs:[]};
    const r=comparisons(e,[hit(1),hit(1.03),hit(1.1,'tomMid'),hit(2)],[],[]);
    expect(r.soft.matched).toBe(3);
    expect(r.supported.matched).toBe(4);
    expect(r.supported.peaks).toBe(5);
    for(const [i] of r.soft.assignment)expect(ownerAt(r.supported,i)).toBe(ownerAt(r.soft,i));
    expect(r.supported.f1).toBeCloseTo(800/9);
  });
  it('never borrows a nearby peak from a different owner or crosses a reserved match',()=>{
    const e=evidence([1],[1.015]);
    e.support={peaks:[band(1.03)],runs:[]};
    const r=comparisons(e,[hit(1.01),hit(1.06)],[],[]);
    expect(ownerAt(r.fixed,0)).toBe(1.015);
    expect(r.supported.matched).toBe(1);
    expect(r.supported.missing[0].anchor).toBe(1.06);
    const q=evidence([1.05],[1.05]);
    q.support={peaks:[band(1.005)],runs:[]};
    expect(comparisons(q,[hit(1.049),hit(1.052)],[],[]).supported.matched).toBe(1);
    const constrained=matchAttacksOnce([1,1.01],[1.015,1.02],.05,(i,j)=>i===1||j===1);
    expect(constrained.size).toBe(1);
  });
});
