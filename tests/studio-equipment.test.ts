import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_KIT } from '../src/kit-default';
import { createPieceModel, disposeModel, resolvePieceVisual } from '../src/model-procedural';
import { NativeHumanoidRigAdapter, NormalizedHumanoidRigAdapter } from '../src/rig-humanoid';
import { SharedHumanoidRigAdapter } from '../src/rig-shared';
import { DrumScene } from '../src/scene';
import { bindEquipmentShadows, StudioThrone } from '../src/studio-equipment';
import { pieceInstrument } from '../src/types';

describe('Studio equipment contact', () => {
  it.each(['studio', 'electronic'] as const)('keeps %s occlusion to two near-player moving surfaces', preset => {
    const casts: string[] = [];
    for (const piece of DEFAULT_KIT) {
      if (piece.id === 'openHat' || piece.id === 'pedalHat') continue;
      const body = createPieceModel(piece, resolvePieceVisual(preset, piece.id), preset, DEFAULT_KIT, false);
      const hardware = new THREE.Group();
      hardware.userData.hitResponseRole = 'hardware';
      const rod = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
      hardware.add(rod);
      body.root.add(hardware);
      bindEquipmentShadows(body.root, pieceInstrument(piece), true);
      expect(rod.receiveShadow || rod.castShadow || body.ring.receiveShadow || body.ring.castShadow).toBe(false);
      let receivers = 0;
      body.root.traverse(node => {
        if (node.receiveShadow) receivers++;
        if (node.castShadow) {
          casts.push(piece.id);
          expect(node.name).toBe('contactSurface');
          expect(node.receiveShadow).toBe(true);
        }
      });
      expect(receivers).toBeGreaterThan(0);
      disposeModel(body.root);
    }
    expect(casts.sort()).toEqual(['hihat', 'snare']);
  });

  it('does not infer imported casters from names or shade transparent or unlit materials', () => {
    const root = new THREE.Group();
    const head = new THREE.Mesh(new THREE.CircleGeometry(), new THREE.MeshStandardMaterial());
    head.name = 'contactSurface';
    const transparent = new THREE.Mesh(head.geometry, new THREE.MeshStandardMaterial({ transparent: true }));
    const flat = new THREE.Mesh(head.geometry, new THREE.MeshBasicMaterial());
    root.add(head, transparent, flat);
    bindEquipmentShadows(root, 'snare', false);
    expect(head.receiveShadow).toBe(true);
    expect(root.children.some(x => x.castShadow)).toBe(false);
    expect(transparent.receiveShadow || flat.receiveShadow).toBe(false);
    disposeModel(root);
  });

  it('fits one cushion and one tripod to the displayed calibration without modifying the rig', () => {
    const scene = new THREE.Scene(), stage = Object.create(DrumScene.prototype) as DrumScene;
    const floor = { visible: false }, native = new NativeHumanoidRigAdapter();
    const model = Object.assign(Object.create(NormalizedHumanoidRigAdapter.prototype), {
      root: new THREE.Group(), profile: native.getProfile(),
    });
    const shared = Object.assign(Object.create(SharedHumanoidRigAdapter.prototype), { model });
    Object.assign(stage, { scene, floor, modelVisible: true, rig: shared });
    const update = (receive: boolean) => Reflect.get(stage, 'updateStudioSeat').call(stage, receive);
    update(true);
    expect(scene.children).toHaveLength(0);
    floor.visible = true;
    const profile = model.profile;
    profile.roots[2] = [-.12, .68, .1];
    profile.roots[3] = [.08, .7, .12];
    profile.bodyGeometry.legRadii = [[.06,.05],[.08,.04]];
    const before = structuredClone(profile);
    update(true);
    const throne = scene.children[0] as StudioThrone;
    expect(throne).toBeInstanceOf(StudioThrone);
    expect(throne.children).toHaveLength(2);
    const pad = throne.getObjectByName('Cushion') as THREE.Mesh;
    expect(pad.receiveShadow).toBe(true);
    const bounds = () => new THREE.Box3().setFromObject(throne);
    expect(bounds().min.y).toBeCloseTo(0, 5);
    expect(bounds().max.y).toBeCloseTo(.626, 5);
    expect(throne.position.x).toBeCloseTo(.02);
    expect(throne.position.z).toBeCloseTo(.065);
    expect(profile).toEqual(before);
    const padDisposal = vi.spyOn(pad.geometry, 'dispose');
    for (const i of [2, 3]) profile.roots[i][1] += .05;
    stage.rig = model;
    update(false);
    expect(bounds().max.y).toBeCloseTo(.676, 5);
    expect(throne.visible).toBe(true);
    expect(pad.receiveShadow).toBe(false);
    expect(scene.children).toHaveLength(1);
    expect(padDisposal).not.toHaveBeenCalled();
    model.root.visible = false;
    update(false);
    expect(throne.visible).toBe(false);
    model.root.visible = true;
    stage.rig = native;
    update(false);
    expect(throne.visible).toBe(false);
    disposeModel(scene);
    expect(padDisposal).toHaveBeenCalledOnce();
    native.dispose();
  });
});
