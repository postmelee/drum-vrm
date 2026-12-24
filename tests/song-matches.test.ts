import { afterEach, expect, it, vi } from 'vitest';
import { cleanSong, matchingLinks, musicVideo, scoreName, titleForVideo } from '../src/song-matches';
import { searchSongs } from '../scripts/song-search';
import { fitVideo } from '../src/two-point-sync';
import { toOutput, toVideo } from '../src/youtube-preview';

afterEach(()=>vi.unstubAllGlobals());

it('matches official title variants, performer names, drum-track URLs and other artists',()=>{
  expect(cleanSong('Artist: Title (Official Music Video)')).toBe('Artist – Title');
  expect(matchingLinks('Metallica: Enter Sandman (Official Music Video)')[0].score).toMatch(/drum-tab-s19$/);
  expect(matchingLinks(scoreName('https://www.songsterr.com/a/wsa/metallica-enter-sandman-tab-s19t5?x=1'))[0].video).toBe('CD-E-LDc384');
  expect(matchingLinks('Metallica – Enter Sandman').some(item=>item.recording==='Metallica - Topic')).toBe(true);
  expect(matchingLinks('green day - Basket Case [Official Music Video] (4K Upgrade)')[0].score).toMatch(/s1401$/);
  expect(matchingLinks('AC/DC - Back in Black (Official 4K Video)')[0].video).toBe('pAgnJDJN4VA');
  expect(matchingLinks('Another artist – Enter Sandman')).toHaveLength(0);
  expect(scoreName('https://www.songsterr.com/a/wsa/artist-song-title-drum-tab-s456t4')).toBe('artist song title');
  expect(scoreName('https://www.songsterr.com/a/wsa/%XX-tab-s456t4')).toBe('');
});

it('finds a new pair from metadata and discards non-YouTube URLs and mismatches',async()=>{
  const signal = new AbortController().signal;
  vi.stubGlobal('fetch',vi.fn()
    .mockResolvedValueOnce(Response.json({title:'My Song',author_name:'Artist - Topic'}))
    .mockResolvedValueOnce(Response.json({track:[
      {strTrack:'Other',strArtist:'Artist',strMusicVid:'https://youtu.be/Ab_cd-12345'},
      {strTrack:'My Song',strArtist:'Artist',strMusicVid:'https://bad.example/watch?v=Ab_cd-12345'},
      {strTrack:'My Song',strArtist:'Artist',strMusicVid:'http://www.youtube.com/watch?v=12-3456_789&si=test'},
    ]})));
  const name=await titleForVideo('12-3456_789',signal);
  expect(name).toBe('Artist – My Song');
  const score='https://www.songsterr.com/a/wsa/artist-my-song-tab-s122';
  const match=await musicVideo(scoreName(score),score,signal);
  expect(match?.video).toBe('12-3456_789');
  expect(matchingLinks(name,[match!])[0].score).toBe(score);
});

it('restricts network search suggestions and keeps provider keys out of URLs',async()=>{
  const score='https://www.songsterr.com/a/wsa/artist-title-drum-tab-s222';
  const request:typeof fetch = async (url,init)=>{
    const u=new URL(String(url));
    expect(u.href).not.toContain('test-key');
    if(u.hostname==='www.googleapis.com'){
      expect(u.searchParams.get('videoEmbeddable')).toBe('true');
      expect(new Headers(init?.headers).get('X-Goog-Api-Key')).toBe('test-key');
      return Response.json({items:[{id:{videoId:'ab-cd_12345'},snippet:{title:'Title'}},{id:{videoId:'garbage'},snippet:{title:'Other'}}]});
    }
    expect(new Headers(init?.headers).get('X-Subscription-Token')).toBe('test-key');
    return Response.json({web:{results:[score,score.replace('www.songsterr.com','bad.example'),score.replace('drum-','')].map(url=>({url,title:'Title'}))}});
  };
  expect(await searchSongs('Artist Title',false,'test-key',request)).toEqual([{label:'Title',href:score}]);
  expect(await searchSongs('Artist Title',true,'test-key',request)).toEqual([{label:'Title',href:'https://youtu.be/ab-cd_12345'}]);
});

it('fits both anchors and interpolates in song seconds with the pre-roll applied once',()=>{
  const fit=fitVideo([{midi:10,video:12},{midi:235,video:192}]);
  expect(fit).toEqual({offsetSeconds:4,tempoPercent:125});
  if(typeof fit==='string')throw Error(fit);
  const sync={videoId:'ab-cd_12345',...fit};
  for(const [v,m] of [[12,10],[102,122.5],[192,235]]){
    expect(toOutput(v,sync,320)).toBeCloseTo(m+.5);
    expect(toVideo(m+.5,sync)).toBeCloseTo(v);
  }
  expect(fitVideo([{midi:12,video:10},{midi:22,video:20}])).toEqual({offsetSeconds:-2,tempoPercent:100});
});

it('rejects incomplete, reversed, too close, out of song and extreme points',()=>{
  const a={midi:5,video:7};
  for(const b of [{midi:NaN,video:10},{midi:50,video:NaN},{midi:8,video:4},{midi:5.5,video:8},{midi:80,video:81},{midi:10,video:25}]){
    expect(typeof fitVideo([a,b],60)).toBe('string');
  }
});
