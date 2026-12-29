import reader from '../chrome-extension/score.js?raw';
import { scoreUrl } from './landing-links';
import { getLocale, msg, translate } from './i18n';
import type { ImportedDrums } from './live-song';

export function scoreBookmark(home: URL, failure: string, choose = failure) {
  // Reuse the isolated extension reader. Encode the script for the bookmark URL.
  const source = reader.slice(reader.indexOf('function readScore('));
  const code = `void(async function(){
    ${source}
    const expected=location.href;
    const failed=${JSON.stringify(failure)};
    const target=${JSON.stringify(home.href+'#drum-part=')};
    let score=readScore(expected,null,document,true),tab;
    if(score.error==='stale'){
      try{
        tab=window.open('about:blank','_blank');
        if(!tab)throw Error();
        tab.opener=null;
        tab.document.title='Drum VRM';
        tab.document.body.textContent='Songsterr → Drum VRM…';
        const response=await fetch(location.origin+location.pathname,{
          credentials:'omit',mode:'same-origin',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(8000)
        });
        if(!response.ok||!response.headers.get('content-type')?.includes('text/html'))throw Error();
        const stream=response.body.getReader(),decoder=new TextDecoder();
        let html='',size=0;
        while(true){
          const {value,done}=await stream.read();
          if(done)break;
          if((size+=value.length)>8388608){await stream.cancel();throw Error()}
          html+=decoder.decode(value,{stream:true})
        }
        html+=decoder.decode();
        const template=document.createElement('template');
        template.innerHTML=html;
        score=readScore(expected,null,template.content,false,document);
      }catch{score={error:'blocked'}}
    }
    if(score.error){tab?.close();alert(score.error==='choose' ? ${JSON.stringify(choose)} : failed);return}
    const url=target+encodeURIComponent(JSON.stringify(score));
    if(tab)tab.location.replace(url);
    else window.open(url,'_blank','noopener,noreferrer')
  })()`;
  return 'javascript:' + encodeURIComponent(code);
}

export function bindScoreBookmark(anchor:HTMLAnchorElement) {
  const update=()=>{
    const home=new URL(import.meta.env.BASE_URL, location.origin);
    home.searchParams.set('lang',getLocale());
    home.searchParams.set('studio','1');
    anchor.href=scoreBookmark(home,
      translate(msg('Reload a public Songsterr drum tab and try again.', 'Songsterr 공개 드럼 악보를 새로고침하고 다시 눌러 주세요.')),
      translate(msg('Select a drum track on Songsterr and click the bookmark again.', 'Songsterr에서 연주할 드럼 트랙을 선택한 뒤 북마크를 다시 눌러 주세요.')));
  };
  update();
  anchor.onpointerdown=update;
  anchor.onclick=event=>event.preventDefault();
}

// Bookmarks saved before the direct Studio route omit the studio query.
export function takeBookmark(location:URL, replace:(url:URL)=>void) {
  if (!location.hash.startsWith('#drum-part=')) return;
  const score=bookmarkedScore(location.hash);
  location.hash='';
  location.searchParams.delete('demo');
  location.searchParams.set('studio','1');
  replace(location);
  return score ?? null;
}

export function bookmarkedScore(hash:string) {
  if (!hash.startsWith('#drum-part=') || hash.length>32768) return;
  try {
    const {url,meta}=JSON.parse(decodeURIComponent(hash.slice(11)));
    if (typeof url==='string' && scoreUrl(url)===url && meta && !meta.restricted && !meta.isPrivate &&
        !meta.isRestricted && !meta.unavailable && !meta.isBlocked) return {url,meta};
  } catch { /* An invalid fragment cannot start an import. */ }
}

export type BookmarkPart = NonNullable<ReturnType<typeof bookmarkedScore>>;

export function convertBookmark(score:BookmarkPart,signal:AbortSignal): Promise<ImportedDrums> {
  return new Promise((resolve,reject)=>{
    signal.throwIfAborted();
    const worker=new Worker(new URL('./bookmark.worker.ts',import.meta.url),{type:'module'});
    const timeout=setTimeout(()=>fail('timeout'),30000);
    const cancel=()=>{stop();reject(signal.reason);};
    signal.addEventListener('abort',cancel,{once:true});
    function stop(){clearTimeout(timeout);worker.terminate();signal.removeEventListener('abort',cancel);}
    function fail(code:string){stop();reject(Error(code));}
    worker.onerror=()=>fail('setup');
    worker.onmessage=({data})=>{
      if(data.error) return fail(data.error);
      stop();
      const {artist,title,bytes,warnings}=data;
      resolve({file:new File([bytes],artist+' - '+title+'.mid',{type:'audio/midi'}),warnings,artist,title});
    };
    worker.postMessage(score);
  });
}
