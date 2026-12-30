import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { initSync } from '../src/wasm/drum_engine';
import { KitHardwareLayer, solveKitGeometry } from '../src/kit-hardware';
import { KitMechanismLayer, kickMechanismAmount, pedalPitchFromPose } from '../src/kit-mechanisms';
import { createPieceModel, disposeModel, resolvePieceVisual } from '../src/model-procedural';
import { measureInstrumentGeometry } from '../src/instrument-body';
import { DEFAULT_KIT } from '../src/scene';
import type { Hit } from '../src/types';
import { pedalToolRotation } from '../src/pedal-frame';

beforeAll(() => initSync({ module: readFileSync(new URL('../src/wasm/drum_engine_bg.wasm', import.meta.url)) }));

describe('deterministic instrument mechanisms', () => {
  it('keeps the yawed rendered footboard top under the shared sole contact through seek',()=>{
    const kit=structuredClone(DEFAULT_KIT), pedal=kit.find(piece=>piece.id==='pedalHat')!;
    pedal.pedalForward=[-.6,0,.8];
    const geometry=solveKitGeometry(kit), hardware=new KitHardwareLayer();hardware.setGeometry(kit,geometry);
    const mechanism=new KitMechanismLayer(hardware.root,[],geometry);
    const frame=geometry.mechanisms!.find(frame=>frame.kind==='hihat')!;
    const board=hardware.root.getObjectByName('pedalContactSurface')!;
    const pivot=hardware.root.getObjectByName('hihat/FootboardPivot')!;
    const soleInBoard=new THREE.Vector3(0,.012,.02), hinge=new THREE.Vector3(...frame.pivot);
    const expected=[];
    for (const pitch of [0,-.18,-.09,0]) {
      const q=pedalToolRotation(pedal,[0,0,0,1],pitch), pose=new Float32Array(77);pose.set(q.toArray(),65);
      expect(pedalPitchFromPose(pose,2)).toBeCloseTo(pitch,7);
      mechanism.apply(0,0,pose); hardware.root.updateMatrixWorld(true);
      const actual=hardware.root.worldToLocal(board.localToWorld(soleInBoard.clone()));
      const target=hinge.clone().add(new THREE.Vector3(0,.012,.13).applyQuaternion(q));
      expect(actual.distanceTo(target)).toBeLessThan(1e-8);
      expect(pivot.quaternion.angleTo(q)).toBeLessThan(1e-7);
      expected.push(actual.toArray());
    }
    expect(expected[3]).toEqual(expected[0]);
    expect(new THREE.Vector3(...expected[0]).distanceTo(new THREE.Vector3(...pedal.position))).toBeLessThan(1e-8);
    hardware.dispose();
  });
  it('keeps the drive between the moving toe and fixed axle for kicks and yawed hats on seek', () => {
    const kit = structuredClone(DEFAULT_KIT), pedal = kit.find(piece => piece.id === 'pedalHat')!;
    pedal.pedalForward = [-.6, 0, .8];
    const geometry = solveKitGeometry(kit), snapshot = structuredClone(geometry);
    const stage = new THREE.Group(), hardware = new KitHardwareLayer();
    stage.scale.x = -1; stage.add(hardware.root); hardware.setGeometry(kit, geometry);
    const layer = new KitMechanismLayer(hardware.root, [], geometry);
    try {
      for (const frame of geometry.mechanisms!) {
        const kick = frame.kind === 'kick', owner = hardware.root.getObjectByName('Hardware/' + frame.pieceId)!;
        const board = owner.getObjectByName(kick ? 'contactSurface' : 'pedalContactSurface')!;
        const base = owner.children.find(node => node.userData.box?.kind === 'base')!;
        const part = (name: string) => owner.getObjectByName(frame.pieceId + '/' + name)!;
        const strap = part('DriveStrap'), heel = part('HeelAndAxle'), clevis = part('ToeClevis');
        expect(heel.userData.box).toBeUndefined(); expect(strap.userData.segment).toBeUndefined();
        const point = (mesh: THREE.Object3D, local = new THREE.Vector3()) =>
          hardware.root.worldToLocal(mesh.localToWorld(local));
        const samples = [];
        for (const [time, pitch] of [[4, -.18], [1, 0], [6, -.09], [4, -.18]]) {
          const pose = new Float32Array(77);
          pose.set(pedalToolRotation(kick ? undefined : pedal, [0, 0, 0, 1], pitch).toArray(), kick ? 69 : 65);
          layer.apply(time, .7, pose); stage.updateMatrixWorld(true);
          expect(point(heel).distanceTo(new THREE.Vector3(...frame.pivot))).toBeLessThan(1e-8);
          expect(new THREE.Box3().setFromObject(heel, true).min.y).toBeLessThanOrEqual(base.position.y + base.userData.box.halfExtents[1]);
          const toe = point(board, new THREE.Vector3(0, 0, board.userData.box.halfExtents[2] + .006));
          expect(point(clevis).distanceTo(toe)).toBeLessThan(1e-8);
          expect(point(strap).distanceTo(toe)).toBeLessThan(1e-8);
          const end = point(strap, new THREE.Vector3(0, 1, 0));
          expect(end.distanceTo(new THREE.Vector3(...frame.axle))).toBeLessThan(1e-8);
          samples.push([...strap.matrixWorld.elements]);
        }
        expect(samples[0]).not.toEqual(samples[1]);
        expect(samples[3]).toEqual(samples[0]);
      }
      expect(geometry).toEqual(snapshot);
    } finally { hardware.dispose(); }
  });
  it('hits at immutable kick times with continuous preparation/recovery and seek-order independence', () => {
    const times = [1, 1.12, 2], queries = [.3,.94,1,1.04,1.12,1.3,2,3];
    const expected = queries.map(time => kickMechanismAmount(times,time));
    expect(times.map(time => kickMechanismAmount(times,time))).toEqual([1,1,1]);
    expect(kickMechanismAmount(times,.3)).toBe(0);
    for (let i=queries.length-1;i>=0;i--) expect(kickMechanismAmount(times,queries[i])).toBe(expected[i]);
    expect(kickMechanismAmount(times,.999999)).toBeCloseTo(1,7);
    expect(kickMechanismAmount(times,1.000001)).toBeCloseTo(1,7);
  });
  it('extracts footboard pitch from semantic tool quaternions without avatar bone conventions', () => {
    const pose = new Float32Array(77), pitch = -.18;
    pose.set(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),pitch).toArray(),65);
    expect(pedalPitchFromPose(pose,2)).toBeCloseTo(pitch,7);
    expect(pedalPitchFromPose(undefined,2)).toBe(0);
  });
  it('inverts the lower hat and moves only its upper surface along the shared shaft', () => {
    const kit = structuredClone(DEFAULT_KIT), piece = kit.find(piece=>piece.id==='hihat')!;
    const model = createPieceModel(piece,resolvePieceVisual('studio',piece.id),'studio',kit,false);
    const lower = model.root.getObjectByName('HiHatBottom')!;
    const bottom = lower.children[0];
    expect(new THREE.Vector3(0,1,0).applyQuaternion(bottom.quaternion).y).toBeCloseTo(-1,7);
    piece.geometry = measureInstrumentGeometry(model.root,piece,'procedural');
    const hardware = new KitHardwareLayer(), geometry = solveKitGeometry(kit); hardware.setGeometry(kit,geometry);
    const mechanism = new KitMechanismLayer(hardware.root,[{id:piece.id,root:model.root}],geometry);
    model.root.updateMatrixWorld(true);
    const initialTop = model.cymbal!.getWorldPosition(new THREE.Vector3()), initialBottom = lower.getWorldPosition(new THREE.Vector3());
    mechanism.apply(1,.7); model.root.updateMatrixWorld(true);
    expect(model.cymbal!.getWorldPosition(new THREE.Vector3()).y-initialTop.y).toBeCloseTo(.025*.7,7);
    expect(lower.getWorldPosition(new THREE.Vector3()).distanceTo(initialBottom)).toBeLessThan(1e-9);
    mechanism.apply(0,0); model.root.updateMatrixWorld(true);
    expect(model.cymbal!.getWorldPosition(new THREE.Vector3()).distanceTo(initialTop)).toBeLessThan(1e-9);
    hardware.dispose();disposeModel(model.root);
  });
  it('brings the rendered beater surface to the measured batter contact at a source kick', () => {
    const kit = structuredClone(DEFAULT_KIT), geometry = solveKitGeometry(kit), hardware = new KitHardwareLayer();
    const stage = new THREE.Group();stage.scale.x=-1;stage.add(hardware.root);hardware.setGeometry(kit,geometry);
    const mechanism = new KitMechanismLayer(hardware.root,[],geometry), hit = {instrument:'kick',limb:3,time:1} as Hit;
    mechanism.setHits([hit]);mechanism.apply(1,0);
    const expected = mechanism.contact('kick')!.point, actual = mechanism.actualContact('kick')!;
    expect(new THREE.Vector3(...actual).distanceTo(new THREE.Vector3(...expected))).toBeLessThan(1e-8);
    // Inspect independent rendered vertices: a correctly placed contact marker
    // must not conceal a smaller beater mesh floating short of the batter head.
    const beater = hardware.root.getObjectByName('KickBeaterPivot')!;
    let surfaceDistance = Infinity;
    beater.traverse(node => {
      if (!(node instanceof THREE.Mesh)) return;
      const positions = node.geometry.getAttribute('position');
      for (let i = 0; i < positions.count; i++) {
        const point = hardware.root.worldToLocal(new THREE.Vector3().fromBufferAttribute(positions, i).applyMatrix4(node.matrixWorld));
        surfaceDistance = Math.min(surfaceDistance, point.distanceTo(new THREE.Vector3(...expected)));
      }
    });
    expect(surfaceDistance).toBeLessThan(1e-7);
    mechanism.apply(0,0);expect(mechanism.actualContact('kick')).not.toEqual(actual);
    mechanism.apply(1,0);expect(mechanism.actualContact('kick')).toEqual(actual);
    const rebound = new KitMechanismLayer(hardware.root,[],geometry);
    rebound.setHits([hit]); rebound.apply(1,0);
    const markers: THREE.Object3D[] = []; hardware.root.traverse(node => { if(node.name==='BeaterSurfaceContact') markers.push(node); });
    expect(markers).toHaveLength(1);
    hardware.dispose();
  });
  it('preserves planning-axis displacement under reflected, rotated and nonuniform authored parents', () => {
    const kit = structuredClone(DEFAULT_KIT), geometry = solveKitGeometry(kit), frame = geometry.mechanisms!.find(frame=>frame.kind==='hihat')!;
    frame.motionAxis = [1,0,0]; frame.maxOpening = .025;
    const stage = new THREE.Group(); stage.scale.x=-1;
    const hardware = new THREE.Group(), body = new THREE.Group(), authored = new THREE.Group(), top = new THREE.Object3D();
    stage.add(hardware,body); body.add(authored); authored.add(top);
    authored.rotation.set(.3,.2,.4); authored.scale.set(2,3,4); top.position.set(.1,.2,.3); top.userData.mechanismRole='hihatTop';
    stage.updateMatrixWorld(true);
    const start = hardware.worldToLocal(top.getWorldPosition(new THREE.Vector3()));
    const layer = new KitMechanismLayer(hardware,[{id:frame.pieceId,root:body}],geometry);
    layer.apply(0,1); stage.updateMatrixWorld(true);
    const end = hardware.worldToLocal(top.getWorldPosition(new THREE.Vector3()));
    expect(end.sub(start).distanceTo(new THREE.Vector3(.025,0,0))).toBeLessThan(1e-10);
  });
});
