import { createHash, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { hex, record, validPoints } from './sync-validation.ts';

// Single process, persistent SQLite volume, TLS terminated by the operator.
// The reverse proxy must replace (not append to) X-Real-IP when explicitly trusted.
export function timingServer(database:string, origin:string, proxy=false) {
  const site = new URL(origin);
  if (site.origin!==origin || !(site.protocol==='https:' ||
      (site.protocol==='http:' && ['localhost','127.0.0.1'].includes(site.hostname)))) {
    throw new Error('Set SYNC_ORIGIN to the exact HTTPS studio origin, or loopback for development.');
  }
  mkdirSync(dirname(database),{recursive:true});
  const db = new DatabaseSync(database);
  db.exec(`CREATE TABLE IF NOT EXISTS timing (
    id TEXT PRIMARY KEY, points TEXT NOT NULL, owner BLOB NOT NULL
  ) STRICT`);
  const read=db.prepare('SELECT points FROM timing WHERE id=?');
  const owner=db.prepare('SELECT owner FROM timing WHERE id=?');
  const put=db.prepare('INSERT OR REPLACE INTO timing(id,points,owner) VALUES (?,?,?)');
  const del=db.prepare('DELETE FROM timing WHERE id=?');
  const count=db.prepare('SELECT count(*) AS n FROM timing');
  const quotas=new Map<string,{reads:number;writes:number}>();
  let minute=Math.floor(Date.now()/60000);
  const server=createServer({requestTimeout:10000,headersTimeout:8000},async (req,res)=>{
    const reply=(code:number,body:object={})=>{
      res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store'});
      res.end(JSON.stringify(body));
    };
    if (req.headers.origin!==origin) return reply(403);
    res.setHeader('Access-Control-Allow-Origin',origin);
    res.setHeader('Vary','Origin');
    if (!['/v1/lookup','/v1/share','/v1/remove'].includes(req.url??'')) return reply(404);
    if (req.method==='OPTIONS') {
      res.writeHead(204,{'Access-Control-Allow-Methods':'POST','Access-Control-Allow-Headers':'Content-Type',
        'Access-Control-Max-Age':'600'}).end();
      return;
    }
    if (req.method!=='POST') return reply(405);
    if (req.headers['content-type']!=='application/json') return reply(415);
    const next=Math.floor(Date.now()/60000);
    if (next!==minute) { minute=next; quotas.clear(); }
    const address=proxy ? req.headers['x-real-ip'] : req.socket.remoteAddress;
    if (typeof address!=='string'||!address||address.length>64) return reply(403);
    const writing=req.url!=='/v1/lookup';
    const quota=quotas.get(address)??{reads:0,writes:0};
    if (!quotas.has(address) && quotas.size>=10000) return reply(429);
    quotas.set(address,quota);
    if (writing ? ++quota.writes>12 : ++quota.reads>120) return reply(429);
    let input:unknown;
    try {
      if (Number(req.headers['content-length'])>8192) return reply(413);
      let bytes=0;
      const chunks:Buffer[]=[];
      for await (const chunk of req) {
        bytes+=chunk.length;
        if (bytes>8192) return reply(413);
        chunks.push(chunk);
      }
      input=JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch { return reply(400); }
    if (!record(input)||!hex(input.key)) return reply(400);
    const key=input.key;
    const fields=Object.keys(input).length;
    try {
      if (!writing) {
        if (fields!==1) return reply(400);
        const row=read.get(key);
        return reply(200,{points:row ? JSON.parse(String(row.points)) : null});
      }
      const remove=req.url==='/v1/remove';
      if (!hex(input.token) || (remove ? fields!==2 : fields!==3 || !validPoints(input.points))) return reply(400);
      const digest=createHash('sha256').update(input.token).digest();
      const current=owner.get(key);
      if (current && !timingSafeEqual(current.owner as Uint8Array,digest)) return reply(409);
      if (remove) del.run(key);
      else {
        if (!current && Number(count.get()!.n)>=50000) return reply(507);
        put.run(key,JSON.stringify(input.points),digest);
      }
      return reply(200,{ok:true});
    } catch { return reply(500); }
  });
  server.once('close',()=>db.close());
  return server;
}

if (import.meta.main) {
  const origin=process.env.SYNC_ORIGIN ?? 'http://localhost:5173';
  const port=Number(process.env.SYNC_PORT ?? 5420);
  const server=timingServer(process.env.SYNC_DB ?? '.local/sync/timing.sqlite',origin,process.env.SYNC_TRUST_PROXY==='1');
  server.listen(port,'127.0.0.1',()=>console.log('Timing API listening on loopback port',port,'for',origin));
}
