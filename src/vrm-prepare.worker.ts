import { unpackVRM, type Entry } from './vrm-archive';
import { compactVRM, MAX_VRM_BYTES } from './vrm-compact';

self.onmessage=async ({data}:{data:{file:File;entry?:Entry}})=>{
  let phase=data.entry?'archive':'compact';
  try {
    let bytes=data.entry ? await unpackVRM(data.file,data.entry) : await data.file.arrayBuffer();
    phase='compact';
    if (bytes.byteLength>MAX_VRM_BYTES) bytes=compactVRM(bytes);
    self.postMessage({bytes},{transfer:[bytes]});
  } catch {
    self.postMessage({error:phase});
  }
};
