import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_KIT } from '../src/kit-default';
import { createPieceModel, disposeModel, resolvePieceVisual } from '../src/model-procedural';
import { NativeHumanoidRigAdapter, NormalizedHumanoidRigAdapter } from '../src/rig-humanoid';
import { SharedHumanoidRigAdapter } from '../src/rig-shared';
import { DrumScene } from '../src/scene';
import { fitSeatDrape } from '../src/studio-drape';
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
      root: new THREE.Group(), profile: native.getProfile(), humanoid: native.humanoid,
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

  it('moves a blended rear seam clear even when its two attachment points face opposite sides', () => {
    const root = new THREE.Group(), hips = new THREE.Bone();
    const left = new THREE.Bone(), right = new THREE.Bone();
    root.add(hips); hips.add(left, right);
    hips.position.set(0, .8, .045);
    left.position.set(-.08, .03, 0);
    right.position.set(.08, .03, 0);
    root.updateMatrixWorld(true);
    const geometry = new THREE.BufferGeometry();
    // The second point is near a side edge. Its smaller required turn
    // should not override the direction of the rear seam.
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, .59, -.10, .17, .64, 0], 3));
    geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute([0,1,0,0, 1,0,0,0], 4));
    geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute([.5,.5,0,0, 1,0,0,0], 4));
    const mesh = new THREE.SkinnedMesh(geometry, new THREE.MeshStandardMaterial());
    root.add(mesh);
    mesh.bind(new THREE.Skeleton([left, right]));
    const model = Object.assign(Object.create(NormalizedHumanoidRigAdapter.prototype), {
      root, profile: { pelvis: [0, .8, .045] },
      humanoid: { getRawBoneNode: () => hips, rawHumanBones: { hips: { node: hips } } },
    });
    const seam = () => mesh.getVertexPosition(0, new THREE.Vector3());
    const before = seam();
    const drape = fitSeatDrape(model, new THREE.Vector3(0, .65, 0), .169, .066)!;
    drape.apply();
    root.updateMatrixWorld(true);
    expect(seam().x).toBeCloseTo(0, 6);
    expect(seam().z).toBeLessThan(-.169);
    drape.restore();
    expect(seam()).toEqual(before);
    disposeModel(root);
  });

  it('lifts a hanging side panel with the calibrated thigh, allowing for existing flare and the snare gap', () => {
    const native = new NativeHumanoidRigAdapter();
    const profile = native.getProfile();
    profile.pelvis = [0, .8, .045];
    profile.roots[2] = [-.07, .72, .045];
    profile.roots[3] = [.07, .72, .045];
    const root = new THREE.Group(), hips = new THREE.Bone();
    root.add(hips);
    hips.position.set(0, .8, .045);
    const panels = Array.from({length: 4}, () => new THREE.Bone());
    hips.add(...panels);
    for (const panel of panels) panel.position.set(.075, .055, .06);
    panels[2].position.set(.015, .055, .105);
    root.updateMatrixWorld(true);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([
      .075, .68, .105, .15, .68, .18, .015, .68, .15, .075, .79, .105,
    ], 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(panels.flatMap((_, i) => [i,0,0,0]), 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(panels.flatMap(() => [1,0,0,0]), 4));
    const mesh = new THREE.SkinnedMesh(g, new THREE.MeshStandardMaterial());
    root.add(mesh);
    mesh.bind(new THREE.Skeleton(panels));
    const model = Object.assign(Object.create(NormalizedHumanoidRigAdapter.prototype), {
      root, profile, humanoid: { getRawBoneNode: () => hips, rawHumanBones: { hips: { node: hips } } },
    });
    const before = panels.map(p => p.matrix.clone());
    const fit = fitSeatDrape(model, new THREE.Vector3(0, .65, 0), .169, .066)!;
    fit.apply();
    root.updateMatrixWorld(true);
    const angles = panels.map(p => p.getWorldQuaternion(new THREE.Quaternion()).angleTo(new THREE.Quaternion()));
    expect(angles[0]).toBeGreaterThan(angles[1]);
    expect(angles[0]).toBeLessThanOrEqual(THREE.MathUtils.degToRad(61) + 1e-7);
    expect(angles[1]).toBeGreaterThan(.15);
    expect(angles.slice(2)).toEqual([0,0]);
    expect(mesh.getVertexPosition(0, new THREE.Vector3()).y).toBeGreaterThan(.72);
    fit.restore();
    expect(panels.map(p => p.matrix)).toEqual(before);
    native.dispose();
  });

  it('drapes only weighted accessory branches during rendering and restores them after a failed draw', () => {
    const scene = new THREE.Scene(), stage = Object.create(DrumScene.prototype) as DrumScene;
    const root = new THREE.Group(), hips = new THREE.Bone(), helper = new THREE.Bone(), thigh = new THREE.Bone();
    const hem = new THREE.Bone(), tip = new THREE.Bone(), other = new THREE.Bone();
    scene.add(root); root.add(hips); hips.add(helper); helper.add(thigh, hem, other); hem.add(tip);
    hips.position.set(0, .8, .045);
    helper.position.set(0, .03, -.1);
    tip.position.set(0, -.22, -.05);
    scene.updateMatrixWorld(true);
    hem.matrixAutoUpdate = false;

    // A separate clothing palette has no hips. A helper shared with a human
    // leg must not move even if its skin sample would hit the cushion.
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([
      0, .64, -.12, 0, .64, -.12, 0, .64, -.12,
    ], 3));
    geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute([
      0,0,0,0, 1,0,0,0, 2,0,0,0,
    ], 4));
    const weights = new THREE.Float32BufferAttribute([1,0,0,0, 1,0,0,0, .1,.9,0,0], 4);
    geometry.setAttribute('skinWeight', weights);
    const mesh = new THREE.SkinnedMesh(geometry, new THREE.MeshStandardMaterial());
    root.add(mesh);
    mesh.bind(new THREE.Skeleton([hem, helper, other]));
    const native = new NativeHumanoidRigAdapter();
    const profile = native.getProfile();
    profile.pelvis = [0, .8, .045];
    profile.roots[2] = [-.08, .72, .045]; profile.roots[3] = [.08, .72, .045];
    profile.bodyGeometry!.legRadii = [[.076,.05],[.076,.05]];
    const model = Object.assign(Object.create(NormalizedHumanoidRigAdapter.prototype), {
      root, profile, humanoid: { getRawBoneNode: () => hips, rawHumanBones: { hips: { node: hips }, leftUpperLeg: { node: thigh } } },
    });
    const before = [hem, tip, other, thigh].map(bone => bone.matrixWorld.clone());
    const sample = () => mesh.getVertexPosition(0, new THREE.Vector3()).z;
    const atRest = sample();
    const renderer = { shadowMap: { enabled: true }, render: () => {
      scene.updateMatrixWorld(true);
      expect(sample()).toBeLessThan(-.169);
      expect(thigh.matrixWorld).toEqual(before[3]);
      expect(other.matrixWorld).toEqual(before[2]);
      expect(tip.getWorldQuaternion(new THREE.Quaternion()).w).toBeCloseTo(1);
      throw new Error('interrupted');
    } };
    Object.assign(stage, { scene, floor: { visible: true }, modelVisible: true, rig: model,
      renderer, lights: { prepareShadows: vi.fn() } });
    const read = vi.spyOn(weights, 'getComponent');
    const draw = () => Reflect.get(stage, 'draw').call(stage, new THREE.Camera());
    expect(draw).toThrow('interrupted');
    expect(read).toHaveBeenCalled();
    read.mockClear();
    expect(draw).toThrow('interrupted');
    expect(read).not.toHaveBeenCalled();
    expect(sample()).toBe(atRest);
    expect([hem, tip, other, thigh].map(bone => bone.matrixWorld)).toEqual(before);
    expect(hem.matrixAutoUpdate).toBe(false);
    expect(tip.matrixAutoUpdate).toBe(true);
    profile.roots = structuredClone(profile.roots);
    expect(draw).toThrow('interrupted');
    expect(read).toHaveBeenCalled();
    native.dispose();
    disposeModel(scene);
  });
});
