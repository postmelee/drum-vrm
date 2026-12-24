import { afterEach, expect, it, vi } from 'vitest';
import { prepareAnalysisPreview, manualRecordingClock, prepareFile, MAX_RECORDING_BYTES } from '../src/recording-analysis';

const id='abc1234-567';

function audioDecoder(duration=21) {
  const decode=vi.fn(async (_bytes:ArrayBuffer)=>({duration}));
  vi.stubGlobal('OfflineAudioContext',class { decodeAudioData=decode; });
  return decode;
}

afterEach(()=>vi.unstubAllGlobals());

it('decodes local audio without sending it anywhere or retaining the file',async()=>{
  const decode=audioDecoder();
  const send=vi.fn();
  vi.stubGlobal('fetch',send);
  const file=new File([new Uint8Array(10)],'sample.mp3');
  const preview=await prepareFile(file,id,new AbortController().signal);
  expect(decode).toHaveBeenCalledOnce();
  expect(send).not.toHaveBeenCalled();
  expect(preview).toEqual({recording:{videoId:id,buffer:{duration:21},delay:0}});
});

it('rejects oversize and cancelled recordings before invoking the decoder',async()=>{
  const decode=audioDecoder();
  await expect(prepareFile({size:MAX_RECORDING_BYTES+1} as File,id,new AbortController().signal)).rejects.toBeTruthy();
  await expect(prepareFile(new File([],'x.mp3'),id,AbortSignal.abort())).rejects.toMatchObject({name:'AbortError'});
  expect(decode).not.toHaveBeenCalled();
});

it('does not install a completed decode when the tab has left the page',async()=>{
  const controller=new AbortController();
  const decode=audioDecoder();
  decode.mockImplementationOnce(async()=>{controller.abort();return {duration:21};});
  await expect(prepareFile(new File([],'x.mp3'),id,controller.signal)).rejects.toMatchObject({name:'AbortError'});
});

it('requests a separate no-store stream on each launch and retries one gateway failure',async()=>{
  const decode=audioDecoder();
  const request=vi.fn(async (_url:string,_init:RequestInit)=>new Response(new Uint8Array(1024),{
    headers:{'Content-Type':'audio/mpeg','X-Delay-Samples':'1105'},
  }));
  request.mockResolvedValueOnce(new Response(null,{status:502}));
  vi.stubGlobal('fetch',request);
  for(let i=0;i<2;i++) {
    const {recording}=await prepareAnalysisPreview(id,new AbortController().signal);
    expect(recording.delay).toBeCloseTo(1105/48000,8);
  }
  expect(decode).toHaveBeenCalledTimes(2);
  expect(request).toHaveBeenCalledTimes(3);
  for (const [,init] of request.mock.calls) {
    expect(init).toMatchObject({method:'POST',cache:'no-store',mode:'same-origin',credentials:'omit',redirect:'error'});
  }
});

it('matches a first hit in song seconds without sharing a video clock',()=>{
  expect(manualRecordingClock(4.125,3.625,80)).toEqual({videoId:'',offsetSeconds:-.5,tempoPercent:100});
  expect(manualRecordingClock(0,0,80)?.offsetSeconds).toBe(0);
  for (const time of [-1,NaN,80,Infinity]) expect(manualRecordingClock(1,time,80)).toBeUndefined();
});
