import { bindText, msg } from './i18n';
import { convertedMidi } from './landing-songsterr';
import { videoId } from './landing-links';
import { musicVideo, studioRecording } from './song-matches';
import { search } from './live-song';
import { prepareAnalysisPreview } from './recording-analysis';

const route=import.meta.env.BASE_URL+'__mcp/';
function post(action:string,signal:AbortSignal,headers:Record<string,string>={}) {
  return fetch(route+action,{method:'POST',mode:'same-origin',redirect:'error',
    cache:'no-store',credentials:'same-origin',headers:{'X-Drum-Local':'1',...headers},signal});
}

async function account(action:string,signal:AbortSignal,link?:string) {
  const result=await post(action,AbortSignal.any([signal,AbortSignal.timeout(35000)]),link?{'X-Songsterr-Tab':link}:{});
  if (!result.ok) throw Error(await result.text());
  const status=await result.json();
  document.getElementById('mcp-disconnect')!.hidden=!status.connected;
  return status;
}

export function disconnect() {
  return account('disconnect',AbortSignal.timeout(5000));
}
export function checkConnection() {
  return account('status',AbortSignal.timeout(5000));
}

async function connect(link:string,signal:AbortSignal) {
  const session=await account('start',signal,link);
  if (session.connected) return 'drums';
  const url=session.url ? new URL(session.url) : undefined;
  if (url && (url.origin!=='https://www.songsterr.com' || url.pathname!=='/auth/oidc/authorize')) throw Error('login');
  const dialog=document.createElement('dialog');
  dialog.id='mcp-consent';
  dialog.setAttribute('aria-labelledby','mcp-title');
  const title=document.createElement('h2');
  title.id='mcp-title';
  bindText(title,msg('Connect Songsterr','Songsterr 계정 연결'));
  const detail=document.createElement('p');
  bindText(detail,msg('Songsterr groups reading and editing together. Drum VRM only reads the score. Approve in the new tab, then return here.',
    'Songsterr는 조회와 편집을 함께 승인받습니다. Drum VRM은 악보만 읽습니다. 새 탭에서 승인한 뒤 여기로 돌아오세요.'));
  const open=document.createElement('a');
  if (url) open.href=url.href;
  else {
    open.hidden=true;
    bindText(detail,msg('Songsterr is unavailable. You can use a score saved on this Mac.', 'Songsterr에 연결할 수 없습니다. 이 Mac에 저장된 악보로 연주할 수 있습니다.'));
  }
  open.target='_blank';
  open.rel='noreferrer noopener';
  bindText(open,msg('Continue to Songsterr ↗','Songsterr에서 승인하기 ↗'));
  const cancel=document.createElement('button');
  bindText(cancel,msg('Cancel','취소'));
  const stop=new AbortController();
  const pending=AbortSignal.any([signal,stop.signal,AbortSignal.timeout(600000)]);
  cancel.onclick=()=>stop.abort();
  dialog.oncancel=()=>stop.abort();
  dialog.append(title,detail);
  if (import.meta.env.STUDIO_BETA) {
    const notice=document.createElement('p');
    bindText(notice,msg('Songsterr provides notes for tabs you created. The beta server converts them to MIDI and finds a recording.',
      'Songsterr는 직접 만든 악보의 음표만 제공합니다. 베타 서버가 MIDI로 변환하고 원곡을 찾습니다.'));
    dialog.append(notice);
  }
  dialog.append(open,cancel);
  let saved=false;
  if (session.saved) {
    const offline=document.createElement('button');
    offline.id='mcp-saved';
    bindText(offline,msg('Play the previous local score','이 Mac에 저장된 이전 악보로 연주'));
    offline.onclick=()=>{saved=true;stop.abort();};
    dialog.append(offline);
  }
  document.body.append(dialog);
  dialog.showModal();
  try {
    while (true) {
      pending.throwIfAborted();
      await new Promise<void>(resolve=>setTimeout(resolve,900));
      if (!url) continue;
      const status=await account('status',pending);
      if (status.connected) return 'drums';
      if (!status.pending) throw Error('login');
    }
  } catch (error) {
    if (stop.signal.aborted || pending.aborted) await disconnect().catch(()=>{});
    if (saved && !signal.aborted) return 'snapshot';
    throw error;
  } finally { dialog.close(); dialog.remove(); }
}

export async function loadScore(link:string,other:string|undefined,signal:AbortSignal,onRead:()=>void) {
  const action=await connect(link,signal);
  signal.throwIfAborted();
  onRead();
  let video=other ? videoId(other) : import.meta.env.STUDIO_BETA ? undefined : studioRecording(link);
  const response=await post(action,signal,{'X-Songsterr-Tab':link,...video ? {'X-Video-Id':video} : {}});
  const {file}=await convertedMidi(response);
  const autoTrack=response.headers.get('X-Drum-Auto-Track');
  const sticks=response.headers.get('X-Drum-Sticks')==='1';
  const found=response.headers.get('X-Recording-Id');
  if (!video && found && /^[\w-]{11}$/.test(found)) video=found;
  const points=JSON.parse(response.headers.get('X-Score-Timing')??'null');
  if (!video) {
    const title=file.name.slice(0,-4);
    const timeout=AbortSignal.any([signal,AbortSignal.timeout(7000)]);
    const match=await search(title,true,timeout).catch(()=>undefined);
    video=studioRecording(link) ?? (match ? videoId(match) : (await musicVideo(title,link,timeout).catch(()=>undefined))?.video);
  }
  signal.throwIfAborted();
  const recording=video && (points || response.headers.get('X-Drum-Preview')==='1')
    ? await prepareAnalysisPreview(video,AbortSignal.any([signal,AbortSignal.timeout(65000)])).catch(()=>undefined)
    : undefined;
  signal.throwIfAborted();
  return {video,score:link,midi:new Uint8Array(await file.arrayBuffer()),filename:file.name,autoTrack,sticks,
    estimated:false,warnings:0,features:undefined,error:undefined,points,recording};
}
