import { bindStaticTranslations, bindText, msg, raw } from './i18n';
import { bookmarkReadyKey, takeVideoChoice } from './song-start';
import { studioRecording, videoSearch } from './song-matches';
import type { BookmarkPart } from './score-bookmark';
import type { StudioTransport } from './studio-transport';
import type { mountYouTube } from './studio-youtube';
import type { NotificationStore } from './notification-store';

export function mountArrival(root:HTMLElement, midi:()=>Uint8Array|null, current:()=>StudioTransport|null,
  notifications:NotificationStore, audio:Pick<ReturnType<typeof mountYouTube>,'attachFile'|'releaseRecording'|'tabAudio'>, cancel:()=>void) {
  const dialog=document.createElement('dialog');
  dialog.id='arrival';
  dialog.setAttribute('aria-labelledby','arrival-title');
  dialog.innerHTML=`
    <button id="arrival-dismiss" aria-label="${msg('Close','닫기')}" hidden>×</button>
    <div class="source-label">${msg('Opened from your Songsterr bookmark','Songsterr 북마크에서 열었어요')}</div>
    <h2 id="arrival-title" dir="auto"></h2>
    <p id="arrival-artist" dir="auto"></p>
    <div id="arrival-loading">
      <p role="status"></p><div class="load-line"></div>
      <button id="arrival-cancel">${msg('Cancel','취소')}</button>
    </div>
    <div id="arrival-ready" hidden>
      <p aria-live="polite"></p>
      <button class="primary" id="arrival-watch"></button>
      <button id="arrival-help">${msg('Add the original recording','원곡과 함께 듣기')}</button>
    </div>
    <div id="arrival-audio" hidden>
      <h3>${msg('Play along with a recording','원곡과 함께 듣기')}</h3>
      <p>${msg('Choose a recording that matches the version on your tab. Studio will align the drums automatically.', '악보와 같은 버전의 음원 파일을 넣으면 드럼과 박자를 자동으로 맞춰요.')}</p>
      <a id="arrival-reference" target="_blank" rel="noreferrer noopener"></a>
      <div id="arrival-manual" hidden>
        <p>${msg('Could not match the beat automatically. Enter the time of the first drum hit in your file, or choose a different recording.', '박자를 자동으로 맞추지 못했어요. 파일에서 첫 드럼 소리가 나는 시각을 입력하거나 다른 음원을 선택하세요.')}</p>
        <label>${msg('First drum hit in the audio (s)','음원의 첫 드럼 타격 시각(초)')}
          <input id="arrival-offset" type="number" min="0" step="any" required>
        </label>
        <button id="arrival-align" class="primary">${msg('Align first hit','첫 타격에 맞춰 듣기')}</button>
      </div>
      <button id="arrival-drop">
        <strong>${msg('Drop audio here or choose a file','음원을 끌어 놓거나 클릭해서 선택')}</strong>
        <small>MP3 · WAV · M4A · FLAC · 100 MiB</small>
        <small>${msg('12 seconds to 7 minutes','12초~7분')}</small>
      </button>
      <input id="arrival-file" type="file" accept=".mp3,.wav,.flac,.m4a,audio/*" hidden>
      <small>${msg('Auto-sync runs in this tab. Audio stays out of saved projects and exports.', '이 탭에서만 자동으로 박자를 맞춥니다. 프로젝트와 내보낸 영상에는 음원이 포함되지 않아요.')}</small>
      <button id="arrival-drums" hidden>${msg('Remove audio and return to drums','음원 빼고 드럼만 듣기')}</button>
      <button id="arrival-close">${msg('Back to the performance','연주 화면으로')}</button>
    </div>`;
  bindStaticTranslations(dialog);
  root.append(dialog);
  const get=<T extends HTMLElement=HTMLElement>(name:string)=>dialog.querySelector<T>('#arrival-'+name)!;
  const trigger=root.querySelector<HTMLButtonElement>('#add-recording')!;
  const watch=get<HTMLButtonElement>('watch'), help=get('help'), drop=get<HTMLButtonElement>('drop');
  const file=get<HTMLInputElement>('file');
  const offset=get<HTMLInputElement>('offset');
  let selected:WeakRef<Uint8Array>|undefined;
  let retry:File|undefined;
  let pending:AbortController|undefined;
  let loading=false;
  function show(page:'loading'|'ready'|'audio') {
    for (const name of ['loading','ready','audio']) get(name).hidden=name!==page;
    get('dismiss').hidden=page==='loading';
    if (page==='audio') {
      get('drums').hidden=!audio.tabAudio;
      get('manual').hidden=!retry;
      bindText(drop.querySelector('strong')!,msg('Drop audio here or choose a file','음원을 끌어 놓거나 클릭해서 선택'));
    }
    if (!dialog.open) dialog.showModal();
    (page==='ready'?watch:page==='audio'?drop:get('cancel')).focus();
  }
  function close() {
    retry=undefined;
    if (loading) cancel();
    loading=false;
    dialog.close();
  }
  dialog.oncancel=e=>{e.preventDefault();close();};
  get('dismiss').onclick=get('cancel').onclick=close;
  get('close').onclick=close;
  function begin(part:BookmarkPart) {
    dialog.querySelector<HTMLElement>('.source-label')!.hidden=false;
    get('reference').hidden=false;
    loading=true;
    const {artist,title}=part.meta;
    bindText(get('title'),raw(typeof title==='string'?title.slice(0,240):'Songsterr'));
    bindText(get('artist'),raw(typeof artist==='string'?artist.slice(0,240):''));
    bindText(get('loading').querySelector('p')!,msg('Opening the drum tab…','북마크에서 드럼 악보를 불러오고 있어요…'));
    show('loading');
  }
  function preparing() {
    bindText(get('loading').querySelector('p')!,msg('Preparing the drum performance…','드럼 소리와 연주 동작을 준비하고 있어요…'));
  }
  function finish() {
    loading=false;
    dialog.close();
  }
  function ready(part:BookmarkPart,transport:StudioTransport) {
    selected=new WeakRef(midi()!);
    loading=false;
    const {artist,title}=part.meta;
    let video:string|undefined;
    try { localStorage.setItem(bookmarkReadyKey,'1'); } catch { /* optional */ }
    try { video=takeVideoChoice(part.url,artist,title,localStorage); } catch { /* storage is optional */ }
    video??=studioRecording(part.url);
    const reference=get<HTMLAnchorElement>('reference');
    reference.href=video ? 'https://youtu.be/'+video : videoSearch(artist+' – '+title);
    bindText(reference,video ? msg('Check the video on YouTube ↗','YouTube에서 영상 확인 ↗')
      : msg('Find the recording on YouTube ↗','YouTube에서 원곡 찾기 ↗'));
    bindText(get('ready').querySelector('p')!,transport.playing
      ? msg('Playing drums only.','지금은 드럼만 재생 중이에요.')
      : msg('Your performance is ready.','연주 준비가 완료됐어요.'));
    bindText(watch,transport.playing ? msg('Watch the performance','연주 보기') : msg('Start drumming','드럼 연주 시작하기'));
    show('ready');
  }
  watch.onclick=()=>{
    close();
    if (midi()===selected?.deref() && !current()?.playing) root.querySelector<HTMLButtonElement>('#play')!.click();
  };
  help.onclick=trigger.onclick=()=>show('audio');
  get('drums').onclick=()=>{
    const playing=current()?.playing;
    close();
    audio.releaseRecording();
    if (playing) root.querySelector<HTMLButtonElement>('#play')!.click();
  };
  get('align').onclick=()=>{
    if (retry && offset.reportValidity()) void apply(retry,offset.valueAsNumber);
  };
  drop.onclick=()=>file.click();
  file.onchange=()=>{const audio=file.files?.[0];file.value='';if(audio)void apply(audio);};
  async function apply(recording:File,firstAt?:number) {
    if (!selected || selected.deref()!==midi() || pending || trigger.disabled) return;
    show('audio');
    if (!/\.(mp3|wav|flac|m4a)$/i.test(recording.name)) {
      bindText(drop.querySelector('strong')!,msg('Choose MP3, WAV, M4A or FLAC','MP3, WAV, M4A 또는 FLAC 파일을 선택하세요.'));
      return;
    }
    const task=pending=new AbortController();
    const notice=notifications.begin('audio',{title:msg('Matching audio to the drums…','드럼에 음원을 맞추고 있어요…'),
      action:{label:msg('Cancel','취소'),run:()=>task.abort()}});
    close();
    trigger.disabled=true;
    try {
      const result=await audio.attachFile(recording,task.signal,firstAt);
      if (task.signal.aborted) return;
      if (result.anchors===undefined) {
        notifications.invalidate('audio');
        retry=recording;
        offset.max=String(result.duration-.001);
        offset.value=String(Math.min(Number(offset.max),Number(result.first.toFixed(3))));
        show('audio');
        offset.focus();
        offset.select();
        return;
      }
      notifications.finish(notice,'success',{title:result.anchors
        ? msg('Recording synced · {0} anchors','원곡 싱크 완료 · 기준점 {0}개',result.anchors)
        : msg('First drum hit aligned','첫 드럼 타격에 맞췄어요')});
    } catch (e) {
      if (!task.signal.aborted) notifications.finish(notice,'warning',{
        title:typeof e==='string'?e:msg('Could not match the recording. Choose the same version.','음원을 맞추지 못했어요. 같은 버전의 곡을 선택하세요.'),
        action:{label:msg('Choose audio','음원 선택'),run:()=>trigger.click()}});
    } finally {
      if (task.signal.aborted) notifications.invalidate('audio');
      if (pending===task) { pending=undefined; trigger.disabled=false; }
    }
  }
  function update(locked:boolean) {
    trigger.hidden=!selected || selected.deref()!==midi();
    if (!trigger.hidden) bindText(trigger,audio.tabAudio ? msg('Audio options','원곡 설정') : msg('Add audio','원곡 추가'));
    trigger.disabled=locked || !!pending;
    if (trigger.hidden || locked) pending?.abort();
  }
  const stage=root.querySelector<HTMLElement>('#stage-view')!;
  for (const zone of [stage,dialog]) {
    zone.ondragover=e=>{
      if (!e.dataTransfer?.types.includes('Files') || trigger.hidden) return;
      e.preventDefault();
      if (!trigger.disabled) zone.classList.add('audio-over');
    };
    zone.ondragleave=e=>{if (!(e.relatedTarget instanceof Node) || !zone.contains(e.relatedTarget)) zone.classList.remove('audio-over');};
    zone.ondrop=e=>{
      zone.classList.remove('audio-over');
      e.preventDefault();
      const audio=e.dataTransfer?.files[0];
      if (audio && !trigger.hidden) void apply(audio);
    };
  }
  window.addEventListener('pagehide',()=>{retry=undefined;pending?.abort();file.value='';});
  function localMidi(data:Uint8Array,name:string) {
    if (loading) return;
    selected=new WeakRef(data);
    dialog.querySelector<HTMLElement>('.source-label')!.hidden=true;
    get('reference').hidden=true;
    bindText(get('title'),raw(name));
    bindText(get('artist'),'');
    update(false);
  }
  return {begin,preparing,ready,finish,update,localMidi};
}
