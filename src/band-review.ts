import { nearest, type Evidence, type Timing } from './attack-review.ts';
import type { Target } from './performance-analysis';
import { assess, sideAttack, type Limits } from './precision-review.ts';
import type { Observation } from './stereo-attacks';
import { ownerAt, type comparisons } from './support-peaks.ts';
import { renewedBand } from './voice-evidence.ts';

type State='rise'|'held'|'oneSide'|'unclear';
type Reading={state:State;hz:number;rise:number};
export type BandReview={time:number;instrument:Target;near:number;original:Reading;peak:Reading};
type Point=Pick<BandReview,'time'|'instrument'|'near'>;
type Checks=ReturnType<typeof comparisons>;

function measure(m:Observation,instrument:Target,l:Limits):Reading{
  const kick=instrument==='kick';
  const info=assess(m,instrument,l);
  const state=renewedBand(m,instrument,l)?'rise':info.sustained?'held':
    !info.strong&&sideAttack(m,instrument,l)?'oneSide':'unclear';
  const rise=kick?m.commonRise.bass:Math.max(m.commonRise.head,m.commonRise.body);
  return {state,rise,hz:kick?m.bassHz:m.resonance!.tone};
}

// Re-centering may make an already ringing tom look like a new transient.
// Retain both observations. A scan of a nearby peak adds no new reference
// and cannot change which original contact owns that sound.
export function bandReview(refs:Checks,e:Evidence,l:Limits,seen:Map<number,Observation>){
  const {fixed,soft,live,supported}=refs;
  const points:Point[]=[];
  const times=new Set<number>();
  const recorded=(t:number)=>seen.get(t)?.channels===2&&!!seen.get(t)?.resonance;
  const owners=(r:Timing)=>new Map([...r.assignment].map(([i,j])=>[r.reference[j],i]));
  const lists=[fixed,live,supported].map(owners);
  const local=[...e.rolls??[],...e.guard??[]].sort((a,b)=>a-b);
  const candidates=fixed.contacts.map((c,i)=>({c,i})).filter(({c,i})=>
    c.ids.length===1&&(c.instrument.startsWith('tom')||c.instrument==='kick')&&
    !(fixed.assignment.has(i)&&live.assignment.has(i)&&soft.assignment.has(i)));
  // Prioritize conflicts between detectors and unsupported solos.
  const rank=(i:number)=>Number(fixed.assignment.has(i))+Number(soft.assignment.has(i));
  candidates.sort((a,b)=>rank(a.i)-rank(b.i));
  for(const {c:{anchor:time,instrument},i} of candidates){
    const near=[ownerAt(supported,i),ownerAt(fixed,i),ownerAt(live,i),local[nearest(local,time)]]
      .find((p):p is number=>p!==undefined&&Math.abs(p-time)<=.05&&Math.abs(p-time)>=.001&&
        !lists.some(m=>m.has(p)&&m.get(p)!==i));
    if(near===undefined)continue;
    points.push({time,instrument,near});
    for(const t of [time,near])if(!recorded(t))times.add(t);
    if(points.length>=128)break;
  }
  return {times:[...times],apply(){
    const out:BandReview[]=[];
    for(const p of points){
      if(!recorded(p.time)||!recorded(p.near))continue;
      out.push({...p,original:measure(seen.get(p.time)!,p.instrument,l),peak:measure(seen.get(p.near)!,p.instrument,l)});
    }
    return out.sort((a,b)=>a.time-b.time);
  }};
}
