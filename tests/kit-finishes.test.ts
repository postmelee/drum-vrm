import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { KitFinishes } from '../src/kit-finishes';
import { DEFAULT_KIT } from '../src/kit-default';
import { createPieceModel, disposeModel, resolvePieceVisual } from '../src/model-procedural';
import { measureInstrumentGeometry } from '../src/instrument-body';

function instrument(id: 'hihat' | 'tomHigh' | 'kick', preset: 'studio' | 'electronic' = 'studio') {
  const piece = DEFAULT_KIT.find(p => p.id === id)!;
  const model = createPieceModel(piece, resolvePieceVisual(preset, id), preset, DEFAULT_KIT, false);
  // The kick's contact is on the pedal. Inspect its dark resonant head instead.
  const surface = (id === 'kick'
    ? model.root.getObjectsByProperty('isMesh', true).find(node =>
      node instanceof THREE.Mesh && node.material.color.getHex() === 0x26282b)
    : model.root.getObjectByName('contactSurface')) as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  return { root: model.root, piece, material: surface.material };
}

const renderer = {} as THREE.WebGLRenderer;
describe('acoustic finishes', () => {
  it('shares the reflection target and preserves contact geometry and Clean materials', () => {
    const target = new THREE.WebGLRenderTarget(1, 1);
    const release = vi.spyOn(target, 'dispose');
    const build = vi.fn(() => target);
    const kit = new KitFinishes(build);
    const hat = instrument('hihat'), tom = instrument('tomHigh'), kick = instrument('kick');
    const root = new THREE.Group();
    root.add(hat.root, tom.root, kick.root);
    const original = hat.material.clone();
    const geometry = () => [hat, tom, kick].map(({ root, piece }) => measureInstrumentGeometry(root, piece, 'procedural'));
    const before = geometry();
    kit.setLevel(1);
    kit.bind(renderer, root);
    const rings = hat.material.map!, grooves = hat.material.normalMap!;
    expect(rings).toBeInstanceOf(THREE.DataTexture);
    expect(grooves).toBeInstanceOf(THREE.DataTexture);
    expect(tom.material.map).not.toBeNull();
    expect(tom.material.map).not.toBe(rings);
    expect(kick.material.envMap).toBe(target.texture);
    expect(hat.material.roughness).toBeLessThan(original.roughness);
    expect(geometry()).toEqual(before);
    const intensity = hat.material.envMapIntensity;
    kit.setLevel(0);
    expect(hat.material.envMapIntensity).toBe(0);
    kit.setLevel(.5);
    expect(hat.material.envMapIntensity).toBeCloseTo(intensity / 2);
    const releaseRings = vi.spyOn(rings, 'dispose');
    kit.detach();
    expect(hat.material.color).toEqual(original.color);
    expect(hat.material.roughness).toBe(original.roughness);
    expect(hat.material.envMap).toBeNull();
    expect(hat.material.normalMap).toBeNull();
    disposeModel(root);
    expect(releaseRings).not.toHaveBeenCalled();
    const replacement = instrument('hihat');
    kit.bind(renderer, replacement.root);
    expect(replacement.material.map).toBe(rings);
    expect(build).toHaveBeenCalledOnce();
    kit.dispose();
    expect(release).toHaveBeenCalledOnce();
    expect(releaseRings).toHaveBeenCalledOnce();
    disposeModel(replacement.root);
    original.dispose();
  });

  it('leaves electronic pads and unmarked third-party meshes alone', () => {
    const build = vi.fn(() => new THREE.WebGLRenderTarget());
    const kit = new KitFinishes(build);
    const pad = instrument('tomHigh', 'electronic');
    const foreign = new THREE.MeshStandardMaterial({ color: 0xba995b, metalness: .78 });
    pad.root.add(new THREE.Mesh(new THREE.LatheGeometry(), foreign));
    kit.bind(renderer, pad.root);
    expect(build).not.toHaveBeenCalled();
    expect(foreign.envMap).toBeNull();
    expect(pad.material.map).toBeNull();
    kit.dispose();
    disposeModel(pad.root);
  });
});
