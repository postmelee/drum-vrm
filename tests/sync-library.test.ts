import { afterEach, expect, it, vi } from 'vitest';
import { lookupTiming, syncKey } from '../src/sync-library';

const hash='a'.repeat(64), video='Abc123-4567';
const points:[{midi:number;video:number},{midi:number;video:number}] = [{midi:1,video:2},{midi:3,video:4}];
const catalog=[{midiSha256:hash,videoId:video,points}];

afterEach(()=>{vi.unstubAllGlobals();});
it('applies reviewed timing only for the exact bytes and recording, even without storage',()=>{
  vi.stubGlobal('localStorage',{getItem:()=>{throw Error('disabled');}});
  expect(lookupTiming(hash,video,5,catalog)?.offsetSeconds).toBe(1);
  expect(lookupTiming('b'.repeat(64),video,5,catalog)).toBeUndefined();
  expect(lookupTiming(hash,'Bbc123-4567',5,catalog)).toBeUndefined();
  expect(lookupTiming(hash,video,2,catalog)).toBeUndefined();
});
it('validates stored anchors before applying a local override',()=>{
  const key=syncKey(hash,video);
  let value=JSON.stringify([{midi:1,video:3},{midi:3,video:5}]);
  vi.stubGlobal('localStorage',{getItem:(k:string)=>k===key?value:null});
  expect(lookupTiming(hash,video,5,catalog)?.offsetSeconds).toBe(2);
  for(value of ['{','[null,null]',JSON.stringify(points.slice().reverse()),'[]']){
    expect(lookupTiming(hash,video,5,catalog)?.offsetSeconds).toBe(1);
  }
});
