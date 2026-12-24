import type { Plugin, Connect } from 'vite';
import { scoreUrl } from '../src/landing-links.ts';

// Optional server-side search providers. Return public links only. Never call
// a URL supplied by the client or put provider secrets in client modules.
export async function searchSongs(query: string, videos: boolean, key: string, request = fetch) {
  const url = new URL(videos ? 'https://www.googleapis.com/youtube/v3/search' : 'https://api.search.brave.com/res/v1/web/search');
  const headers = new Headers({Accept:'application/json'});
  if (videos) {
    url.search = new URLSearchParams({q:query+' official',type:'video',videoEmbeddable:'true',part:'snippet',maxResults:'4'}).toString();
    headers.set('X-Goog-Api-Key',key);
  } else {
    url.search = new URLSearchParams({q:'site:www.songsterr.com/a/wsa/ '+query+' "Drum Tab"', count:'10'}).toString();
    headers.set('X-Subscription-Token',key);
  }
  const response = await request(url,{headers, redirect:'error',signal:AbortSignal.timeout(5000)});
  if (!response.ok) return [];
  const data = await response.json();
  const rows = videos ? data?.items : data?.web?.results;
  if (!Array.isArray(rows)) return [];
  const matches:{label:string;href:string}[]=[];
  for (const row of rows) {
    const label = videos ? row?.snippet?.title : row?.title;
    if (typeof label !== 'string') continue;
    const id = row?.id?.videoId;
    const href = videos ? (typeof id==='string' && /^[\w-]{11}$/.test(id) ? 'https://youtu.be/'+id : undefined)
      : (typeof row?.url==='string' && row.url.includes('-drum-tab-s') ? scoreUrl(row.url) : undefined);
    if (href) matches.push({label:label.split(' | Songsterr')[0].slice(0,180),href});
  }
  return matches.slice(0,4);
}

export const songSearch: Connect.NextHandleFunction = async (req,res,next) => {
  if (req.url?.split('?')[0] !== '/drum-vrm/song-search') return next();
  const params = new URL(req.url,'http://localhost').searchParams;
  const query = params.get('q')?.trim();
  const videos = params.get('to')==='youtube';
  const key = videos ? process.env.YOUTUBE_DATA_API_KEY : process.env.BRAVE_SEARCH_API_KEY;
  if (req.method!=='GET' || req.headers['sec-fetch-site']!=='same-origin' || req.headers['x-studio-search']!=='1'
    || !key || !query || query.length>180 || (!videos && params.get('to')!=='songsterr')) {
    res.writeHead(400).end();
    return;
  }
  const results = await searchSongs(query,videos,key).catch(()=>[]);
  res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(results));
};

export function songSearchPlugin():Plugin {
  return {
    name:'studio-song-search',
    configureServer(server) { server.middlewares.use(songSearch); },
    configurePreviewServer(server) { server.middlewares.use(songSearch); },
  };
}
