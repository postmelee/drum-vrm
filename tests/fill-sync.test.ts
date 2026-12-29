import { describe, expect, it } from 'vitest';
import { followFills, type StrikeGroup } from '../src/fill-sync';
import { ANALYSIS_RATE, ONSET_RATE, attackPlanes, recordingOnsets } from '../src/recording-sync';
import { validTempo, tempoTime } from '../src/tempo-sync';
import type { SyncPoints } from '../src/two-point-sync';

function fixture(){
  const groups:StrikeGroup[]=[];
  const actual:number[]=[];
  const pcm=new Float32Array(ANALYSIS_RATE*16);
  function add(t:number,shift:number,roll:boolean){
    const index=groups.length;
    groups.push({t,bin:Math.round(t*ONSET_RATE),kit:new Set(roll?[index%3?'snare':'tomMid']:['kick','hihat'])});
    const attack=t+1+shift;
    actual.push(attack);
    if(index===34)return; // One scored attack is absent in the recording.
    const gain=index%3===1?.21:.72;
    for(let j=0;j<1600;j++){
      const phase=j/ANALYSIS_RATE*2*Math.PI;
      pcm[Math.round(attack*ANALYSIS_RATE)+j]+=gain*(Math.sin(phase*360)+.4*Math.sin(phase*3020))*Math.exp(-j/185);
    }
  }
  for(let i=0;i<10;i++)add(i*.4,0,false);
  for(let i=0;i<36;i++)add(4+i*.105,.075*Math.sin(Math.PI*i/35),true);
  for(let i=0;i<14;i++)add(8+i*.4,0,false);
  const baseline=groups.map(({t})=>({midi:t,video:t+1})) as SyncPoints;
  return {groups,actual,baseline,pcm};
}

describe('WAV fill timing',()=>{
  it('follows an accelerating and decelerating interior roll without moving the surrounding beat',()=>{
    const {groups,actual,baseline,pcm}=fixture();
    const before=structuredClone(baseline);
    const planes=attackPlanes(recordingOnsets(pcm,true));
    const result=followFills(groups,baseline,planes,pcm);
    const matched=(points:SyncPoints)=>points.filter((p,i)=>Math.abs(p.video-actual[i])<.025).length;
    expect(matched(result)).toBeGreaterThan(matched(baseline)+12);
    expect(validTempo(result,15,16)).toBe(true);
    expect(result.slice(0,7)).toEqual(before.slice(0,7));
    expect(result.slice(-8)).toEqual(before.slice(-8));
    expect(baseline).toEqual(before);
    for(const p of result)expect(tempoTime(p.video,result,'video')).toBeCloseTo(p.midi,8);
  });

  it('keeps a well-supported original and refuses silent or non-drum passages',()=>{
    const {groups,actual,baseline,pcm}=fixture();
    const planes=attackPlanes(recordingOnsets(pcm,true));
    const correct=baseline.map((p,i)=>({...p,video:actual[i]})) as SyncPoints;
    expect(followFills(groups,correct,planes,pcm)).toEqual(correct);
    const silence=new Float32Array(pcm.length);
    expect(followFills(groups,baseline,attackPlanes(recordingOnsets(silence,true)),silence)).toEqual(baseline);
    for(const g of groups)g.kit=new Set(['hihat']);
    expect(followFills(groups,baseline,planes,pcm)).toEqual(baseline);
    expect(followFills(groups.slice(1),baseline,planes,pcm)).toEqual(baseline);
  });
});
