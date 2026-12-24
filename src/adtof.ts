import { attackPlanes, drumMidi, estimateEvents, type DrumEvent } from './drum-estimate';
import { ONSET_RATE } from './recording-sync';
import { MAX_MIDI_SECONDS } from './studio-time';

// ADTOF Frame_RNN ONNX, thebluescreen, CC BY-NC-SA 4.0. See the local
// comparison record for the pinned conversion and attribution.
export const notes = [36,38,47,42,49] as const;
const thresholds = [.22,.24,.32,.22,.30];
const fps = 100;

export function adtofEvents(values:Float32Array,ticks:number) {
  const frames=values.length/notes.length;
  if (!Number.isInteger(ticks) || ticks<12*ONSET_RATE || ticks>MAX_MIDI_SECONDS*ONSET_RATE ||
      !Number.isInteger(frames) || Math.abs(frames-ticks*fps/ONSET_RATE)>1 ||
      !values.every(v=>v>=0 && v<=1)) throw Error('Invalid ADTOF predictions');
  const events:DrumEvent[]=[];
  const previous=notes.map(()=>-3);
  for (let k=0;k<frames;k++) {
    const tick=k*ONSET_RATE/fps;
    if (tick+5>ticks) break;
    // Pick peaks independently so simultaneous drum strikes survive.
    for (let c=0;c<notes.length;c++) {
      const probability=values[k*notes.length+c];
      if (probability<thresholds[c] || k-previous[c]<=2) continue;
      const start=Math.max(0,k-10), end=Math.min(frames,k+2);
      let sum=0, max=0;
      for (let i=start;i<end;i++) {
        const value=values[i*notes.length+c];
        sum+=value;
        if (i>=k-2) max=Math.max(max,value);
      }
      if (probability<max || probability<sum/(end-start)+thresholds[c]) continue;
      previous[c]=k;
      // Confidence only approximates dynamics. The model has no velocity head.
      events.push({tick,note:notes[c],velocity:Math.round(34+82*probability)});
    }
  }
  return events;
}

// Only apply this interpretation to neural estimates. The model does not
// distinguish a stick on the hat from a pedal chick. Never retime any event.
export function playableAdtof(source:readonly DrumEvent[],probabilities:Float32Array) {
  const events=source.map(event=>({...event}));
  const changes:{tick:number;note:number;action:'pedal'|'exclude'}[]=[];
  const excluded=new Set<number>();
  const hands:number[]=[];
  // Motion's ordinary minimum hand interval is 45 ms. On the 10 ms
  // model grid this includes chords spanning at most four frames.
  const recovery=ONSET_RATE*.045;
  let lastPedal=-Infinity;
  const confidence=(i:number)=>{
    const {tick,note}=events[i];
    return probabilities[tick*fps/ONSET_RATE*notes.length+notes.findIndex(n=>n===note)];
  };
  for (const [index,event] of events.entries()) {
    if (event.note===36) continue;
    while (hands.length && event.tick-events[hands[0]].tick>=recovery) hands.shift();
    hands.push(index);
    if (hands.length<=2) continue;
    const hat=hands.find(i=>events[i].note===42 && events[i].tick-lastPedal>=recovery);
    // Use the actual model scores before MIDI velocity rounding. For ties
    // keep the earlier attack. The unmodified estimate remains selectable.
    const chosen=hat ?? hands.reduce((a,b)=>confidence(a)<confidence(b) ? a : b);
    const {tick,note}=events[chosen];
    if (hat!==undefined) {
      events[chosen].note=44;
      lastPedal=tick;
      changes.push({tick,note,action:'pedal'});
    } else {
      excluded.add(chosen);
      changes.push({tick,note,action:'exclude'});
    }
    hands.splice(hands.indexOf(chosen),1);
  }
  return {events:events.filter((_,i)=>!excluded.has(i)),changes};
}

export function compareDrums(payload:ArrayBuffer) {
  const length=new DataView(payload).getUint32(0,true);
  const features=attackPlanes(new Float32Array(payload,4,length));
  const ticks=features.peaks.length;
  const baseline=estimateEvents(features);
  const probabilities=new Float32Array(payload,4+4*length);
  const adtof=adtofEvents(probabilities,ticks);
  const {events,changes}=playableAdtof(adtof,probabilities);
  if (!baseline || !adtof.length) throw Error('Incomplete comparison');
  const result=(events:DrumEvent[])=>({
    midi:drumMidi(events,ticks),
    counts:[events.length,...notes.map(note=>events.filter(event=>event.note===note || (note===42 && event.note===44)).length)],
  });
  // Both start on the same clock just before the first model hit. The
  // full intro remains in the MIDI and can be reached with Reset.
  const raw=result(adtof);
  return {baseline:result(baseline),adtof:raw,playable:changes.length ? result(events) : raw,changes,start:Math.max(0,adtof[0].tick/ONSET_RATE-1)};
}
