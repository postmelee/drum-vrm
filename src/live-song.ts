import { scoreUrl,videoId } from './landing-links';
import { studioRecording, pairedLink, scoreName, titleForVideo, uniqueSearchMatch } from './song-matches';
import { requestDrums } from './landing-songsterr';
import { prepareAnalysisPreview, requestAttacks } from './recording-analysis';
import { estimateDrums } from './drum-estimate';

export type ImportedDrums = Awaited<ReturnType<typeof requestDrums>> & {artist?:string;title?:string};

export async function search(name:string,toVideo:boolean,signal:AbortSignal) {
  if (!name || !(toVideo ? import.meta.env.SEARCH_VIDEOS : import.meta.env.SEARCH_SCORES)) return;
  const params=new URLSearchParams({q:name.replace(/ – /g,' '),to:toVideo?'youtube':'songsterr'});
  const result=await fetch(import.meta.env.BASE_URL+'song-search?'+params,{
    headers:{'X-Studio-Search':'1'},mode:'same-origin',credentials:'omit',redirect:'error',signal,
  });
  if (result.ok) return uniqueSearchMatch(name,toVideo,await result.json());
}

export async function resolveLinks(link:string, other:string|undefined, signal:AbortSignal) {
  const video=videoId(link), score=scoreUrl(link);
  if (!video && !score) throw Error('invalid');
  const timeout=AbortSignal.any([signal,AbortSignal.timeout(7000)]);
  const paired=other ?? pairedLink(link);
  const name=score ? scoreName(score) : paired && scoreUrl(paired) ? scoreName(paired)
    : await titleForVideo(video!,timeout).catch(()=>'');
  const match=paired ?? await search(name,!!score,timeout).catch(()=>undefined);
  signal.throwIfAborted();
  return {name,video:video ?? videoId(match ?? ''),score:score ?? scoreUrl(match ?? '')};
}

async function findBookmarkVideo(score:string, {artist,title}:ImportedDrums, signal:AbortSignal) {
  if (!artist || !title) return;
  const name=artist.trim()+' – '+title.trim();
  if (name.length>180) return;
  const response=await fetch(import.meta.env.BASE_URL+'__bookmark/search',{
    method:'POST',mode:'same-origin',credentials:'omit',cache:'no-store',redirect:'error',
    signal:AbortSignal.any([signal,AbortSignal.timeout(17000)]),
    headers:{'X-Drum-Local':'1','X-Songsterr-Tab':score,'X-Song-Name':encodeURIComponent(name)},
  });
  if (!response.ok) return;
  const id=await response.text();
  return /^[\w-]{11}$/.test(id) ? id : undefined;
}

export async function bookmarkSong(score:string, other:string|undefined, signal:AbortSignal, drums:ImportedDrums) {
  const primary=studioRecording(score) ?? (other ? undefined :
    await findBookmarkVideo(score,drums,signal).catch(()=>undefined));
  signal.throwIfAborted();
  const video=other ? videoId(other) : primary;
  const recording=video && video===primary
    ? await prepareAnalysisPreview(video,AbortSignal.any([signal,AbortSignal.timeout(65000)]),score).catch(()=>undefined)
    : undefined;
  signal.throwIfAborted();
  return {score,video,recording,midi:new Uint8Array(await drums.file.arrayBuffer()),
    filename:drums.file.name,estimated:false,features:undefined,warnings:drums.warnings,error:undefined};
}

export async function liveSong(link:string, other:string|undefined, signal:AbortSignal, imported?:ImportedDrums) {
  if (import.meta.env.BOOKMARK_STUDY && imported && scoreUrl(link)) return bookmarkSong(link,other,signal,imported);
  const {name,score,video}=await resolveLinks(link,other,signal);
  const [part,analysis]=await Promise.allSettled([
    imported ?? (score ? requestDrums(score,signal) : undefined),
    video ? requestAttacks(video,signal) : undefined,
  ]);
  signal.throwIfAborted();
  const features=analysis.status==='fulfilled' ? analysis.value : undefined;
  const error=part.status==='rejected' ? part.reason : undefined;
  const drums=part.status==='fulfilled' ? part.value : undefined;
  if (drums) return {video,score,error,midi:new Uint8Array(await drums.file.arrayBuffer()),
    filename:drums.file.name,estimated:false,features,warnings:drums.warnings};
  const midi=features && estimateDrums(features);
  const title=(name || video || '').replace(/[\\/:*?"<>|\x00-\x1f]/g,' ').slice(0,120);
  return {video,score,error,midi,filename:'[Estimated drums] '+title+'.mid',estimated:true,features:undefined,warnings:0};
}
