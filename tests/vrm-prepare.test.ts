import { deflateRawSync, crc32 } from 'node:zlib';
import { expect, it } from 'vitest';
import { listVRMs, unpackVRM } from '../src/vrm-archive';
import { compactVRM, MAX_VRM_INPUT } from '../src/vrm-compact';
import { characterFiles, prepareCharacterFile } from '../src/character-files';
import { encodeGLB } from './fixtures/vrm';

function archive(names:string[],method=8) {
  const local:Buffer[]=[], central:Buffer[]=[];
  let offset=0;
  for (const path of names) {
    const name=Buffer.from(path), raw=Buffer.from('sample'), data=method===8?deflateRawSync(raw):raw;
    const head=Buffer.alloc(30), record=Buffer.alloc(46);
    head.writeUInt32LE(0x04034b50);
    head.writeUInt16LE(method,8);
    head.writeUInt32LE(crc32(raw),14);
    head.writeUInt32LE(data.length,18);
    head.writeUInt32LE(raw.length,22);
    head.writeUInt16LE(name.length,26);
    record.writeUInt32LE(0x02014b50);
    head.copy(record,6,4,30);
    record.writeUInt32LE(offset,42);
    central.push(record,name);
    local.push(head,name,data);
    offset+=head.length+name.length+data.length;
  }
  const end=Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(names.length,8);
  end.writeUInt16LE(names.length,10);
  end.writeUInt32LE(Buffer.concat(central).length,12);
  end.writeUInt32LE(offset,16);
  return new File([Uint8Array.from(Buffer.concat([...local,...central,end]))],'models.zip');
}

it.each([0,8])('reads only selected VRMs, method %d',async method=>{
  const zip=archive(['a.fbx','__MACOSX/b.vrm','._x.vrm','dir/a.vrm','other/a.VRM'],method);
  const entries=await listVRMs(zip);
  expect(entries.map(e=>e.webkitRelativePath)).toEqual(['dir/a.vrm','other/a.VRM']);
  expect(new TextDecoder().decode(await unpackVRM(zip,entries[1]))).toBe('sample');
  expect(characterFiles([zip]).models).toEqual([zip]);
  Object.defineProperty(zip,'webkitRelativePath',{value:'dir/models.zip'});
  expect(characterFiles([zip]).models).toEqual([]);
});

it('rejects traversal, missing VRM, corrupt archives, CRC mismatch and incorrect budgets',async()=>{
  const zip=archive(['a.vrm']);
  const [entry]=await listVRMs(zip);
  await expect(listVRMs(archive(['../sample.vrm']))).rejects.toThrow();
  await expect(prepareCharacterFile(archive(['a.fbx']))).rejects.toThrow();
  await expect(listVRMs(zip.slice(0,-2))).rejects.toThrow();
  for (const change of [{crc:123},{size:1},{size:MAX_VRM_INPUT+1},{packed:zip.size}])
    await expect(unpackVRM(zip,{...entry,...change})).rejects.toThrow();
  const small=new File(['abc'],'a.vrm');
  expect((await prepareCharacterFile(small))?.file).toBe(small);
});

function pack(doc:object) {
  const header=encodeGLB(doc), bytes=new Uint8Array(header.byteLength+8+24);
  bytes.set(new Uint8Array(header));
  const view=new DataView(bytes.buffer);
  view.setUint32(8,bytes.length,true);
  view.setUint32(header.byteLength,24,true);
  view.setUint32(header.byteLength+4,0x004e4942,true);
  bytes.set(Array.from({length:24},(_,i)=>i),header.byteLength+8);
  return bytes.buffer;
}
it.each([0,1])('keeps VRM %d expressions, nonzero defaults, images and skin links',version=>{
  const names=['discard','mesh','expression','node'];
  const extensions=version===0 ? {VRM:{blendShapeMaster:{blendShapeGroups:[{binds:[{mesh:0,index:2}]}]}}}
    : {VRMC_vrm:{expressions:{custom:{test:{morphTargetBinds:[{node:0,index:2}]}}}}};
  const doc={
    asset:{version:'2.0'},extensions,buffers:[{byteLength:24}],
    meshes:[{extras:{targetNames:names},weights:[0,.1,0,0],primitives:[
      {attributes:{POSITION:4},extras:{targetNames:names},targets:names.map((_,POSITION)=>({POSITION}))}
    ]}],nodes:[{mesh:0,weights:[0,0,0,.8]}],
    images:[{bufferView:5}],skins:[{inverseBindMatrices:4}],
    accessors:Array.from({length:5},(_,bufferView)=>({bufferView})),
    bufferViews:Array.from({length:6},(_,i)=>({buffer:0,byteOffset:4*i,byteLength:4})),
  };
  const input=pack(doc), output=compactVRM(input);
  expect(output).toEqual(compactVRM(input));
  const n=new DataView(output).getUint32(12,true);
  const result=JSON.parse(new TextDecoder().decode(new Uint8Array(output,20,n)));
  expect(result.meshes[0].extras.targetNames).toEqual(names.slice(1));
  expect(result.meshes[0].weights).toEqual([.1,0,0]);
  expect(result.nodes[0].weights).toEqual([0,0,.8]);
  expect(result.skins[0].inverseBindMatrices).toBe(result.meshes[0].primitives[0].attributes.POSITION);
  expect(result.images[0].bufferView).toBe(4);
  expect(new Uint8Array(output,28+n)[16]).toBe(20);
  const e=result.extensions;
  expect(version===0 ? e.VRM.blendShapeMaster.blendShapeGroups[0].binds[0].index :
    e.VRMC_vrm.expressions.custom.test.morphTargetBinds[0].index).toBe(1);
  expect(()=>compactVRM(pack({...doc,animations:[{}]}))).toThrow();
  expect(()=>compactVRM(pack({...doc,extensionsUsed:['EXT_unhandled']}))).toThrow();
  doc.bufferViews[1].byteLength=999;
  expect(()=>compactVRM(pack(doc))).toThrow();
});
