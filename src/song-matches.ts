import { scoreUrl, videoId, videoTitle } from './landing-links.ts';

export type SongLink = {artist:string; title:string; video:string; score:string; recording?:string};

// Public listening and drum-tab bookmarks. No scores, audio or timing data.
// These pair recordings by title, not by a claim about the player's selected video.
const bookmarks: SongLink[] = [
  ['Metallica','Enter Sandman','CD-E-LDc384','metallica-enter-sandman-drum-tab-s19'],
  ['Metallica','Enter Sandman (Official)','CD-E-LDc384','metallica-enter-sandman-official-drum-tab-s3787442'],
  ['Metallica','Enter Sandman','CHIWNDAwTqQ','metallica-enter-sandman-drum-tab-s19','Metallica - Topic'],
  ['AC/DC','Back In Black','pAgnJDJN4VA','ac-dc-back-in-black-drum-tab-s1024'],
  ['Number Girl','Young Girl Seventeen Sexually Knowing','13E6FwNDptg','number-girl-young-girl-seventeen-sexually-knowing-drum-tab-s490508'],
  ['Green Day','Basket Case','NUTGr5t3MoY','green-day-basket-case-drum-tab-s1401'],
  ['Nirvana','Smells Like Teen Spirit','hTWKbfoikeg','nirvana-smells-like-teen-spirit-drum-tab-s269'],
].map(([artist,title,video,slug,recording]) => ({artist,title,video,recording,score:'https://www.songsterr.com/a/wsa/'+slug}));

const key = (s:string) => s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
const scoreId = (score:string) => /-s(\d+)(?:t\d+)?\/?$/.exec(score)?.[1];
// The first bookmark is the studio recording selected for link playback.
// Keep all alternatives available in the recommendation UI.
export function studioRecording(score:string) {
  return bookmarks.find(item=>scoreId(item.score)===scoreId(score) && !item.recording)?.video;
}
export function matchingVideo(score:string, artist='', title='') {
  const direct = studioRecording(score);
  if (direct) return direct;
  const query = [artist,title].filter(Boolean).join(' – ');
  if (!query) return;
  const videos = new Set(matchingLinks(query).filter(item=>!item.recording).map(item=>item.video));
  if (videos.size === 1) return [...videos][0];
}
export const songName = (song: Pick<SongLink,'artist'|'title'>) => [song.artist,song.title].filter(Boolean).join(' – ');

export function cleanSong(value:string) {
  return value.replace(/[[(](?:official|[48]k|hd|lyrics?|remaster(?:ed)?|music video|audio|m\/?v)\b[^\])]*[\])]/gi,' ')
    .replace(/\s+(?:official (?:music )?video|official audio|lyrics?)$/i,'')
    .replace(/:\s+|\s+[-–—]\s+/g,' – ').replace(/\s+/g,' ').trim().slice(0,180);
}

export function scoreName(input:string) {
  const score = scoreUrl(input);
  if (!score) return '';
  const known = bookmarks.find(song => scoreId(song.score) === scoreId(score));
  if (known) return songName(known);
  try {
    const slug = decodeURIComponent(score.split('/')[5] ?? '');
    return slug.replace(/-(?:(?:drum|bass|guitar|chords|solo|ukulele)-)?(?:tab|chords)-s\d+(?:t\d+)?$/i,'')
      .replace(/[-_]+/g,' ').replace(/[^\p{L}\p{N} .&'’]/gu,'').trim().slice(0,180);
  } catch { return ''; }
}

export function matchingLinks(query:string, extra:SongLink[] = []) {
  const wanted = key(cleanSong(query));
  if (!wanted) return [];
  return [...extra,...bookmarks].filter(song => {
    const title = key(cleanSong(song.title)), artist = key(song.artist);
    return wanted === artist + title || wanted === title + artist || wanted === title;
  });
}

export async function titleForVideo(id:string, signal:AbortSignal) {
  const known = bookmarks.find(song => song.video === id);
  const title = await videoTitle(id, signal).catch(() => '');
  return cleanSong(title) || (known ? songName(known) : '');
}

export function videoSearch(query:string) {
  const link = new URL('https://www.youtube.com/results');
  link.searchParams.set('search_query',query.replace(/ – /g,' ')+' official audio');
  return link.href;
}

// TheAudioDB's shared development key is for local tests. Limit the number
// of artist boundaries tried for a slug without a separator.
export async function musicVideo(query:string, score:string, signal:AbortSignal):Promise<SongLink|undefined> {
  const words = query.split(/\s+/);
  const splits = query.includes(' – ') ? [query.split(' – ',2)]
    : [1,2,3].filter(i=>i<words.length).map(i=>[words.slice(0,i).join(' '),words.slice(i).join(' ')]);
  for (const [artist,title] of splits) {
    const url = new URL('https://www.theaudiodb.com/api/v1/json/123/searchtrack.php');
    url.search = new URLSearchParams({s:artist,t:title}).toString();
    const response = await fetch(url,{credentials:'omit',redirect:'error',signal});
    if (!response.ok) break;
    const data = await response.json();
    if (!Array.isArray(data?.track)) continue;
    for (const track of data.track.slice(0,20)) {
      if (typeof track?.strMusicVid !== 'string' || typeof track.strArtist !== 'string' || typeof track.strTrack !== 'string') continue;
      if (key(artist) !== key(track.strArtist) || key(title) !== key(track.strTrack)) continue;
      const video = videoId(track.strMusicVid.replace(/^http:/,'https:'));
      if (video) return {artist:track.strArtist,title:track.strTrack,score,video};
    }
  }
}

// Pair references only when one distinct counterpart matches. Never reuse
// another recording's timing just because the titles have the same spelling.
export function pairedLink(link:string) {
  const id=videoId(link), score=scoreUrl(link);
  const choices = new Set(bookmarks.filter(item=>id ? id===item.video : score && scoreId(item.score)===scoreId(score))
    .map(item=>id ? item.score : 'https://youtu.be/'+item.video));
  if (choices.size===1) return [...choices][0];
}

export function uniqueSearchMatch(name:string, toVideo:boolean, rows:unknown) {
  if (!Array.isArray(rows)) return;
  const matches=new Set<string>();
  for (const row of rows) {
    if (typeof row?.href!=='string' || typeof row.label!=='string') continue;
    const video=videoId(row.href), score=scoreUrl(row.href);
    const label=toVideo ? cleanSong(row.label) : scoreName(row.href);
    if (!label || key(label)!==key(cleanSong(name))) continue;
    if (toVideo && video) matches.add('https://youtu.be/'+video);
    if (!toVideo && score) matches.add(score);
  }
  if (matches.size===1) return [...matches][0];
}
