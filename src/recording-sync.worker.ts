import { alignRecording } from './tempo-sync';
import { attackEnergy, attackPlanes, matchAttacks, recordingOnsets, type AttackPlanes, type Strike } from './recording-sync';

self.onmessage = (event:MessageEvent<{hits:Strike[];duration:number;fine?:boolean} & ({samples:Float32Array}|{features:AttackPlanes})>) => {
  const {hits,duration}=event.data;
  if('samples' in event.data&&event.data.fine){
    self.postMessage(alignRecording(event.data.samples,hits,duration).tempo??null);
    return;
  }
  const features='features' in event.data ? event.data.features : attackPlanes(recordingOnsets(event.data.samples,true));
  const energy='samples' in event.data ? attackEnergy(event.data.samples) : undefined;
  self.postMessage(matchAttacks(hits,features,duration,energy)??null);
};
