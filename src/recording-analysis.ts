import type { Recording } from './recording-playback';
import { msg } from './i18n';
import { ANALYSIS_RATE, MAX_RECORDING_SECONDS, attackPlanes, type AttackPlanes } from './recording-sync';
import type { PerformancePlan } from './types';
import type { SyncPoints } from './two-point-sync';

export const MAX_RECORDING_BYTES = 100*1024*1024;

// Compressed bytes are consumed by decodeAudioData. Only the active tab
// holds decoded PCM. Never add it to the project asset list or export mix.
export type AnalysisPreview = { recording: Recording };

async function decode(bytes:ArrayBuffer, videoId:string, delay:number, signal:AbortSignal): Promise<AnalysisPreview> {
  signal.throwIfAborted();
  const buffer=await new OfflineAudioContext(1,1,48000).decodeAudioData(bytes);
  signal.throwIfAborted();
  if (buffer.duration-delay<12 || buffer.duration-delay>MAX_RECORDING_SECONDS+(delay ? .05 : 0))
    throw msg('Choose a recording from 12 seconds to 7 minutes.', '12초~7분 길이의 음원을 선택하세요.');
  return {recording:{videoId,buffer,delay}};
}

// A user-specified first strike defines a constant offset in song seconds.
// The file is independent of any persistent YouTube clock.
export function manualRecordingClock(first:number,firstAt:number,duration:number,videoId='') {
  if (!Number.isFinite(firstAt) || firstAt<0 || firstAt>=duration || !(first>=0 && Number.isFinite(first))) return;
  return {videoId,offsetSeconds:firstAt-first,tempoPercent:100};
}

export async function prepareFile(file:File,videoId:string,signal:AbortSignal) {
  if (file.size>MAX_RECORDING_BYTES) throw msg('Choose an audio file up to 100 MiB.', '100 MiB 이하의 음원 파일을 선택하세요.');
  return decode(await file.arrayBuffer(),videoId,0,signal);
}

export async function analyseRecording({recording}:AnalysisPreview,plan:PerformancePlan,signal:AbortSignal,fine=false) {
  signal.throwIfAborted();
  const frames=Math.floor(Math.min(MAX_RECORDING_SECONDS,recording.buffer.duration-recording.delay)*ANALYSIS_RATE);
  const context=new OfflineAudioContext(1,frames,ANALYSIS_RATE);
  const source=context.createBufferSource();
  source.buffer=recording.buffer;
  source.connect(context.destination);
  source.start(0,recording.delay);
  const mono=await context.startRendering();
  return matchInWorker({samples:mono.getChannelData(0).slice(),fine},plan,signal);
}

async function requestMedia(videoId:string,kind:'X-Drum-Preview'|'X-Drum-Features',signal:AbortSignal,score?:string) {
  for (let attempt=0;;attempt++) {
    const beta=import.meta.env.STUDIO_BETA;
    const bookmark=import.meta.env.BOOKMARK_STUDY && score;
    const path=bookmark?'__bookmark/recording':beta?'__mcp/recording':'__video_onsets';
    const response=await fetch(import.meta.env.BASE_URL+path,{
      method:'POST',headers:{'X-Drum-Local':'1','X-Video-Id':videoId,[kind]:'1',...bookmark?{'X-Songsterr-Tab':bookmark}:{}},
      mode:'same-origin',cache:'no-store',credentials:beta&&!bookmark?'same-origin':'omit',redirect:'error',signal,
    });
    if (response.status!==502 || attempt>=2 || signal.aborted) return response;
    await response.body?.cancel();
    await new Promise(resolve=>setTimeout(resolve,500*(attempt+1)));
  }
}

export async function prepareAnalysisPreview(videoId:string,signal:AbortSignal,score?:string):Promise<AnalysisPreview> {
  const response=await requestMedia(videoId,'X-Drum-Preview',signal,score);
  if (!response.ok || response.headers.get('Content-Type')!=='audio/mpeg' ||
      response.headers.get('X-Delay-Samples')!=='1105') throw Error('Recording unavailable');
  const bytes=await response.arrayBuffer();
  if (!bytes.byteLength || bytes.byteLength>8*1024*1024) throw Error('Invalid local preview');
  return decode(bytes,videoId,1105/48000,signal);
}

export async function requestAttacks(video:string,signal:AbortSignal) {
  const response=await requestMedia(video,'X-Drum-Features',signal);
  if (!response.ok || response.headers.get('content-type')!=='application/x-drum-attacks')
    throw Error('analysis');
  return attackPlanes(new Float32Array(await response.arrayBuffer()));
}

export async function analyseVideo(videoId:string,plan:PerformancePlan,signal:AbortSignal,prepared?:AnalysisPreview) {
  if (prepared?.recording.videoId===videoId) return analyseRecording(prepared,plan,signal);
  const features=await requestAttacks(videoId,signal);
  return matchInWorker({features},plan,signal);
}

export async function matchInWorker(data:{samples:Float32Array;fine?:boolean}|{features:AttackPlanes},plan:PerformancePlan,signal:AbortSignal) {
  signal.throwIfAborted();
  const worker = new Worker(new URL('./recording-sync.worker.ts',import.meta.url),{type:'module'});
  let abort: () => void;
  try {
    return await new Promise<SyncPoints | null>((resolve,reject)=>{
      abort = () => reject(signal.reason);
      signal.addEventListener('abort',abort,{once:true});
      worker.onerror = () => reject(new Error('Worker failed'));
      worker.onmessage = event => resolve(event.data);
      const hits = plan.hits.map(({time,instrument})=>({time,instrument}));
      worker.postMessage({...data,hits,duration:plan.duration},['samples' in data ? data.samples.buffer : data.features.peaks.buffer]);
    });
  } finally {
    signal.removeEventListener('abort',abort!);
    worker.terminate();
  }
}
