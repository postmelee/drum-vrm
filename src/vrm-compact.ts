export const MAX_VRM_BYTES = 50 * 1024 ** 2;
export const MAX_VRM_INPUT = 256 * 1024 ** 2;

type Obj = Record<string, any>;
function check(valid: unknown): asserts valid {
  if (!valid) throw new Error('Invalid or unsupported VRM');
}
const natural = (n:number) => Number.isSafeInteger(n) && n >= 0;
const align = (n:number) => Math.ceil(n/4)*4;

// Only the mesh morph target indices and the accessor / bufferView tables move.
// Refuse layouts where an extension or animation could hold additional indices.
export function compactVRM(bytes:ArrayBuffer):ArrayBuffer {
  const src=new DataView(bytes);
  const read=(i:number)=>src.getUint32(i,true);
  const n=read(12), start=28+n;
  check(bytes.byteLength<=MAX_VRM_INPUT && read(0)===0x46546c67 && read(4)===2 && read(8)===bytes.byteLength);
  check(n<=8*1024**2 && n%4===0 && read(16)===0x4e4f534a && read(n+24)===0x004e4942 && read(n+20)===bytes.byteLength-start);
  const doc:Obj=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(new Uint8Array(bytes,20,n)));
  const allowed=new Set(['VRM','VRMC_vrm','VRMC_springBone','VRMC_materials_mtoon','VRMC_node_constraint',
    'KHR_materials_unlit','KHR_texture_transform','KHR_materials_emissive_strength','KHR_mesh_quantization']);
  check(doc.asset.version==='2.0' && !doc.animations?.length && doc.buffers.length===1);
  check([...(doc.extensionsUsed??[]),...(doc.extensionsRequired??[])].every(key=>allowed.has(key)));
  const buffer=doc.buffers[0], ext=doc.extensions;
  check(!('uri' in buffer) && natural(buffer.byteLength) && align(buffer.byteLength)===bytes.byteLength-start);
  check(ext.VRM || ext.VRMC_vrm);
  const meshes:Obj[]=doc.meshes;
  const groups=meshes.map(mesh=>({
    count:mesh.primitives[0].targets?.length??0, keep:new Set<number>(), binds:[] as Obj[], nodes:[] as Obj[],
  }));
  function bind(mesh:number,b:Obj) {
    check(natural(mesh) && natural(b.index) && b.index<groups[mesh].count);
    groups[mesh].keep.add(b.index);
    groups[mesh].binds.push(b);
  }
  for (const group of ext.VRM?.blendShapeMaster?.blendShapeGroups??[]) {
    for (const b of group.binds??[]) bind(b.mesh,b);
  }
  const expressions=ext.VRMC_vrm?.expressions;
  for (const collection of [expressions?.preset,expressions?.custom]) {
    for (const expression of Object.values<Obj>(collection??{})) {
      for (const b of expression.morphTargetBinds??[]) bind(doc.nodes[b.node].mesh,b);
    }
  }
  for (const node of doc.nodes) {
    check(!node.extensions?.EXT_mesh_gpu_instancing);
    if (node.mesh!==undefined) groups[node.mesh].nodes.push(node);
  }
  const accessors:Obj[]=[], views:Obj[]=[];
  // Each source index is copied once even for shared geometry.
  function remapper(source:Obj[],output:Obj[]) {
    const ids=new Map<number,number>();
    return (obj:Obj,key:string)=>{
      const id=obj[key];
      check(natural(id) && id<source.length);
      if (!ids.has(id)) ids.set(id,output.push(source[id])-1);
      obj[key]=ids.get(id);
    };
  }
  const accessor=remapper(doc.accessors,accessors);
  meshes.forEach((mesh,i)=>{
    const {count,keep,binds,nodes}=groups[i];
    const owners=[mesh,...nodes];
    for (const owner of owners) {
      if (!owner.weights) continue;
      check(owner.weights.length===count);
      owner.weights.forEach((w:number,j:number)=>{if(w!==0)keep.add(j);});
    }
    const kept=[...keep].sort((a,b)=>a-b);
    const indices=new Map(kept.map((original,j)=>[original,j]));
    for (const b of binds) b.index=indices.get(b.index);
    function prune(obj:Obj|undefined,key:string) {
      if (!obj || obj[key]===undefined) return;
      check(Array.isArray(obj[key]) && obj[key].length===count);
      if (kept.length) obj[key]=kept.map(j=>obj[key][j]);
      else delete obj[key];
    }
    for (const owner of owners) prune(owner,'weights');
    prune(mesh.extras,'targetNames');
    for (const p of mesh.primitives) {
      check(!p.extensions && (p.targets?.length??0)===count);
      prune(p.extras,'targetNames');
      prune(p,'targets');
      if (p.indices!==undefined) accessor(p,'indices');
      for (const attributes of [p.attributes,...p.targets??[]]) {
        for (const key of Object.keys(attributes)) accessor(attributes,key);
      }
    }
  });
  for (const skin of doc.skins??[]) if (skin.inverseBindMatrices!==undefined) accessor(skin,'inverseBindMatrices');
  const view=remapper(doc.bufferViews,views);
  for (const a of accessors) {
    if (a.bufferView!==undefined) view(a,'bufferView');
    if (a.sparse) {
      view(a.sparse.indices,'bufferView');
      view(a.sparse.values,'bufferView');
    }
  }
  for (const img of doc.images??[]) {
    check(!('uri' in img));
    view(img,'bufferView');
  }
  let length=0;
  const chunks=views.map(v=>{
    const offset=v.byteOffset??0;
    check(!v.extensions && v.buffer===0 && natural(offset) && natural(v.byteLength) && offset+v.byteLength<=buffer.byteLength);
    v.byteOffset=length;
    length+=align(v.byteLength);
    return new Uint8Array(bytes,start+offset,v.byteLength);
  });
  doc.accessors=accessors;
  doc.bufferViews=views;
  buffer.byteLength=length;
  const json=new TextEncoder().encode(JSON.stringify(doc)), size=align(json.length);
  const total=28+size+length;
  if (total>MAX_VRM_BYTES) throw new Error('large');
  const out=new Uint8Array(total), header=new DataView(out.buffer);
  [read(0),2,total,size,read(16)].forEach((v,i)=>header.setUint32(4*i,v,true));
  out.set(json,20);
  out.fill(32,20+json.length,20+size);
  header.setUint32(20+size,length,true);
  header.setUint32(24+size,0x004e4942,true);
  chunks.forEach((chunk,i)=>out.set(chunk,28+size+views[i].byteOffset));
  return out.buffer;
}
