import { MAX_VRM_INPUT } from './vrm-compact';

export interface Entry {
  name:string; webkitRelativePath:string; method:number; crc:number;
  offset:number; packed:number; size:number; limit:number;
}
function valid(ok:unknown):asserts ok {
  if (!ok) throw new Error('archive');
}
const read=async (zip:Blob,offset:number,length:number)=>new DataView(await zip.slice(offset,offset+length).arrayBuffer());
const decoder=new TextDecoder();

// A conventional single-volume ZIP. Never read other members or extract paths to disk.
export async function listVRMs(zip:Blob):Promise<Entry[]> {
  valid(zip.size<=1024**3);
  const start=Math.max(0,zip.size-65557);
  const tail=await read(zip,start,zip.size-start);
  let pos=tail.byteLength-22;
  while (pos>=0 && !(tail.getUint32(pos,true)===0x06054b50 && pos+22+tail.getUint16(pos+20,true)===tail.byteLength)) pos--;
  valid(pos>=0 && tail.getUint32(pos+4,true)===0);
  const count=tail.getUint16(pos+10,true), length=tail.getUint32(pos+12,true), limit=tail.getUint32(pos+16,true);
  valid(count<=4096 && tail.getUint16(pos+8,true)===count && length<=4*1024**2 && limit+length===start+pos);
  const dir=await read(zip,limit,length);
  const results:Entry[]=[];
  let at=0;
  for (let i=0;i<count;i++) {
    const u16=(n:number)=>dir.getUint16(at+n,true), u32=(n:number)=>dir.getUint32(at+n,true);
    valid(at+46<=length && u32(0)===0x02014b50);
    const next=at+46+u16(28)+u16(30)+u16(32);
    valid(next<=length);
    const path=decoder.decode(new Uint8Array(dir.buffer,at+46,u16(28))).replaceAll('\\','/');
    const name=path.split('/').pop()!;
    if (/\.vrm$/i.test(name) && !name.startsWith('._') && !path.split('/').includes('__MACOSX')) {
      valid(!/^(\/|[a-z]:)/i.test(path) && !path.split('/').includes('..') && !path.includes('\0'));
      valid(!(u16(8)&1) && [0,8].includes(u16(10)) && u16(34)===0);
      results.push({name,webkitRelativePath:path,method:u16(10),crc:u32(16),packed:u32(20),size:u32(24),offset:u32(42),limit});
    }
    at=next;
  }
  valid(at===length);
  return results;
}

const crcTable=Uint32Array.from({length:256},(_,x)=>{
  for(let i=0;i<8;i++) x=(x>>>1)^((x&1)?0xedb88320:0);
  return x;
});

export async function unpackVRM(zip:Blob,entry:Entry):Promise<ArrayBuffer> {
  const {size,packed,offset,method,limit}=entry;
  valid(size>0 && size<=MAX_VRM_INPUT && packed<=MAX_VRM_INPUT && offset+30<=limit);
  const header=await read(zip,offset,30);
  valid(header.getUint32(0,true)===0x04034b50 && !(header.getUint16(6,true)&1) && header.getUint16(8,true)===method);
  const names=header.getUint16(26,true);
  const start=offset+30+names+header.getUint16(28,true);
  valid(start+packed<=limit && (method===8 || packed===size));
  valid(decoder.decode(await zip.slice(offset+30,offset+30+names).arrayBuffer()).replaceAll('\\','/')===entry.webkitRelativePath);
  const stream=zip.slice(start,start+packed).stream();
  const reader=(method===8 ? stream.pipeThrough(new DecompressionStream('deflate-raw')) : stream).getReader();
  const bytes=new Uint8Array(size);
  let used=0, crc=-1;
  try {
    for (;;) {
      const {value,done}=await reader.read();
      if (done) break;
      valid(used+value.length<=size);
      bytes.set(value,used);
      used+=value.length;
      for (let i=0;i<value.length;i++) crc=(crc>>>8)^crcTable[(crc^value[i])&255];
    }
  } finally { await reader.cancel(); }
  valid(used===size && (~crc>>>0)===entry.crc);
  return bytes.buffer;
}
