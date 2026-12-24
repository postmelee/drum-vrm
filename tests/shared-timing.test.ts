import { afterEach, expect, it, vi } from 'vitest';
import { once } from 'node:events';
import { timingServer } from '../scripts/sync-server';
import { timingClient, timingDigest, timingOrigin, TimingConflict, TimingStorageError } from '../src/shared-timing';

const studio='https://studio.example';
const hash='a'.repeat(64), id='a-b_1234567', token='b'.repeat(64);
const points=[{midi:1,video:3},{midi:5,video:7},{midi:8,video:9}];
let server: ReturnType<typeof timingServer>;

async function start() {
  server=timingServer(':memory:',studio);
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const addr=server.address();
  if (!addr || typeof addr==='string') throw Error('Cannot listen');
  return 'http://127.0.0.1:'+addr.port;
}
afterEach(async()=>{
  vi.unstubAllGlobals();
  if (server?.listening) {
    server.close();
    await once(server,'close');
  }
});

it('checks the origin, limits input and accepts only bounded timing metadata',async()=>{
  const origin=await start();
  const key=await timingDigest(hash,id);
  const post=(data:object,from=studio)=>fetch(origin+'/v1/share',{method:'POST',headers:{'Content-Type':'application/json',Origin:from},body:JSON.stringify(data)});
  expect((await post({key,token,points},'https://elsewhere.example')).status).toBe(403);
  expect((await post({key,token,points,name:'x'.repeat(8192)})).status).toBe(413);
  for (const value of [{key,token,points,filename:'test'},{key,token,points:[null,null]},
    {key,token,points:[...points,{midi:8,video:12}]},{key,token,points:[...points,{midi:11,video:12,tag:'extra'}]},
    {key,token,points:[...points,{midi:421,video:422}]},{key:'bad',token,points}]) {
    expect((await post(value)).status).toBe(400);
  }
  expect((await post({key,token,points})).status).toBe(200);
  for (let i=0;i<4;i++) await post({key,token,points});
  expect((await post({key,token,points})).status).toBe(429);
});

it('shares across two browser stores without revealing the MIDI hash or video ID and protects ownership',async()=>{
  const origin=await start();
  const call=fetch;
  const sent:string[]=[];
  vi.stubGlobal('fetch',(url:string,opts:RequestInit)=>{
    sent.push(String(opts.body));
    return call(url,{...opts,headers:{...opts.headers,Origin:studio}});
  });
  const store=()=>{
    const map=new Map<string,string>();
    return {getItem:(k:string)=>map.get(k),setItem:(k:string,v:string)=>map.set(k,v),removeItem:(k:string)=>map.delete(k)};
  };
  const a=store(), b=store();
  vi.stubGlobal('localStorage',a);
  const client=timingClient(origin);
  const read=(h=hash,v=id)=>client.lookup(h,v,20,new AbortController().signal);
  expect(await read()).toBeUndefined();
  const sync={videoId:id,points:points as import('../src/two-point-sync').SyncPoints,tempoPercent:100,offsetSeconds:0};
  await client.share(hash,sync,20);
  expect(client.owns(hash,id)).toBe(true);
  vi.stubGlobal('localStorage',b);
  expect(client.owns(hash,id)).toBe(false);
  expect((await read())?.points).toEqual(points);
  expect(await read(hash,'a-b_1234568')).toBeUndefined();
  expect(await read('c'.repeat(64))).toBeUndefined();
  expect(JSON.parse(sent[2])).toEqual({key:await timingDigest(hash,id)});
  expect(sent.join()).not.toContain(hash);
  expect(sent.join()).not.toContain(id);
  await expect(client.share(hash,sync,20)).rejects.toBeInstanceOf(TimingConflict);
  await expect(client.remove(hash,id)).rejects.toBeInstanceOf(TimingStorageError);
  vi.stubGlobal('localStorage',a);
  const edited=structuredClone(sync);
  edited.points[1].video=6;
  await client.share(hash,edited,20);
  expect((await read())?.points).toEqual(edited.points);
  await client.remove(hash,id);
  expect(await read()).toBeUndefined();
  expect(client.owns(hash,id)).toBe(false);
});

it('rejects unsafe endpoint settings and out-of-plan data returned by the server',async()=>{
  for (const origin of ['http://api.example','https://user@api.example','https://example.org/?x','null','']) {
    expect(timingOrigin(origin)).toBeUndefined();
  }
  const api=timingClient('https://sync.example');
  vi.stubGlobal('fetch',async()=>Response.json({points}));
  await expect(api.lookup(hash,id,5,new AbortController().signal)).rejects.toThrow('Invalid shared timing');
});
