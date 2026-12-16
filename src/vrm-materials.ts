import type { MToonMaterial, VRM } from '@pixiv/three-vrm';
import type { Material } from 'three';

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

export function recordFallbackShades(vrm: VRM, migrated: Set<number>, indexOf: (m: Material) => number | undefined) {
  if (!migrated.size) return;
  const animated = new Set<unknown>();
  for (const expression of vrm.expressionManager?.expressions ?? []) {
    for (const bind of expression.binds) if ('material' in bind) animated.add(bind.material);
  }
  for (const material of vrm.materials ?? []) {
    if (migrated.has(indexOf(material) ?? -1) && !animated.has(material)) fallbackShades.add(material);
  }
}

/** If both MToon inputs are identical, the normal has no effect on their mix.
 * Give the migrated shadow a soft transition, restoring exact values in Clean. */
export function studioShading(vrm: VRM) {
  const switches: ((studio: boolean) => void)[] = [];
  for (const material of vrm.materials ?? []) {
    const m = material as MToonMaterial;
    if (!fallbackShades.has(m) || !m.isMToonMaterial || m.isOutline || !m.map ||
        m.map.source !== m.shadeMultiplyTexture?.source || !m.color.equals(m.shadeColorFactor)) continue;
    const shade = m.shadeColorFactor.clone();
    const { shadingShiftFactor, shadingToonyFactor, toneMapped } = m;
    switches.push(studio => {
      m.shadeColorFactor.copy(shade).multiplyScalar(studio ? .08 : 1);
      m.shadingShiftFactor = studio ? .03 : shadingShiftFactor;
      m.shadingToonyFactor = studio ? .2 : shadingToonyFactor;
      // Preserve painted highlight saturation without changing the kit's ACES pass.
      m.toneMapped = studio ? false : toneMapped;
      m.needsUpdate = true;
    });
  }
  let current = false;
  return (studio: boolean) => {
    if (studio === current) return;
    current = studio;
    for (const apply of switches) apply(studio);
  };
}
