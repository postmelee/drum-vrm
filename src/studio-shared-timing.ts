import { bindText, msg } from './i18n';
import { timingClient, timingOrigin, TimingConflict, TimingStorageError } from './shared-timing';
import type { VideoSync } from './youtube-preview';

export function mountSharedTiming(
  current:()=>VideoSync|undefined, hash:()=>string|undefined, duration:()=>number,
  replace:(sync:VideoSync)=>void, refresh:()=>void, warn:(title:string)=>void, success:(title:string)=>void,
) {
  const origin=timingOrigin(import.meta.env.VITE_SYNC_ORIGIN);
  if (!origin) return;
  const api=timingClient(origin);
  const button=(name:string)=>document.querySelector<HTMLButtonElement>('#youtube-'+name)!;
  const auto=document.querySelector<HTMLInputElement>('#youtube-auto-lookup')!;
  const share=button('share'), withdraw=button('withdraw'), undo=button('unapply');
  const section=document.getElementById('youtube-sharing')!;
  document.getElementById('youtube-community')!.hidden=false;
  const preference='drum-vrm:sync:auto:'+origin;
  try { auto.checked=localStorage.getItem(preference)!=='off'; } catch { /* Session only */ }

  let reading:AbortController|undefined;
  let writing=false;
  let previous:VideoSync|undefined;
  function cancel() {
    reading?.abort();
    reading=undefined;
  }
  function reset() {
    cancel();
    previous=undefined;
    section.removeAttribute('open');
  }
  function update(locked:boolean) {
    if (locked) cancel();
    const midi=hash(), sync=current();
    const owner=!!(midi && sync && api.owns(midi,sync.videoId));
    auto.disabled=locked;
    undo.hidden=!previous;
    section.hidden=!midi || (!sync?.points && !owner);
    withdraw.hidden=!owner;
    share.hidden=!sync?.points;
    share.disabled=withdraw.disabled=undo.disabled=locked || writing;
    bindText(share,owner ? msg('Update shared timing','공유 싱크 갱신') : msg('Publish timing','싱크 공유하기'));
  }
  // During automatic song preparation the transport isn't connected yet.
  // Keep the same opt-out, cancellation and undo semantics as manual linking.
  async function findPair(midi:string,id:string,seconds:number,signal:AbortSignal) {
    if (!auto.checked || signal.aborted) return;
    cancel();
    const task=reading=new AbortController();
    try {
      const found=await api.lookup(midi,id,seconds,AbortSignal.any([task.signal,signal]));
      if (reading===task && !signal.aborted && auto.checked && hash()===midi) return found;
    } catch { /* An offline API must not block local waveform analysis. */ }
    finally { if (reading===task) reading=undefined; }
  }
  function applied(original:VideoSync) {
    previous=original;
    success(msg('Shared timing applied. Check the beat.','공유 싱크를 적용했습니다. 박자를 확인하세요.'));
  }
  async function lookup() {
    const target=current(), midi=hash();
    if (!auto.checked || !target || !midi || target.points) return;
    cancel();
    const task=new AbortController();
    reading=task;
    const original=structuredClone(target);
    try {
      const found=await api.lookup(midi,target.videoId,duration(),task.signal);
      if (!found || reading!==task || current()!==target || hash()!==midi ||
        target.points || target.offsetSeconds!==original.offsetSeconds || target.tempoPercent!==original.tempoPercent) return;
      applied(original);
      replace(found);
    } catch {
      if (reading===task) warn(msg('Shared timing unavailable. Local controls still work.',
        '공유 싱크를 불러오지 못했습니다. 직접 보정할 수 있습니다.'));
    } finally {
      if (reading===task) reading=undefined;
    }
  }
  auto.onchange=()=>{
    cancel();
    try { localStorage.setItem(preference,auto.checked?'on':'off'); } catch { /* Session only */ }
  };
  undo.onclick=()=>{
    if (!previous) return;
    const prior=previous;
    reset();
    replace(prior);
  };
  async function publish(remove:boolean) {
    const sync=current(), midi=hash();
    if (!sync || !midi || writing) return;
    writing=true;
    refresh();
    try {
      if (remove) await api.remove(midi,sync.videoId);
      else await api.share(midi,sync,duration());
      success(remove ? msg('Timing withdrawn','싱크 공유를 철회했습니다') :
        msg('Timing shared for this MIDI and video','이 MIDI와 영상의 싱크를 공유했습니다'));
    } catch (error) {
      warn(error instanceof TimingConflict ?
        msg('Another contributor owns this timing. Save your version here.', '다른 사용자가 이미 공유했습니다. 내 설정은 이 기기에 저장하세요.') :
        error instanceof TimingStorageError ?
          msg('Allow browser storage to manage sharing.', '공유를 관리하려면 브라우저 저장소를 허용하세요.') :
          msg('Could not confirm the change. Check the connection and try again.', '서버에 반영됐는지 확인하지 못했습니다. 연결을 확인하고 다시 시도하세요.'));
    } finally {
      writing=false;
      refresh();
    }
  }
  share.onclick=()=>publish(false);
  withdraw.onclick=()=>publish(true);
  return {reset,cancel,update,lookup,findPair,applied};
}
