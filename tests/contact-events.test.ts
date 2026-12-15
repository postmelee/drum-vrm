import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { rigContactMarker, shoulderContact, shaftElevationDegrees, contactFeedbackEvents, latestContactEvent, measurePlannedContact, pairedShaftContact, resolveContactEvent, sampleHihatOpening } from '../src/contact-events';
import { applyHitResponse, bindHitResponse, createContactResponseTrack, evaluateHitResponse, placeContactMarker } from '../src/hit-response';
import type { ContactEvent, HihatMotionTrack, KitPiece, PerformancePlan } from '../src/types';

const event = (changes: Partial<ContactEvent> = {}): ContactEvent => ({
  version: 1, id: 'hit:0:edge', sourceEventId: '1:1', hitId: 0, time: 1, timeUs: 1_000_000,
  velocity: 100, limb: 0, toolPart: 'stickTip', role: 'primary', pieceId: 'snare', surfaceId: 'edge',
  frame: 'pieceReference', localPoint: [.1, 0, -.04], localNormal: [0, 1, 0], mechanismOffset: [0, 0, 0], status: 'planned', ...changes,
});
const piece: KitPiece = { id: 'snare', label: 'Snare', position: [.2, .7, .5], radius: .16,
  geometry: { version: 1, source: 'procedural', referenceRadius: .2,
    body: { center: [0, -.06, 0], halfExtents: [.2, .06, .2] }, surface: { center: [0, 0, 0], normal: [0, 1, 0], radius: .2 } } };
const plan = (events: ContactEvent[]): PerformancePlan => ({ schemaVersion: 2, duration: 2, hits: [], contactEvents: events, kit: [piece], diagnostics: [], tempoCount: 1 });

it('measures the supported bead section from the actual shaft and reflected head normal', () => {
  const e = event({ toolPart: 'stickBead', localNormal: [.6, .8, 0] });
  const sample = { limb: 0, actual: [.2, .8, .5] as [number, number, number], shaftDirection: [0, 0, 1] as [number, number, number] };
  const bead = rigContactMarker(e, [sample])!;
  expect(bead[0]).toBeCloseTo(.2 + .6 * .00465, 9);
  expect(bead[1]).toBeCloseTo(.8 - .8 * .00465, 9);
  expect(bead[2]).toBeCloseTo(.5 - .014, 9);
  expect(rigContactMarker(e, [{ ...sample, shaftDirection: undefined }])).toBeNull();
  expect(rigContactMarker({ ...e, localNormal: null }, [sample])).toBeNull();
  expect(shaftElevationDegrees(e, [piece], [0, 0, 1])).toBe(0);
});

describe('semantic contact display boundary', () => {
  it('uses the resolved region and reference scaling instead of the piece center', () => {
    const result = resolveContactEvent(event(), [piece])!;
    expect(result.position[0]).toBeCloseTo(.28, 12); expect(result.position[1]).toBe(.7); expect(result.position[2]).toBeCloseTo(.468, 12);
    expect(result.position).not.toEqual(piece.position);
    expect(resolveContactEvent(event({ pieceId: 'absent' }), [piece])).toBeNull();
  });
  it('distinguishes pedal pressure from beater impact and does not fake unassigned strikes', () => {
    const events = [event({ id: 'sole', pieceId: 'kick', limb: 3, toolPart: 'sole', surfaceId: 'pedal' }),
      event({ id: 'beater', pieceId: 'kick', limb: 3, toolPart: 'beater', role: 'mechanism', surfaceId: 'batter' }),
      event({ id: 'missed', status: 'unassigned', limb: null }),
      event({ id: 'cue', pieceId: null, frame: 'world', role: 'pairedTool', localNormal: null }), event()];
    expect(contactFeedbackEvents(plan(events), 'kick').map(value => value.id)).toEqual(['beater']);
    expect(contactFeedbackEvents(plan(events), 'snare').map(value => value.id)).toEqual(['hit:0:edge']);
    const silent = createContactResponseTrack(events.filter(value => ['sole', 'missed', 'cue'].includes(value.id)), 'snare');
    expect(silent.anchors).toHaveLength(0);
  });
  it('retains a distinct measurement of intended contact and actual rendered marker', () => {
    const measured = measurePlannedContact(event(), [piece], [.28, .71, .468])!;
    expect(measured.errorMeters).toBeCloseTo(.01, 12);
    expect(measured.normalErrorMeters).toBeCloseTo(.01, 12);
    expect(measured.tangentErrorMeters).toBeCloseTo(0, 12);
    expect(measured.scope).toBe('actual-marker-to-planned-contact');
    expect(measured.status).toBe('planned');
  });
  it('anchors a small marker in the surface normal without inheriting model scale', () => {
    const root = new THREE.Group(), scaled = new THREE.Group(); scaled.scale.setScalar(2); root.add(scaled);
    const marker = new THREE.Mesh(new THREE.RingGeometry(.08, .1), new THREE.MeshBasicMaterial()); scaled.add(marker);
    placeContactMarker(marker, root, [.3, .8, .5], [0, .6, -.8]); root.updateMatrixWorld(true);
    expect(marker.parent).toBe(root); expect(marker.scale.toArray()).toEqual([1, 1, 1]);
    marker.position.toArray().forEach((value, axis) => expect(value).toBeCloseTo([.3, .8018, .4976][axis], 12));
    expect(new THREE.Vector3(0, 0, 1).applyQuaternion(marker.quaternion).distanceTo(new THREE.Vector3(0, .6, -.8))).toBeLessThan(1e-12);
    expect(marker.geometry.parameters.outerRadius).toBe(.026);
  });
  it('preserves the current impact point while responding around a changed articulation', () => {
    const root = new THREE.Group(), body = new THREE.Mesh(new THREE.SphereGeometry(.01), new THREE.MeshBasicMaterial());
    body.position.set(.3, .8, .5); body.userData.hitResponseRole = 'surface'; root.add(body);
    const binding = bindHitResponse(root, [.2, .8, .5]);
    applyHitResponse(binding, { scale: 1.02, tiltX: .03, tiltZ: -.01 }, [.3, .8, .5]); root.updateMatrixWorld(true);
    expect(body.getWorldPosition(new THREE.Vector3()).distanceTo(new THREE.Vector3(.3, .8, .5))).toBeLessThan(1e-12);
    applyHitResponse(binding, { scale: 1, tiltX: 0, tiltZ: 0 }); root.updateMatrixWorld(true);
    expect(body.getWorldPosition(new THREE.Vector3()).distanceTo(new THREE.Vector3(.3, .8, .5))).toBeLessThan(1e-12);
  });
});

describe('shared upper hi-hat time track', () => {
  const track: HihatMotionTrack = { travelMeters: .025, anchors: [{ time: 0, opening: 0 }, { time: .1, opening: .2 }, { time: .12, opening: 0 }] };
  it('matches the Rust endpoint/midpoint contract in any seek order', () => {
    const cases = [[.1, .2], [0, 0], [.12, 0], [.05, .1], [.11, .1], [2, 0]];
    for (const [time, expected] of [...cases, ...[...cases].reverse()]) expect(sampleHihatOpening(track, time)).toBeCloseTo(expected, 12);
  });
  it('includes openness once at impact and follows the closing surface afterward', () => {
    const hat: KitPiece = { id: 'hihat', label: 'Hat', position: [0, 1, 0], radius: .2 };
    const contact = event({ pieceId: 'hihat', time: .1, localPoint: [0, .005, 0], mechanismOffset: [0, .005, 0] });
    expect(resolveContactEvent(contact, [hat], track)!.position[1]).toBeCloseTo(1.005, 12);
    expect(resolveContactEvent(contact, [hat], track, .12)!.position[1]).toBeCloseTo(1, 12);
    const ordered = [contact, event({ id: 'later', time: 2 })];
    expect(latestContactEvent(ordered, .1)?.id).toBe(contact.id); expect(latestContactEvent(ordered, .5)).toBeNull();
    const response = createContactResponseTrack([contact], 'hihat');
    const settings = { enabled: true, strength: .65 };
    const { scale, tiltX, tiltZ } = evaluateHitResponse(response, .1, settings);
    expect(scale).toBe(1);
    expect(Math.hypot(tiltX, tiltZ)).toBe(0);
  });
  it('honors an explicit surface translation and keeps unknown measured surfaces fixed', () => {
    const hat: KitPiece = { ...structuredClone(piece), id: 'hihat' };
    const fixed = event({ pieceId: 'hihat', localPoint: [0, 0, 0], time: .1 });
    expect(resolveContactEvent(fixed, [hat], track)!.position).toEqual(hat.position);
    hat.geometry!.surface.motion = { kind: 'translation', axis: [0, .6, .8], travelMeters: .02 };
    const moving = event({ ...fixed, localPoint: [0, .003, .004], mechanismOffset: [0, .0024, .0032] });
    expect(resolveContactEvent(moving, [hat], track, .12)!.position).toEqual(hat.position);
    resolveContactEvent(moving, [hat], track)!.position.forEach((value, axis) => expect(value).toBeCloseTo(hat.position[axis] + [0, .0024, .0032][axis], 12));
  });
});


describe('actual crossed-shaft contact markers', () => {
  const samples = () => [
    { limb: 0, shaftMidpoint: [0, -.0060005, 0] as [number, number, number], shaftDirection: [1, 0, 1] as [number, number, number] },
    { limb: 1, shaftMidpoint: [0, .0060005, 0] as [number, number, number], shaftDirection: [-1, 0, 1] as [number, number, number] },
  ];
  it('measures both cylinder surfaces at the physical midpoint, not the tip or plan', () => {
    expect(pairedShaftContact(samples(), 0)![1]).toBeCloseTo(-.0000005, 12);
    expect(pairedShaftContact(samples(), 1)![1]).toBeCloseTo(.0000005, 12);
    const moved = samples(); moved[1].shaftMidpoint[1] += .01;
    expect(pairedShaftContact(moved, 1)![1]).toBeCloseTo(.0100005, 12);
  });
  it('follows actual shaft rotation and translation in either reflected coordinate basis', () => {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(.25, .7, -.3));
    const transform = (v: number[], point: boolean) => {
      const r = new THREE.Vector3(...v).applyQuaternion(q);
      if (point) r.add(new THREE.Vector3(.4, 1.1, -.3));
      return r.toArray() as [number, number, number];
    };
    for (const reflect of [false, true]) {
      const input = samples().map(s => ({ ...s, shaftMidpoint: transform(s.shaftMidpoint, true), shaftDirection: transform(s.shaftDirection, false) }));
      if (reflect) for (const sample of input) { sample.shaftMidpoint[0] *= -1; sample.shaftDirection[0] *= -1; }
      for (const limb of [0, 1]) {
        const expected = transform(pairedShaftContact(samples(), limb)!, true);
        if (reflect) expected[0] *= -1;
        pairedShaftContact(input, limb)!.forEach((value, axis) => expect(value).toBeCloseTo(expected[axis], 12));
      }
    }
  });
  it('reports unavailable markers for missing or near-parallel shafts', () => {
    expect(pairedShaftContact(samples().slice(0, 1), 0)).toBeNull();
    expect(pairedShaftContact([{ limb: 0 }, { limb: 1 }], 0)).toBeNull();
    const parallel = samples(); parallel[1].shaftDirection = [...parallel[0].shaftDirection];
    expect(pairedShaftContact(parallel, 0)).toBeNull();
    parallel[1].shaftDirection[1] = 1e-12;
    expect(pairedShaftContact(parallel, 0)).toBeNull();
    expect(pairedShaftContact(samples(), 2)).toBeNull();
  });
});

describe('rendered shoulder contact and signed shaft elevation', () => {
  const lip = event({ toolPart: 'stickShoulder', pieceId: 'openHat', localNormal: [.6, .8, 0] });
  it('measures the tapered shoulder from the actual reflected marker, independent of the intended point', () => {
    const actual: [number, number, number] = [-.0036, .0048, .07];
    const shaftDirection: [number, number, number] = [0, 0, 1];
    const contact = shoulderContact(lip, { actual, shaftDirection })!;
    expect(Math.hypot(...contact)).toBeLessThan(1e-10);
    const markers = [{limb: 0, actual, shaftDirection}];
    expect(rigContactMarker(lip, markers)).toEqual(contact);
    expect(rigContactMarker(event(), markers)).toEqual(actual);
    expect(rigContactMarker(event({toolPart:'beater'}), markers)).toBeNull();
    expect(rigContactMarker({...lip,status:'unassigned'}, markers)).toBeNull();
    expect(shoulderContact(lip, { actual })).toBeNull();
    expect(shoulderContact(lip, { actual, shaftDirection: [-.6,.8,0] })).toBeNull();
    const error = shoulderContact(lip, { actual, shaftDirection: [.2,0,1] })!;
    expect(Math.hypot(...error)).toBeGreaterThan(.01);
  });
  it('tracks the upper plate once as the pedal closes', () => {
    const e = { ...lip, mechanismOffset: [0,.025,0] as [number, number, number] };
    const kit: KitPiece[] = [{...piece, id: 'openHat', geometry: undefined}];
    const track = {travelMeters:.025, anchors:[{time:1, opening:1},{time:2, opening:0}]};
    expect(resolveContactEvent(e, kit, track, 1)!.position[1]).toBeCloseTo(.7);
    expect(resolveContactEvent(e, kit, track, 2)!.position[1]).toBeCloseTo(.675);
  });
  it('reports the shaft against the played plane, with no angle for a pedal or unknown axis', () => {
    expect(shaftElevationDegrees(event(), [piece], [0,-1,1])).toBeCloseTo(-45);
    expect(shaftElevationDegrees(event({toolPart:'sole'}), [piece], [0,1,1])).toBeNull();
    expect(shaftElevationDegrees(event(), [piece])).toBeNull();
    const tilted = structuredClone(piece);
    tilted.geometry!.surface.radialProfile = {origin:[0,0,0], rotation:[0,0,Math.sin(Math.PI/12),Math.cos(Math.PI/12)], points:[[0,0],[.1,-.02]]};
    expect(shaftElevationDegrees({...lip,pieceId:piece.id}, [tilted], [1,0,0])).toBeCloseTo(30);
  });
});
