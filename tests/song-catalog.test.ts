import { createHash } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { afterEach, expect, it, vi } from 'vitest';
import { allowCatalogRead, allowLocalCharacterRequest } from '../scripts/local-character-library';
import { loadCatalog, loadCatalogMidi, loadCatalogMotion, matchSong, parseCatalog } from '../src/song-catalog';

const midi = 'MThd-test';
const sample = {
  id:'demo-1', title:'Example', videoId:'Abc123-4567', scoreId:'12',
  midiSha256:createHash('sha256').update(midi).digest('hex'),
  points:[{midi:1, video:2},{midi:10,video:11}],
};
const songs = parseCatalog([sample]);
afterEach(()=>vi.unstubAllGlobals());

it('resolves only the exact video or score, including a specific drum track',()=>{
  expect(matchSong(songs,'https://music.youtube.com/watch?v=Abc123-4567&t=1')).toEqual(sample);
  expect(matchSong(songs,'https://songsterr.com/a/wsa/example-tab-s12t4/?x=y')).toEqual(sample);
  expect(matchSong(songs,'https://songsterr.com/a/wsa/example-tab-s123')).toBeUndefined();
  expect(matchSong(songs,'https://youtu.be/Abc123-4568')).toBeUndefined();
});
it('rejects invalid or ambiguous catalog entries',()=>{
  for (const change of [{id:'../other'},{midiSha256:'abc'},{scoreId:12},{videoId:''},{points:[...sample.points].reverse()}])
    expect(parseCatalog([{...sample,...change}])).toEqual([]);
  const other = {...sample,id:'two',videoId:'Abc123-4568',scoreId:'23'};
  expect(parseCatalog([sample,other])).toHaveLength(2);
  for (const key of ['id','scoreId','videoId'] as const)
    expect(parseCatalog([sample,{...other,[key]:sample[key]}])).toEqual([]);
});
it('keeps manual imports available when the index is missing or an HTML fallback',async()=>{
  vi.stubGlobal('fetch',vi.fn().mockResolvedValueOnce(new Response(null,{status:404})).mockResolvedValueOnce(new Response('<html>')));
  expect(await loadCatalog()).toEqual([]);
  expect(await loadCatalog()).toEqual([]);
});
it('checks the actual MIDI and never enables conversion on a public host',async()=>{
  vi.stubGlobal('location',{hostname:'example.com'});
  const fetch = vi.fn(()=>Promise.resolve(new Response(midi,{headers:{'X-Drum-Preview':'1'}})));
  vi.stubGlobal('fetch',fetch);
  const signal = new AbortController().signal;
  expect((await loadCatalogMidi(songs[0],signal)).localAudio).toBe(false);
  expect(fetch).toHaveBeenCalledWith(expect.stringMatching(/songs\/demo-1\.mid$/),expect.objectContaining({mode:'same-origin',cache:'no-store'}));
  vi.stubGlobal('location',{hostname:'localhost'});
  expect((await loadCatalogMidi(songs[0],signal)).localAudio).toBe(true);
  await expect(loadCatalogMidi({...songs[0],midiSha256:'a'.repeat(64)},signal)).rejects.toThrow('MIDI mismatch');
});
it('keeps private preview reads separate from the local POST routes',()=>{
  const req = {method:'GET',socket:{localAddress:'127.0.0.1',remoteAddress:'127.0.0.1',localPort:5502},
    headers:{host:'localhost:5502','sec-fetch-site':'same-origin','x-drum-catalog':'1'}} as unknown as IncomingMessage;
  expect(allowCatalogRead(req)).toBe(true);
  expect(allowLocalCharacterRequest(req)).toBe(false);
  for (const change of [{host:'example.com:5502'},{'sec-fetch-site':'cross-site'},{'x-drum-catalog':undefined}])
    expect(allowCatalogRead({...req,headers:{...req.headers,...change}} as IncomingMessage)).toBe(false);
});

it('uses optional motion only for matching engine, file digest and MIDI',async()=>{
  const demo = {prepared:'{}',midiHash:'test',settings:'[]'};
  const cache = JSON.stringify({...demo,wasm:'current',midiSha256:sample.midiSha256});
  const song = {...songs[0],motionSha256:createHash('sha256').update(cache).digest('hex')};
  vi.stubGlobal('fetch',vi.fn(async()=>new Response(cache)));
  const signal = new AbortController().signal;
  const current = async()=>'current';
  expect(await loadCatalogMotion(song,signal,current)).toEqual(demo);
  expect(await loadCatalogMotion(song,signal,async()=>'other')).toBeUndefined();
  expect(await loadCatalogMotion({...song,midiSha256:'f'.repeat(64)},signal,current)).toBeUndefined();
  expect(await loadCatalogMotion({...song,motionSha256:'0'.repeat(64)},signal,current)).toBeUndefined();
});
