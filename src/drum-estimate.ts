import { chunk, variable } from './demo';
import { ONSET_RATE, attackPlanes } from './recording-sync';
import { MAX_MIDI_SECONDS } from './studio-time';

export { attackPlanes };

export type DrumEvent = {tick:number;note:number;velocity:number};

export function estimateDrums(features:ReturnType<typeof attackPlanes>) {
  const events=estimateEvents(features);
  return events && drumMidi(events,features.peaks.length);
}

export function estimateEvents({peaks,low,mid,high}:ReturnType<typeof attackPlanes>) {
  if (peaks.length>MAX_MIDI_SECONDS*ONSET_RATE) return;
  const events:DrumEvent[]=[];
  let previous=-100;
  for (let i=0;i<peaks.length-6;i++) {
    if (peaks[i]<.49 || i-previous<15) continue;
    // Keep the strongest attack within 75 ms to avoid detecting the same
    // drum twice. Use the low band's slightly later peak for bass drums.
    if (peaks.subarray(i+1,i+15).some(v=>v>peaks[i])) continue;
    const bass=Math.max(...low.subarray(i,i+4));
    const body=Math.max(...mid.subarray(i,i+3));
    const top=Math.max(...high.subarray(i,i+3));
    if (bass+body+top<.035) continue;
    const velocity=Math.round(34+peaks[i]*82);
    const hit=(note:number,gain=1)=>events.push({tick:i,note,velocity:Math.round(velocity*gain)});
    const kick=bass>.04 && bass>body*.60 && bass>top*.38;
    if (kick) hit(36);
    if (top>body*1.6 && top>bass*.5) hit(42,.77);
    else if (!kick && top+body>.035) hit(38);
    else if (!kick) continue;
    previous=i;
  }
  if (events.length<24 || events.at(-1)!.tick-events[0].tick<ONSET_RATE*10) return;
  return events;
}

export function drumMidi(events:DrumEvent[],durationTicks:number) {
  if (!Number.isInteger(durationTicks) || durationTicks<5 || durationTicks>MAX_MIDI_SECONDS*ONSET_RATE ||
      events.some(e=>!Number.isInteger(e.tick) || e.tick<0 || e.tick+5>durationTicks)) throw Error('Invalid drum timing');
  // One tick per analysis bin. No quantization to a guessed tempo grid.
  const track:number[]=[];
  let last=0;
  for (const event of events.flatMap(({tick,note,velocity})=>[
    {tick,note,velocity},{tick:tick+5,note,velocity:0},
  ]).sort((a,b)=>a.tick-b.tick)) {
    track.push(...variable(event.tick-last),0x99,event.note,event.velocity);
    last=event.tick;
  }
  track.push(...variable(durationTicks-last),255,47,0);
  const tempo=[0,255,81,3,7,161,32,...variable(durationTicks),255,47,0];
  return new Uint8Array([...chunk('MThd',[0,1,0,2,0,ONSET_RATE/2]),...chunk('MTrk',tempo),...chunk('MTrk',track)]);
}
