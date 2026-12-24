import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { initSync, inspect_midi, plan_midi } from '../src/wasm/drum_engine';
import { automaticImportSelection } from '../src/automatic-mapping';
import { pairedLink, studioRecording, uniqueSearchMatch } from '../src/song-matches';
import { bookmarkSong, resolveLinks, liveSong } from '../src/live-song';
import { attackPlanes, estimateDrums } from '../src/drum-estimate';
import { recordingOnsets, ANALYSIS_RATE, ONSET_RATE } from '../src/recording-sync';
import { makeDemo } from '../src/demo';
import { loadCatalog } from '../src/song-catalog';

beforeAll(()=>initSync({module:readFileSync(new URL('../src/wasm/drum_engine_bg.wasm',import.meta.url))}));
afterEach(()=>vi.unstubAllGlobals());
const signal=new AbortController().signal;
const video='https://youtu.be/a_bcd123456';
const score='https://www.songsterr.com/a/wsa/example-artist-one-song-drum-tab-s876543';
const tab='https://www.songsterr.com/a/wsa/number-girl-young-girl-seventeen-sexually-knowing-drum-tab-s490508';

it('selects the reviewed recording in MCP mode without changing ambiguous search matches',()=>{
  const metallica='https://www.songsterr.com/a/wsa/metallica-enter-sandman-tab-s19';
  expect(pairedLink(metallica)).toBeUndefined();
  expect(studioRecording(metallica)).toBe('CD-E-LDc384');
  expect(studioRecording(tab+'t3')).toBe('13E6FwNDptg');
  expect(studioRecording(score)).toBeUndefined();
});

it('matches both directions, ignores playlist options and honors an explicit second link',async()=>{
  expect(pairedLink(tab+'t4')).toBe('https://youtu.be/13E6FwNDptg');
  expect(pairedLink('https://www.youtube.com/watch?v=13E6FwNDptg&list=RD13E6FwNDptg&start_radio=1')).toBe(tab);
  expect(pairedLink('https://youtu.be/CD-E-LDc384')).toBeUndefined();
  expect(await resolveLinks(tab,video,signal)).toMatchObject({score:tab,video:'a_bcd123456'});
  expect(await resolveLinks(video,score,signal)).toMatchObject({score,video:'a_bcd123456'});
});

it('uses only one exact, validated title match from search',()=>{
  const label='Example Artist – One Song';
  expect(uniqueSearchMatch(label,false,[{label,href:score}])).toBe(score);
  expect(uniqueSearchMatch(label,true,[{label,href:video}])).toBe(video);
  expect(uniqueSearchMatch(label,true,[{label,href:video},{label,href:video+'a'}])).toBe(video);
  expect(uniqueSearchMatch(label,true,[{label,href:video},{label,href:'https://youtu.be/a_bcd123457'}])).toBeUndefined();
  expect(uniqueSearchMatch(label,true,[{label:label+' live',href:video}])).toBeUndefined();
});

function rhythm() {
  const samples=new Float32Array(22*ANALYSIS_RATE);
  for (let i=0;i<40;i++) {
    const start=(i+1)*ANALYSIS_RATE/2;
    for(let j=0;j<1200;j++) samples[start+j]=Math.sin(j*2*Math.PI*96/ANALYSIS_RATE)*Math.exp(-j/350);
  }
  return samples;
}

it('preserves the sync feature plane and original attack times in a playable MIDI',()=>{
  const samples=rhythm();
  const bands=attackPlanes(recordingOnsets(samples,true));
  expect(bands.peaks).toEqual(recordingOnsets(samples));
  const midi=estimateDrums(bands)!;
  const selection=automaticImportSelection(JSON.parse(inspect_midi(midi)));
  const plan=JSON.parse(plan_midi(midi,JSON.stringify(selection)));
  expect(plan.hits.length).toBeGreaterThanOrEqual(40);
  expect(Math.abs(plan.hits[0].time-.5)).toBeLessThan(.015);
  expect(Math.abs(plan.hits.at(-1).time-20)).toBeLessThan(.015);
});

it('does not invent notes for silence, malformed features or overlong recordings',()=>{
  expect(()=>attackPlanes(new Float32Array(15))).toThrow();
  expect(()=>attackPlanes(new Float32Array(421*4*ONSET_RATE))).toThrow();
  expect(()=>attackPlanes(new Float32Array(15*4*ONSET_RATE).fill(NaN))).toThrow();
  for (const seconds of [16,420]) expect(estimateDrums(attackPlanes(new Float32Array(seconds*4*ONSET_RATE)))).toBeUndefined();
});

const features=()=>new Response(recordingOnsets(rhythm(),true).buffer as ArrayBuffer,
  {headers:{'Content-Type':'application/x-drum-attacks'}});
it('prioritizes actual MIDI over an estimated part, even without a catalog entry',async()=>{
  const midi=makeDemo(12);
  vi.stubGlobal('fetch',vi.fn(async(url:string)=>url.endsWith('__songsterr')
    ? new Response(midi.buffer as ArrayBuffer,{headers:{'Content-Type':'audio/midi'}}) : features()));
  const result=await liveSong(score,video,signal);
  expect(result.midi).toEqual(midi);
  expect(result.estimated).toBe(false);
  expect(result.features?.peaks).toHaveLength(22*ONSET_RATE);
});

it('estimates from an unlisted video with no score provider and reports a denied score separately',async()=>{
  const fetch=vi.fn(async(url:string)=>url.endsWith('__songsterr') ? new Response('blocked',{status:422})
    : url.includes('oembed') ? Response.json({title:'Example Artist - One Song'}) : features());
  vi.stubGlobal('fetch',fetch);
  for (const other of [undefined,score]) {
    const song=await liveSong(video,other,signal);
    expect(song.estimated).toBe(true);
    expect(song.filename).toContain('[Estimated drums]');
    expect(song.midi).toBeDefined();
    if (other) expect(song.error.message).toBe('blocked');
  }
  await expect(liveSong(score,video,AbortSignal.abort())).rejects.toThrow();
});

it('enables on-demand analysis only with the local capability header on loopback',async()=>{
  const enable=vi.fn();
  vi.stubGlobal('fetch',vi.fn(async()=>Response.json([],{headers:{'X-Drum-Live':'1'}})));
  vi.stubGlobal('location',{hostname:'example.com'});
  await loadCatalog(enable);
  expect(enable).not.toHaveBeenCalled();
  vi.stubGlobal('location',{hostname:'localhost'});
  await loadCatalog(enable);
  expect(enable).toHaveBeenCalledOnce();
});

it('keeps converted drums on preview failure and respects a different video',async()=>{
  const file=new File([makeDemo(12).buffer as ArrayBuffer],'study.mid');
  const fetcher=vi.fn(async()=>new Response(null,{status:403}));
  vi.stubGlobal('fetch',fetcher);
  const link='https://www.songsterr.com/a/wsa/metallica-enter-sandman-drum-tab-s19t8';
  const part={file,warnings:0};
  const result=await bookmarkSong(link,undefined,signal,part);
  expect(result.video).toBe('CD-E-LDc384');
  expect(result.recording).toBeUndefined();
  expect(result.midi).toEqual(new Uint8Array(await file.arrayBuffer()));
  expect((await bookmarkSong(tab,video,signal,part)).video).toBe('a_bcd123456');
  expect((await bookmarkSong(score,undefined,signal,part)).video).toBeUndefined();
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it('looks up an unlisted bookmark by its original credits and retains MIDI on ambiguity',async()=>{
  const drums={file:new File([makeDemo(12).buffer as ArrayBuffer],'study.mid'),
    artist:'Artist',title:'미등록 곡',warnings:0};
  const request=vi.fn(async (_url:string,_init:RequestInit)=>new Response(null,{status:204}));
  vi.stubGlobal('fetch',request);
  const result=await bookmarkSong(score,undefined,signal,drums);
  expect(result.video).toBeUndefined();
  expect(result.midi).toEqual(new Uint8Array(await drums.file.arrayBuffer()));
  expect(request.mock.calls[0][0]).toMatch(/__bookmark\/search$/);
  const headers=new Headers(request.mock.calls[0][1].headers);
  expect(decodeURIComponent(headers.get('X-Song-Name')!)).toBe('Artist – 미등록 곡');
  expect(headers.get('X-Songsterr-Tab')).toBe(score);
  request.mockResolvedValueOnce(new Response('a_bcd123456'));
  expect((await bookmarkSong(score,undefined,signal,drums)).video).toBe('a_bcd123456');
  expect(request).toHaveBeenCalledTimes(3);
  expect((await bookmarkSong(score,video,signal,drums)).video).toBe('a_bcd123456');
  expect(request).toHaveBeenCalledTimes(3);
});
