import { syncKey, validatedTiming } from './sync-library';
import type { VideoSync } from './youtube-preview';

export function timingOrigin(value?: string) {
  if (!value) return;
  try {
    const url=new URL(value);
    if (url.origin===value && (url.protocol==='https:' ||
      (url.protocol==='http:' && ['localhost','127.0.0.1'].includes(url.hostname)))) return value;
  } catch { /* Invalid configuration disables sharing. */ }
}

const hex=(bytes:Uint8Array)=>Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');
export async function timingDigest(hash:string, videoId:string) {
  const pair=syncKey(hash,videoId);
  if (!pair) throw new Error('Invalid timing pair');
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(pair));
  return hex(new Uint8Array(bytes));
}

export class TimingConflict extends Error {}
export class TimingStorageError extends Error {}

export function timingClient(origin:string) {
  if (!timingOrigin(origin)) throw new Error('Invalid timing origin');
  const ownerKey=(hash:string,id:string)=>'timing-owner:'+origin+':'+syncKey(hash,id);
  const tokenFor=(hash:string,id:string)=>{
    try {
      const token=localStorage.getItem(ownerKey(hash,id));
      if (token && /^[a-f0-9]{64}$/.test(token)) return token;
    } catch { /* Reading shared timing does not require writable storage. */ }
  };
  const request=async (action:'lookup'|'share'|'remove',body:object, signal?:AbortSignal)=>{
    const timeout=AbortSignal.timeout(5000);
    const res=await fetch(origin+'/v1/'+action,{
      method:'POST',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',
      headers:{'Content-Type':'application/json'},body:JSON.stringify(body),
      signal:signal ? AbortSignal.any([signal,timeout]) : timeout,
    });
    if (res.status===409) throw new TimingConflict();
    if (!res.ok || Number(res.headers.get('Content-Length'))>8192) throw new Error('Timing request failed');
    const raw=await res.text();
    if (raw.length>8192) throw new Error('Unexpected response');
    return JSON.parse(raw);
  };
  return {
    owns:(hash:string,id:string)=>!!tokenFor(hash,id),
    async lookup(hash:string,id:string,duration:number,signal:AbortSignal) {
      const key=await timingDigest(hash,id);
      const {points}=await request('lookup',{key},signal);
      if (points===null) return;
      const result=validatedTiming(id,points,duration);
      if (!result) throw new Error('Invalid shared timing');
      return result;
    },
    async share(hash:string,sync:VideoSync,duration:number) {
      const id=sync.videoId;
      const points=validatedTiming(id,sync.points,duration)?.points;
      if (!points) throw new Error('Invalid anchors');
      const key=await timingDigest(hash,id);
      let token=tokenFor(hash,id);
      // Keep the removal capability before sending, even if the response is lost.
      if (!token) {
        token=hex(crypto.getRandomValues(new Uint8Array(32)));
        try { localStorage.setItem(ownerKey(hash,id),token); }
        catch { throw new TimingStorageError(); }
      }
      try {
        const result=await request('share',{key,token,points});
        if (result?.ok!==true) throw new Error('Timing not saved');
      } catch (error) {
        if (error instanceof TimingConflict) localStorage.removeItem(ownerKey(hash,id));
        throw error;
      }
    },
    async remove(hash:string,id:string) {
      const key=await timingDigest(hash,id);
      const token=tokenFor(hash,id);
      if (!token) throw new TimingStorageError();
      const result=await request('remove',{key,token});
      if (result?.ok!==true) throw new Error('Timing not removed');
      localStorage.removeItem(ownerKey(hash,id));
    },
  };
}
