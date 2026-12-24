import { bindText, msg, raw, translate } from './i18n';
import { scoreUrl, searchUrl, videoId } from './landing-links';
import { matchingLinks, musicVideo, scoreName, songName, titleForVideo, videoSearch, type SongLink } from './song-matches';

export function mountMatches(input:HTMLInputElement, select:(id:string)=>void, warn:(title:string)=>void) {
  const find = document.querySelector<HTMLButtonElement>('#song-find')!;
  const results = document.getElementById('song-results')!;
  const query = document.querySelector<HTMLInputElement>('#song-query')!;
  const options = document.getElementById('song-options')!;
  const search = document.querySelector<HTMLAnchorElement>('#song-search')!;
  const recent:SongLink[] = [];
  let request:AbortController|undefined;
  let locked = false;
  let toVideo = false;
  let remote: {name:string;items:{label:string;href:string}[]} | undefined;

  function update(busy:boolean) {
    locked = busy;
    find.disabled = busy || !!request;
    query.disabled = busy;
    options.inert = busy;
    bindText(find,request ? msg('Searching…','찾는 중…') : msg('Find matches','추천 찾기'));
  }
  function clear() {
    request?.abort();
    request = undefined;
    remote = undefined;
    results.hidden = true;
    query.value = '';
    options.replaceChildren();
    update(locked);
  }
  function render() {
    const name = query.value.trim();
    const seen = new Set<string>();
    options.replaceChildren();
    const choices = matchingLinks(name,recent).map(item=>({
      label:songName(item)+(toVideo && item.recording ? ' · '+item.recording : ''),href:toVideo ? 'https://youtu.be/'+item.video : item.score,
    }));
    if (remote?.name === name) choices.push(...remote.items);
    for (const item of choices) {
      const target = toVideo ? videoId(item.href) : scoreUrl(item.href);
      if (!target || seen.has(target)) continue;
      seen.add(target);
      const row = document.createElement('div');
      const a = document.createElement('a');
      a.href = toVideo ? 'https://youtu.be/'+target : target;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      bindText(a,raw(item.label+(toVideo ? ' · YouTube ↗' : ' · Songsterr ↗')));
      row.append(a);
      if (toVideo) {
        const button = document.createElement('button');
        bindText(button,msg('Use video','영상 선택'));
        button.onclick = () => { clear(); select(target); };
        row.append(button);
      }
      options.append(row);
      if (seen.size === 4) break;
    }
    search.hidden = !name;
    search.href = toVideo ? videoSearch(name) : searchUrl(name.replace(/ – /g,' '));
    bindText(search,toVideo ? msg('Search YouTube ↗','YouTube에서 검색 ↗') : msg('Search Songsterr ↗','Songsterr에서 검색 ↗'));
  }
  input.addEventListener('input', clear);
  query.oninput = render;
  query.onkeydown = event => { if (event.key === 'Enter') find.click(); };
  find.onclick = async () => {
    const video = videoId(input.value), score = scoreUrl(input.value);
    if (!video && !score) {
      input.setCustomValidity(translate(msg('Paste a YouTube or Songsterr song link.', 'YouTube 또는 Songsterr 곡 링크를 붙여 넣으세요.')));
      input.reportValidity();
      return;
    }
    const edited = results.hidden ? '' : query.value.trim();
    clear();
    toVideo = !!score;
    const current = request = new AbortController();
    update(locked);
    const signal = AbortSignal.any([current.signal,AbortSignal.timeout(6500)]);
    const name = edited || (score ? scoreName(score) : await titleForVideo(video!,signal));
    if (current.signal.aborted) return;
    query.value = name;
    results.hidden = false;
    render();
    if (!name) {
      warn(msg('Enter an artist and song to search.', '아티스트와 곡명을 입력해 검색하세요.'));
      query.focus();
    }
    if (name && (toVideo ? import.meta.env.SEARCH_VIDEOS : import.meta.env.SEARCH_SCORES)) {
      const params = new URLSearchParams({to:toVideo?'youtube':'songsterr',q:name.replace(/ – /g,' ')});
      const items = await fetch(import.meta.env.BASE_URL+'song-search?'+params,{
        headers:{'X-Studio-Search':'1'}, credentials:'omit', redirect:'error',signal,
      }).then(r=>r.ok?r.json():[]).catch(()=>[]);
      if (current.signal.aborted) return;
      if (Array.isArray(items)) {
        remote = {name,items:items.filter(item=>typeof item?.label==='string' && typeof item.href==='string').slice(0,4)};
        render();
      }
    } else if (score && name && import.meta.env.DEV) {
      const match = await musicVideo(name,score,signal).catch(()=>undefined);
      if (current.signal.aborted) return;
      if (match) {
        recent.unshift(match);
        recent.length = Math.min(30,recent.length);
        render();
      }
    }
    request = undefined;
    update(locked);
  };
  return {clear,update};
}
