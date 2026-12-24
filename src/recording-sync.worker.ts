import { attackEnergy, attackPlanes, matchAttacks, recordingOnsets, type AttackPlanes, type Strike } from './recording-sync';

self.onmessage = (event:MessageEvent<{hits:Strike[];duration:number} & ({samples:Float32Array}|{features:AttackPlanes})>) => {
  const {hits,duration}=event.data;
  const features='features' in event.data ? event.data.features : attackPlanes(recordingOnsets(event.data.samples,true));
  const energy='samples' in event.data ? attackEnergy(event.data.samples) : undefined;
  self.postMessage(matchAttacks(hits,features,duration,energy) ?? null);
};
