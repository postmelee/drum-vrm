import { guideVideo, mountGuideVideo } from './guide-video';
import { songActions, songFields, helpClose } from './song-fields';
import { bindAttribute, bindText, msg, translate } from './i18n';
import { scoreUrl, searchUrl, videoId } from './landing-links';
import { cleanSong, matchingLinks, pairedLink, scoreName, titleForVideo } from './song-matches';
import { bindScoreBookmark } from './score-bookmark';

export function songStartMarkup(studio=false) {
  const prefix=studio?'studio-':'import-';
  return `<div class="song-start" id="${studio?'studio-bookmark-guide':'bookmark-guide'}">
    ${songFields(prefix)}
    ${songActions(studio)}
    <dialog class="song-guide" aria-labelledby="${prefix}help-title">
      ${helpClose()}
      <h3 id="${prefix}help-title"></h3>
      ${guideVideo('bookmark')}
      <div class="guide-steps">
      <ol>
        <li class="paste-step">
          <button type="button" class="guide-step">${msg('Paste a link','링크 붙여넣기')}</button>
          <span></span>
        </li>
        <li class="install-step">
          <button type="button" class="guide-step">${msg('Save the bookmark once','처음 한 번만 북마크 등록')}</button>
          <span>${msg('Drag this button to your bookmarks bar.', '아래 버튼을 브라우저 북마크바로 끌어 놓으세요.')}</span>
          <a class="install-bookmark" draggable="true" id="${studio?'studio-score-bookmark':'score-bookmark'}"><span aria-hidden="true">⠿</span> Drum VRM</a>
          <small class="bar-hint" role="status">${msg('Show bar · Ctrl+Shift+B or ⌘⇧B on Mac','북마크바 표시 · Ctrl+Shift+B 또는 Mac에서 ⌘⇧B')}</small>
        </li>
        <li>
          <button type="button" class="guide-step">${msg('Open the drum tab','드럼 악보 열기')}</button>
          <span>${msg('On Songsterr, choose the drums on a tab you can export.', 'Songsterr에서 내보낼 수 있는 악보를 열고 드럼 트랙을 선택하세요.')}</span>
          <div class="score-results" hidden>
            <label>${msg('Artist and track','아티스트와 곡명')}<input type="text" dir="auto" maxlength="180" autocomplete="off"></label>
          </div>
        </li>
        <li><button type="button" class="guide-step">${msg('Click Drum VRM on your bookmarks bar','북마크바에서 Drum VRM 클릭')}</button>
          <span>${msg('Keep the drum tab open. Studio opens in a new tab.', '드럼 악보를 보고 있을 때 누르면 새 탭에서 스튜디오가 열려요.')}</span>
        </li>
        <li><button type="button" class="guide-step">${msg('Watch in Studio', '스튜디오에서 연주 보기')}</button>
          <span>${msg('Plays along with YouTube or drums. Drop MP3 or WAV for precise beat sync.', 'YouTube 영상이나 드럼이 바로 재생돼요. MP3·WAV를 놓으면 박자를 더 정밀하게 분석해요.')}</span>
        </li>
      </ol>
      <p class="touch-hint">${msg('On mobile, open a drum MIDI instead.','모바일에서는 드럼 MIDI 파일을 열어 보세요.')}
        <button type="button">${msg('Open MIDI','MIDI 파일 열기')}</button>
      </p>
      <a class="score-destination" target="_blank" rel="noopener noreferrer" hidden></a>
      <button type="button" class="guide-return">${msg('Enter a link','링크 입력하기')}</button>
      </div>
    </dialog>
  </div>`;
}

// Skip the installation prompt only after a successful Studio arrival on this origin.
export const bookmarkReadyKey='drum-vrm:bookmark-ready';

// Keep only one recent YouTube choice. Match the actual score before offering the link.
const pendingKey='drum-vrm:pending-video';
const key=(s:string)=>cleanSong(s).toLowerCase().replace(/^the /,'').replace(/[^\p{L}\p{N}]/gu,'');
export function takeVideoChoice(score:string,artist:string,title:string,storage:Pick<Storage,'getItem'|'removeItem'>,now=Date.now()) {
  let item;
  try { item=JSON.parse(storage.getItem(pendingKey) ?? 'null'); }
  catch { return; }
  if (!item) return;
  if (!Number.isFinite(item.until) || item.until<=now || item.until>now+900000 ||
      typeof item.id!=='string' || !/^[\w-]{11}$/.test(item.id)) {
    storage.removeItem(pendingKey);
    return;
  }
  const target=typeof item.score==='string' && scoreUrl(item.score);
  const id=(url:string)=>url.match(/-s(\d+)(?:t\d+)?\/?$/)?.[1];
  if (target ? id(target)!==id(score) : !artist || !title || typeof item.name!=='string' ||
      key(item.name)!==key(artist+' – '+title)) return;
  storage.removeItem(pendingKey);
  return item.id as string;
}

export function mountSongStart(root:HTMLElement) {
  const link=root.querySelector<HTMLInputElement>('input[type=url]')!;
  const bookmark=root.querySelector<HTMLAnchorElement>('.install-bookmark')!;
  const hint=root.querySelector<HTMLElement>('.bar-hint')!;
  const next=root.querySelector<HTMLButtonElement>('.song-next')!;
  const result=root.querySelector<HTMLElement>('.score-results')!;
  const name=result.querySelector('input')!;
  const dialog=root.querySelector<HTMLDialogElement>('.song-guide')!;
  const showVideo=mountGuideVideo(dialog);
  const destination=dialog.querySelector<HTMLAnchorElement>('.score-destination')!;
  const openScore=msg('Open on Songsterr ↗','Songsterr에서 악보 열기 ↗');
  const back=dialog.querySelector<HTMLButtonElement>('.guide-return')!;
  const first=dialog.querySelector<HTMLElement>('.paste-step')!;
  const [youtube,songsterr]=root.querySelectorAll<HTMLButtonElement>('.choices button');
  const drafts={youtube:'',songsterr:''};
  let video=true;
  function installed() {
    try { return localStorage.getItem(bookmarkReadyKey)==='1'; }
    catch { return false; }
  }
  function guide(hasResult=false) {
    const skipInstall=hasResult && installed();
    dialog.querySelector<HTMLElement>('.install-step')!.hidden=skipInstall;
    first.hidden=hasResult;
    result.hidden=!hasResult || !video;
    destination.hidden=!hasResult;
    back.hidden=hasResult;
    bindText(dialog.querySelector('h3')!,video ? msg('Play from YouTube','YouTube로 연주하기') : msg('Play from Songsterr','Songsterr로 연주하기'));
    bindText(first.querySelector('span')!,video ? msg('Paste a video link and choose Find tabs. Check the artist and track.', '영상 링크를 넣고 악보 찾기를 누른 뒤 아티스트와 곡명을 확인하세요.')
      : msg('Paste a Songsterr tab link and choose Open tab.', 'Songsterr 악보 링크를 넣고 악보 열기를 누르세요.'));
    dialog.showModal();
    showVideo(!skipInstall);
    dialog.scrollTop=0;
    if (!result.hidden && !name.value) name.focus();
  }
  root.querySelector<HTMLButtonElement>('.song-help')!.onclick=()=>{reset();guide();};
  dialog.querySelector<HTMLButtonElement>('.help-close')!.onclick=()=>dialog.close();
  back.onclick=()=>{dialog.close();link.select();};
  dialog.querySelector<HTMLButtonElement>('.touch-hint button')!.onclick=()=>{
    dialog.close();
    root.querySelector<HTMLButtonElement>('.song-actions button:last-child')!.click();
  };
  dialog.onkeydown=e=>{
    if (e.key==='Enter' && e.target===name && !e.isComposing) {
      e.preventDefault();
      destination.click();
    }
  };
  bindScoreBookmark(bookmark);
  bookmark.onclick=e=>{
    e.preventDefault();
    bindText(hint,msg('Drag this button up to the bookmarks bar. Click the saved bookmark on Songsterr.', '버튼을 위쪽 북마크바로 끌어 놓고, Songsterr 악보에서 저장된 북마크를 누르세요.'));
    hint.classList.add('emphasize');
  };
  let task:AbortController|undefined;
  function reset() {
    task?.abort();
    task=undefined;
    result.hidden=true;
    link.setCustomValidity('');
    next.disabled=false;
    video=videoId(link.value) ? true : scoreUrl(link.value) ? false : video;
    drafts[video?'youtube':'songsterr']=link.value;
    youtube.setAttribute('aria-pressed',String(video));
    songsterr.setAttribute('aria-pressed',String(!video));
    bindAttribute(link,'placeholder',video ? msg('Paste a YouTube link','YouTube 링크 붙여넣기') : msg('Paste a Songsterr link','Songsterr 링크 붙여넣기'));
    bindText(next,video ? msg('Find tabs →','악보 찾기 →') : msg('Open tab ↗','악보 열기 ↗'));
  }
  for (const tab of [youtube,songsterr]) tab.onclick=()=>{
    video=tab===youtube;
    link.value=drafts[video?'youtube':'songsterr'];
    reset();
    link.select();
  };
  function updateDestination() {
    const query=name.value.trim();
    name.setCustomValidity('');
    const matches=matchingLinks(query);
    const scores=new Set(matches.map(item=>item.score));
    const direct=scores.size===1 ? matches[0].score : undefined;
    destination.href=direct ?? searchUrl(query.replace(/ – /g,' '));
    bindText(destination,direct ? openScore
      : msg('Search Songsterr ↗','Songsterr에서 검색 ↗'));
  }
  destination.onclick=event=>{
    if (!result.hidden && !name.value.trim()) {
      event.preventDefault();
      name.setCustomValidity(translate(msg('Enter an artist or track.','아티스트나 곡명을 입력하세요.')));
      name.reportValidity();
      return;
    }
    dialog.close();
    const id=videoId(link.value);
    if (!id) return;
    try {
      const choice=JSON.stringify({id,name:name.value.trim(),score:scoreUrl(destination.href),until:Date.now()+900000});
      localStorage.setItem(pendingKey,choice);
      window.setTimeout(()=>{
        try { if (localStorage.getItem(pendingKey)===choice) localStorage.removeItem(pendingKey); } catch { /* optional */ }
      },900000);
    } catch { /* The bookmark works without browser storage. */ }
  };
  name.oninput=updateDestination;
  link.oninput=reset;
  reset();
  async function submit() {
    const score=scoreUrl(link.value);
    if (dialog.open || task) return;
    if (score) {
      destination.href=score;
      bindText(destination,openScore);
      if (installed()) {
        window.open(score,'_blank','noopener,noreferrer');
        return;
      }
      guide(true);
      return;
    }
    const id=videoId(link.value);
    if (!id) {
      link.setCustomValidity(translate(msg('Paste a YouTube video or Songsterr tab link.', 'YouTube 영상 또는 Songsterr 악보 링크를 붙여 넣으세요.')));
      link.reportValidity();
      return;
    }
    const direct=pairedLink(link.value);
    const request=task=new AbortController();
    next.disabled=true;
    bindText(next,msg('Finding the song…','곡을 찾는 중…'));
    const title=direct ? scoreName(direct) : await titleForVideo(id,AbortSignal.any([request.signal,AbortSignal.timeout(6000)])).catch(()=>'');
    if (task!==request || !root.isConnected || root.hidden) return;
    reset();
    name.value=title;
    updateDestination();
    if (direct) destination.href=direct;
    guide(true);
  }
  return {submit, help:()=>guide(), reset, focus(value?:string) {
    if (value) { link.value=value; reset(); }
    link.select();
  }};
}
