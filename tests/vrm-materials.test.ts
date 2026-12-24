import { afterEach, expect, it, vi } from 'vitest';
import { ClampToEdgeWrapping, Texture, TextureLoader } from 'three';
import { MToonMaterial, VRMUtils } from '@pixiv/three-vrm';
import { applyLegacyShadeCompatibility, studioShading } from '../src/vrm-materials';
import { loadLocalVRM } from '../src/vrm-import';
import { encodeGLB, humanoidDocument } from './fixtures/vrm';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function document(version: '0.0' | '1.0' = '0.0'): Record<string, any> {
  const doc: Record<string, any> = humanoidDocument(version);
  // Independently authored PNG header; image decode is mocked only in Node.
  const png=new Uint8Array(24), view=new DataView(png.buffer);
  view.setUint32(0,0x89504e47); view.setUint32(4,0x0d0a1a0a); view.setUint32(12,0x49484452); view.setUint32(16,1); view.setUint32(20,1);
  doc.images=[{uri:`data:image/png;base64,${Buffer.from(png).toString('base64')}`}];
  doc.samplers=[{wrapS:33071,wrapT:33071}]; doc.textures=[{source:0},{source:0,sampler:0}];
  doc.materials=Array.from({length:4},(_,i)=>({name:`authored-${i}`}));
  if(version==='0.0') doc.extensions.VRM.materialProperties=[
    {shader:'VRM/MToon',textureProperties:{_MainTex:0},vectorProperties:{_ShadeColor:[1,1,1,1]}},
    {shader:'VRM/MToon',textureProperties:{_MainTex:0,_ShadeTexture:1}},
    {shader:'VRM/MToon',textureProperties:{_ShadeTexture:0}},
    {shader:'VRM/UnlitTexture',textureProperties:{_MainTex:0}},
  ];
  if(version==='1.0') { doc.extensionsUsed.push('VRMC_materials_mtoon'); doc.materials[0].pbrMetallicRoughness={baseColorTexture:{index:0}}; doc.materials[0].extensions={VRMC_materials_mtoon:{specVersion:'1.0',shadeColorFactor:[1,1,1]}}; }
  doc.accessors=[{componentType:5126,count:3,type:'VEC3',min:[0,0,0],max:[0,0,0]}];
  doc.meshes=[{primitives:doc.materials.map((_:unknown,material:number)=>({attributes:{POSITION:0},material}))}];
  doc.scenes[0].nodes.push(doc.nodes.length); doc.nodes.push({mesh:0});
  return doc;
}

it('limits migration to absent shade maps on legacy MToon, preserves explicit maps and is idempotent',()=>{
  const doc=document(), original=structuredClone(doc);
  expect(applyLegacyShadeCompatibility(doc)).toBe(1);
  original.extensions.VRM.materialProperties[0].textureProperties._ShadeTexture=0;
  expect(doc).toEqual(original); expect(applyLegacyShadeCompatibility(doc)).toBe(0);
  const modern=document('1.0'), before=structuredClone(modern);
  expect(applyLegacyShadeCompatibility(modern)).toBe(0); expect(modern).toEqual(before);
});

it.each([-1,2,0.5,null,'0'])('does not repair an invalid main texture index %s',main=>{
  const doc=document(); doc.extensions.VRM.materialProperties[0].textureProperties._MainTex=main;
  expect(applyLegacyShadeCompatibility(doc)).toBe(0);
  expect(doc.extensions.VRM.materialProperties[0].textureProperties._ShadeTexture).toBeUndefined();
});

function mockDecode() {
  vi.stubGlobal('self',globalThis);
  vi.spyOn(TextureLoader.prototype,'load').mockImplementation((_url,onLoad)=>{
    const texture=new Texture({width:1,height:1} as HTMLImageElement); queueMicrotask(()=>onLoad?.(texture)); return texture;
  });
}

it('real loader migrates before MToon conversion and leaves source bytes and VRM 1 unchanged',async()=>{
  mockDecode();
  for(const version of ['0.0','1.0'] as const){
    const bytes=encodeGLB(document(version)), file=new File([bytes],`authored-${version}.vrm`);
    const loaded=await loadLocalVRM(file);
    expect(await file.arrayBuffer()).toEqual(bytes);
    expect(loaded.info.legacyShadeTextures).toBe(version==='0.0'?1:0);
    const shade=studioShading(loaded.vrm);
    const surfaces=loaded.vrm.materials!.filter(m=>m instanceof MToonMaterial);
    const snapshot=()=>surfaces.map(m=>[m.shadeColorFactor.toArray(),m.shadingShiftFactor,m.shadingToonyFactor,m.toneMapped]);
    const original=snapshot();
    shade(false);
    const clean=snapshot();
    const painted=surfaces.find(m=>m.name==='authored-0')!;
    const cleanShader=painted.fragmentShader;
    const originalRim=[painted.parametricRimColorFactor.toArray(),painted.parametricRimLiftFactor,painted.parametricRimFresnelPowerFactor,painted.rimLightingMixFactor];
    shade(true);
    const first=snapshot();
    const versions=surfaces.map(m=>m.version);
    shade(true);
    expect(surfaces.map(m=>m.version)).toEqual(versions);
    expect(snapshot()).toEqual(first);
    const expected=structuredClone(original);
    if(version==='0.0')expected[surfaces.findIndex(m=>m.name==='authored-0')]=[[.08,.08,.08],.03,.2,false];
    expect(first).toEqual(expected);
    expect(clean).toEqual(expected);
    if(version==='0.0'){
      expect(painted.fragmentShader).not.toBe(cleanShader);
      for(const shader of [cleanShader,painted.fragmentShader]){
        expect(shader.match(/vec3 paint =/g)).toHaveLength(1);
        expect(shader).toMatch(/reflectedLight.indirectDiffuse;[\s\S]+hemisphereLights\[0\].skyColor[\s\S]+col \+= rimMix \* rim/);
      }
      expect(painted.parametricRimColorFactor.b).toBeGreaterThan(0);
      expect(painted.rimLightingMixFactor).toBe(1);
    }
    shade(false);
    expect(snapshot()).toEqual(clean);
    expect(painted.fragmentShader).toBe(cleanShader);
    expect([painted.parametricRimColorFactor.toArray(),painted.parametricRimLiftFactor,painted.parametricRimFresnelPowerFactor,painted.rimLightingMixFactor]).toEqual(originalRim);
    if(version==='0.0'){
      const material=loaded.vrm.materials!.find(m=>m.name==='authored-0') as MToonMaterial;
      expect(material.map).toBeTruthy(); expect(material.shadeMultiplyTexture).toBe(material.map);
      expect(material.color.toArray()).toEqual([1,1,1]);
      const explicit=loaded.vrm.materials!.find(m=>m.name==='authored-1') as MToonMaterial;
      expect(explicit.shadeMultiplyTexture?.wrapS).toBe(ClampToEdgeWrapping); expect(explicit.map?.wrapS).not.toBe(ClampToEdgeWrapping);
      expect(explicit.shadeMultiplyTexture).toBeTruthy();
    } else { const material=loaded.vrm.materials!.find(m=>m.name==='authored-0') as MToonMaterial; expect(material.map).toBeTruthy(); expect(material.shadeMultiplyTexture).toBeNull(); }
    VRMUtils.deepDispose(loaded.vrm.scene);
  }
});

it('preserves an authored rim and leaves a changed shader contract untouched',async()=>{
  mockDecode();
  const {vrm}=await loadLocalVRM(new File([encodeGLB(document())],'authored.vrm'));
  const m=vrm.materials!.find(m=>m.name==='authored-0') as MToonMaterial;
  m.parametricRimColorFactor.setRGB(.1,.2,.3);
  m.parametricRimLiftFactor=.12;
  m.rimLightingMixFactor=.35;
  const original=m.fragmentShader;
  m.fragmentShader='void main() {}';
  const version=m.version;
  studioShading(vrm)(true);
  expect(m.version).toBe(version);
  m.fragmentShader=original;
  const shade=studioShading(vrm);
  for(const studio of [true,false,true]){
    shade(studio);
    expect(m.parametricRimColorFactor.toArray()).toEqual([.1,.2,.3]);
    expect(m.parametricRimLiftFactor).toBe(.12);
    expect(m.rimLightingMixFactor).toBe(.35);
  }
  VRMUtils.deepDispose(vrm.scene);
});

it('keeps authored shadows, even when the author selected a matching map and color',async()=>{
  mockDecode();
  const doc=document(), props=doc.extensions.VRM.materialProperties;
  props[0].textureProperties._ShadeTexture=0;
  props[1].textureProperties={_MainTex:0};
  props[1].vectorProperties={_ShadeColor:[.2,.4,.6,1]};
  const {vrm}=await loadLocalVRM(new File([encodeGLB(doc)],'authored.vrm'));
  const materials=vrm.materials!.filter(m=>m instanceof MToonMaterial);
  const versions=materials.map(m=>m.version);
  studioShading(vrm)(true);
  expect(materials.map(m=>m.version)).toEqual(versions);
  VRMUtils.deepDispose(vrm.scene);
});

it('leaves animated MToon colors under expression control',async()=>{
  mockDecode();
  const doc=document();
  doc.extensions.VRM.blendShapeMaster={blendShapeGroups:[{
    name:'flush',presetName:'unknown',binds:[],
    materialValues:[{materialName:'authored-0',propertyName:'_Color',targetValue:[1,.6,.6,1]}],
  }]};
  const {vrm}=await loadLocalVRM(new File([encodeGLB(doc)],'animated.vrm'));
  expect(vrm.expressionManager?.getExpression('flush')?.binds).toHaveLength(1);
  const material=vrm.materials!.find(m=>m.name==='authored-0') as MToonMaterial;
  studioShading(vrm)(true);
  expect(material.shadeColorFactor.toArray()).toEqual([1,1,1]);
  VRMUtils.deepDispose(vrm.scene);
});

it('limits stage brightness only on legacy explicit shade maps authored with zero indirect light',async()=>{
  mockDecode();
  const doc=document();
  const material=doc.extensions.VRM.materialProperties[1];
  material.floatProperties={_IndirectLightIntensity:0};
  const loaded=await loadLocalVRM(new File([encodeGLB(doc)],'explicit.vrm'));
  try {
    const m=loaded.vrm.materials!.find(m=>m.name==='authored-1') as MToonMaterial;
    const shade=studioShading(loaded.vrm);
    const map=m.shadeMultiplyTexture, color=m.shadeColorFactor.clone();
    shade(false);
    const clean=m.fragmentShader;
    expect(clean).toContain('min(ceiling');
    expect(m.toneMapped).toBe(false);
    shade(true);
    expect(m.fragmentShader).not.toEqual(clean);
    expect(m.fragmentShader.match(/min\(ceiling/g)).toHaveLength(1);
    expect(m.shadeMultiplyTexture).toBe(map);
    expect(m.shadeColorFactor).toEqual(color);
    shade(false);
    expect(m.fragmentShader).toBe(clean);
  } finally {
    VRMUtils.deepDispose(loaded.vrm.scene);
  }
});
