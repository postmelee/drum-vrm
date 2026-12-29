import type { Limits, Reading } from './precision-review';
import type { Target } from './performance-analysis';
import type { Observation } from './stereo-attacks';

// Different parts of a kit can ring at similar pitches. Use the pitch
// only as a consistency check on an already distinctive band signature.
export function voiceProfile(scans:Reading[]){
  const kick:number[]=[],snare:number[]=[];
  for(const {m,example} of scans){
    if(m.channels!==2||m.level<.001)continue;
    if(example==='kick'&&m.bass>.5&&m.bassHz<=95)kick.push(m.bassHz);
    if(example==='snare'&&m.body>.38&&m.bass<=.15&&m.metal>=.04&&m.resonance&&m.resonance.tone>=180)
      snare.push(m.resonance.tone);
  }
  function center(values:number[]){
    if(values.length<4)return;
    const hz=values.sort((a,b)=>a-b)[values.length>>1];
    if(values.filter(v=>Math.abs(Math.log(v/hz))<=.18).length>=Math.max(4,.65*values.length))return hz;
  }
  return {kick:center(kick),snare:center(snare)};
}

// Protection is deliberately more permissive than inferring a new voice.
// Neither the total level nor the current MIDI velocity constitutes an edge.
export function renewedBand(m:Observation,i:Target,l:Limits){
  if(l.controls<32||m.channels!==2||!l.levels.has(i)||m.level<.001||
     m.edge.value<l.edge||Math.abs(m.edge.offset)>=16)return false;
  const {bass,body,head,snap}=m.commonRise;
  if(i==='kick')return bass>=5&&m.bass>.45&&m.bassHz<=95;
  if(i==='snare')return m.bass<.22&&m.body>.25&&m.metal>=.04&&body>=2&&
    (snap>=1||m.spectrum.value>=.9*l.spectrum);
  const r=m.resonance;
  return i.startsWith('tom')&&!!r&&r.share>=.18&&r.tone>95&&
    (r.jump>=.38||r.phase>=1&&r.retained<.65)&&Math.max(head,body)>=2&&(snap>0||r.gain>=6);
}

export function recoveredVoice(m:Observation,l:Limits,profile:ReturnType<typeof voiceProfile>){
  if(l.controls<32||m.channels!==2||m.level<=.001||m.edge.value<l.edge||m.spectrum.value<l.spectrum||
     Math.max(Math.abs(m.edge.offset),Math.abs(m.spectrum.offset))>=16||
     Math.abs(m.edge.offset-m.spectrum.offset)>8)return;
  function fits(i:'kick'|'snare',hz:number,spread:number){
    const reference=profile[i],level=l.levels.get(i);
    return reference&&level&&m.level>=level*.18&&Math.abs(Math.log(hz/reference))<=spread;
  }
  if(m.bass>.65&&m.bassRise>8&&m.bassHz<=90&&m.commonRise.bass>=4&&fits('kick',m.bassHz,.20))return 'kick';
  if(m.body>.50&&m.bodyRise>=6&&m.bass<=.15&&m.metal>=.06&&m.commonRise.body>=4&&
    m.resonance&&m.resonance.tone>=180&&fits('snare',m.resonance.tone,.12))return 'snare';
}
