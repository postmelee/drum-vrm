import * as THREE from 'three';
import type { FBXMaterialMode } from './fbx-config';
import { STUDIO_SKY_INTENSITY } from './studio-environment';

export type FBXSourceMaterial = THREE.MeshPhongMaterial | THREE.MeshLambertMaterial;
export interface FBXMaterialMetadata {
  factors: Map<number, number>;
  /** Material IDs in FBX connection order, keyed by mesh model ID. */
  bindings: Map<number, number[]>;
}

// Keep shader state local to each import, including while Unlit or Original is active.
const studioSwitches = new WeakMap<THREE.Group, (studio: boolean) => void>();

export function setFBXStudioShading(root: THREE.Group, studio: boolean) {
  studioSwitches.get(root)?.(studio);
}

/** Both built-in shaders have already evaluated the normal, shadows and diffuse
 * lights here. Preserve the painted color under neutral fill, then let the
 * remaining light model the surface. Keep real AO and emission downstream. */
const paintedMatte: THREE.Material['onBeforeCompile'] = shader => {
  const point = '#include <lights_fragment_end>';
  shader.fragmentShader = shader.fragmentShader.replace(point, `${point}
    #if NUM_HEMI_LIGHTS > 0
      vec3 paint = diffuseColor.rgb * (hemisphereLights[0].skyColor.r / ${STUDIO_SKY_INTENSITY.toFixed(4)});
      float edge = 1.0 - saturate(dot(geometryNormal, geometryViewDir));
      reflectedLight.directDiffuse = min(paint, 0.22 * reflectedLight.directDiffuse);
      reflectedLight.indirectDiffuse = min(paint - reflectedLight.directDiffuse,
        paint * (0.78 + 0.04 * edge * edge) + 0.22 * reflectedLight.indirectDiffuse);
    #endif`);
};

/** IDs, not names, connect bounded source metadata to the pinned FBXLoader output. */
export function createFBXMaterials(root: THREE.Group, metadata: FBXMaterialMetadata) {
  const sources = new Map<THREE.Material, FBXSourceMaterial>();
  root.traverse(node => {
    if (!(node instanceof THREE.Mesh)) return;
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    const ids = metadata.bindings.get((node as THREE.Mesh & { ID?: number }).ID ?? -1) ?? [];
    materials.forEach((material, index) => {
      if (!(material instanceof THREE.MeshPhongMaterial || material instanceof THREE.MeshLambertMaterial) || sources.has(material)) return;
      if (material instanceof THREE.MeshPhongMaterial) material.specular.multiplyScalar(metadata.factors.get(ids[index]) ?? 1);
      sources.set(material, material);
    });
  });
  const matte = new Map<FBXSourceMaterial, FBXSourceMaterial>(), unlit = new Map<FBXSourceMaterial, THREE.MeshBasicMaterial>();
  let studio = false;
  const shade = (material: FBXSourceMaterial, source: FBXSourceMaterial) => {
    const painted = studio && !!material.map;
    material.toneMapped = painted ? false : source.toneMapped;
    material.onBeforeCompile = painted ? paintedMatte : source.onBeforeCompile;
    material.needsUpdate = true;
  };
  studioSwitches.set(root, enabled => {
    if (studio === enabled) return;
    studio = enabled;
    matte.forEach(shade);
  });
  const appearance = (source: FBXSourceMaterial, mode: FBXMaterialMode): THREE.Material => {
    if (mode === 'original') return source;
    if (mode === 'matte') {
      let material = matte.get(source);
      if (!material) { material = source.clone(); matte.set(source, material); sources.set(material, source); }
      if (material instanceof THREE.MeshPhongMaterial && source instanceof THREE.MeshPhongMaterial) material.copy(source);
      else if (material instanceof THREE.MeshLambertMaterial && source instanceof THREE.MeshLambertMaterial) material.copy(source);
      if (material instanceof THREE.MeshPhongMaterial) material.specular.setRGB(0, 0, 0);
      material.envMap = null; material.reflectivity = 0; shade(material, source); return material;
    }
    let material = unlit.get(source);
    if (!material) { material = new THREE.MeshBasicMaterial(); unlit.set(source, material); sources.set(material, source); }
    // Preserve opacity, cutout, sidedness, depth/blending and vertex colors. Unlit
    // intentionally uses only base color/alpha, without lighting, reflections or tone mapping.
    THREE.Material.prototype.copy.call(material, source);
    material.color.copy(source.color); material.map = source.map; material.alphaMap = source.alphaMap;
    material.wireframe = source.wireframe; material.wireframeLinewidth = source.wireframeLinewidth;
    material.toneMapped = false; material.fog = false; material.needsUpdate = true; return material;
  };
  let disposed = false;
  return {
    apply(mode: FBXMaterialMode) {
      // VRMFirstPerson adds masked meshes *after* import. Resolve the displayed
      // material back to its source on mode changes so both camera layers agree.
      const current = new Map<FBXSourceMaterial, THREE.Material>();
      const switchMaterial = (material: THREE.Material) => {
        const source = sources.get(material);
        if (!source) return material;
        if (!current.has(source)) current.set(source, appearance(source, mode));
        return current.get(source)!;
      };
      root.traverse(node => {
        if (node instanceof THREE.Mesh)
          node.material = Array.isArray(node.material) ? node.material.map(switchMaterial) : switchMaterial(node.material);
      });
    },
    dispose() {
      if (disposed) return; disposed = true;
      // Inactive variants and original materials are no longer reachable through the scene.
      studioSwitches.delete(root);
      for (const material of sources.keys()) material.dispose();
      sources.clear(); matte.clear(); unlit.clear();
    },
  };
}
