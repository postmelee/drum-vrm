import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin } from '@pixiv/three-vrm';

export function geometryBytes(bytes) {
  if (bytes.readUInt32LE(0) !== 0x46546c67 || bytes.readUInt32LE(4) !== 2) throw Error('Expected GLB v2');
  const size = bytes.readUInt32LE(12), json = JSON.parse(bytes.subarray(20, 20 + size).toString());
  // Retain bones, skin weights, morphs, constraints and vertex buffers. Only
  // image/material references are removed; no modified model file is written.
  json.images = []; json.textures = []; json.samplers = []; json.materials = [];
  for (const mesh of json.meshes ?? []) for (const primitive of mesh.primitives ?? []) delete primitive.material;
  if (json.extensions?.VRMC_vrm?.meta) delete json.extensions.VRMC_vrm.meta.thumbnailImage;
  if (json.extensions?.VRM) json.extensions.VRM.materialProperties = [];
  const materialExtensions = new Set(['KHR_texture_basisu', 'KHR_texture_transform', 'VRMC_materials_mtoon', 'VRMC_materials_hdr_emissiveMultiplier']);
  for (const key of ['extensionsUsed', 'extensionsRequired']) json[key] = (json[key] ?? []).filter(extension => !materialExtensions.has(extension));
  const encoded = Buffer.from(JSON.stringify(json)), padded = Buffer.alloc(Math.ceil(encoded.length / 4) * 4, 32);
  encoded.copy(padded);
  const rest = bytes.subarray(20 + size), header = Buffer.alloc(20);
  header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(20 + padded.length + rest.length, 8);
  header.writeUInt32LE(padded.length, 12); header.writeUInt32LE(0x4e4f534a, 16);
  return Buffer.concat([header, padded, rest]);
}

export async function geometryModel(bytes) {
  const rebuilt = geometryBytes(bytes), loader = new GLTFLoader();
  loader.register(parser => new VRMLoaderPlugin(parser));
  const gltf = await loader.parseAsync(rebuilt.buffer.slice(rebuilt.byteOffset, rebuilt.byteOffset + rebuilt.byteLength), '');
  if (!gltf.userData.vrm) throw Error('VRM loader produced no humanoid');
  return gltf.userData.vrm;
}
