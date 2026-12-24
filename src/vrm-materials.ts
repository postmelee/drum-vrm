import type { MToonMaterial, VRM } from '@pixiv/three-vrm';
import type { Material } from 'three';
import { CLEAN_SKY_INTENSITY, STUDIO_SKY_INTENSITY } from './studio-environment';

type Json = Record<string, unknown>;
const object = (value: unknown): Json => value && typeof value === 'object' && !Array.isArray(value) ? value as Json : {};

/** UniVRM's documented v0 -> MToon 1 migration. Mutates only the parser's JSON,
 * before three-vrm converts materials; source bytes and explicit shade maps stay intact.
 * https://vrm.dev/en/univrm1/migrate_vrm0/feature/#shade-texture-の指定がない場合
 */
export function applyLegacyShadeCompatibility(json: Json, migrated?: Set<number>): number {
  const legacy = object(object(json.extensions).VRM);
  if (legacy.specVersion !== '0.0' || !Array.isArray(legacy.materialProperties) || !Array.isArray(json.textures)) return 0;
  let count = 0;
  for (const [index, value] of legacy.materialProperties.entries()) {
    const material = object(value), textures = object(material.textureProperties);
    const main = textures._MainTex;
    if (material.shader !== 'VRM/MToon' || textures._ShadeTexture !== undefined ||
        !Number.isInteger(main) || (main as number) < 0 || (main as number) >= json.textures.length) continue;
    textures._ShadeTexture = main;
    migrated?.add(index);
    count++;
  }
  return count;
}

// Keep import provenance out of serializable userData. Equal colors alone
// cannot tell an intentional flat material from a missing VRM 0 shade map.
const fallbackShades = new WeakSet<Material>();
const explicitShades = new WeakSet<Material>();

export function recordFallbackShades(vrm: VRM, migrated: Set<number>, indexOf: (m: Material) => number | undefined, legacy: Json[] = []) {
  const animated = new Set<unknown>();
  for (const expression of vrm.expressionManager?.expressions ?? []) {
    for (const bind of expression.binds) if ('material' in bind) animated.add(bind.material);
  }
  for (const material of vrm.materials ?? []) {
    if (animated.has(material)) continue;
    const index=indexOf(material)??-1;
    if (migrated.has(index)) fallbackShades.add(material);
    else {
      const source=legacy[index];
      if (source?.shader==='VRM/MToon' && object(source.floatProperties)._IndirectLightIntensity===0 &&
          object(source.textureProperties)._ShadeTexture!==undefined) explicitShades.add(material);
    }
  }
}

// MToon 3.5.5 computes shadow visibility before this sum and adds rim,
// MatCap and emission afterwards. Keep its own compile hooks and cache keys.
const DIFFUSE = 'vec3 col = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;';

function paintedDiffuse(studio: boolean) {
  // The white sky scales with the Lighting slider. Protect light paint from
  // clipping without washing out darker hair or replacing the cast shadows.
  const sky = studio ? STUDIO_SKY_INTENSITY : CLEAN_SKY_INTENSITY;
  return `${DIFFUSE}
    #if NUM_HEMI_LIGHTS > 0
      vec3 paint = material.diffuseColor * (hemisphereLights[0].skyColor.r / ${sky});
      float pale = smoothstep(0.30, 0.85, dot(material.diffuseColor, vec3(0.2126, 0.7152, 0.0722)));
      col = mix(min(paint, col * ${studio ? '1.0' : '0.65'}), paint,
        ${studio ? 'mix(0.10, 0.55, pale)' : 'mix(0.48, 0.76, pale)'});
    #endif`;
}

/** Legacy painted surfaces with explicit shade maps keep their authored contrast.
 * Clean and Studio share the base texture and use separate light budgets. */
export function studioShading(vrm: VRM) {
  const switches: ((studio: boolean) => void)[] = [];
  for (const material of vrm.materials ?? []) {
    const m = material as MToonMaterial;
    if (!m.isMToonMaterial || m.isOutline || !m.map) continue;
    if (explicitShades.has(m) && m.shadeMultiplyTexture && m.fragmentShader.includes(DIFFUSE)) {
      // Legacy paint with no indirect light still receives both stage lights.
      // Bound their sum by the lit paint at the current slider level. Leave
      // authored shadow maps, rim and emission in the shader.
      const shader=m.fragmentShader;
      switches.push(studio=>{
        const sky=studio?STUDIO_SKY_INTENSITY:CLEAN_SKY_INTENSITY;
        m.fragmentShader=shader.replace(DIFFUSE,`${DIFFUSE}
          #if NUM_HEMI_LIGHTS > 0
            vec3 ceiling = material.diffuseColor * (hemisphereLights[0].skyColor.r / ${sky});
            col = min(ceiling, col * ${studio?'0.65':'0.42'});
          #endif`);
        m.toneMapped=false;
        m.needsUpdate=true;
      });
      continue;
    }
    if (!fallbackShades.has(m) ||
        m.map.source !== m.shadeMultiplyTexture?.source || !m.color.equals(m.shadeColorFactor)) continue;
    const shader = m.fragmentShader;
    if (!shader.includes(DIFFUSE)) continue;
    const cleanShader = shader.replace(DIFFUSE, paintedDiffuse(false));
    const studioShader = shader.replace(DIFFUSE, paintedDiffuse(true));
    const rim = !m.rimMultiplyTexture && !m.matcapTexture &&
      m.parametricRimColorFactor.toArray().every(x => x === 0);
    const { rimLightingMixFactor, parametricRimFresnelPowerFactor, parametricRimLiftFactor } = m;
    switches.push(studio => {
      m.fragmentShader = studio ? studioShader : cleanShader;
      m.shadeColorFactor.copy(m.color).multiplyScalar(.08);
      m.shadingShiftFactor = .03;
      m.shadingToonyFactor = .2;
      m.toneMapped = false;
      if (rim) {
        if (studio) m.parametricRimColorFactor.setRGB(.013, .019, .026);
        else m.parametricRimColorFactor.setRGB(0, 0, 0);
        m.rimLightingMixFactor = studio ? 1 : rimLightingMixFactor;
        m.parametricRimFresnelPowerFactor = studio ? 3.5 : parametricRimFresnelPowerFactor;
        m.parametricRimLiftFactor = studio ? 0 : parametricRimLiftFactor;
      }
      m.needsUpdate = true;
    });
  }
  let current: boolean | undefined;
  return (studio: boolean) => {
    if (studio === current) return;
    current = studio;
    for (const apply of switches) apply(studio);
  };
}
