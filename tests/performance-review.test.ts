import { describe, expect, it } from 'vitest';
import { createReviewSnapshot, reviewDiagnostics, reviewOrder, reviewTimes, summarizePoseReview, summarizeProxyReview } from '../src/performance-review';
import type { PerformancePlan, PoseInspection, RigProfile } from '../src/types';
import { POSE_CLEARANCE_TOLERANCE_METERS } from '../src/review-clearance';

const plan = { schemaVersion: 2, duration: .2, hits: [{ id: 0, time: .123456, limb: null, tick: 10, track: 0, channel: 9, note: 38, velocity: 80, instrument: 'snare', target: [0, 1, 0] }], sourceEvents: [{ id: 'private-note', track: 0, eventIndex: 0, tick: 0, timeUs: 0, channel: 9, message: { kind: 'noteOn', key: 75, velocity: 90 } }], interpretations: [{ sourceEventId: 'private-note', kind: 'unmapped' }], kit: [], tempoCount: 1, diagnostics: [{ code: 'unmapped', message: 'Private source detail' }] } as PerformancePlan;

describe('local performance review', () => {
  it('counts either physical tool warning alone and keeps both discoverable beyond 100 diagnostics', () => {
    const tools = ['TOOL_EQUIPMENT_PATH_CLEARANCE','TOOL_PAIR_PATH_CLEARANCE']
      .map((code, i) => ({code, message:'overlap', time:120+i}));
    for (const tool of tools) expect(reviewDiagnostics([tool]).pathWarnings).toBe(1);
    const diagnostics = [
      {code:'UNMAPPED_NOTE',message:'source'},
      ...Array.from({length:110}, (_, time) => ({code:'COUNT_IN_GESTURE_UNAVAILABLE',message:'cue',time})),
      ...tools, {code:'BODY_PATH_CLEARANCE',message:'advisory'},
    ];
    const {pathWarnings,details} = reviewDiagnostics(Object.freeze(diagnostics));
    expect(pathWarnings).toBe(113);
    expect(details).toHaveLength(100);
    expect(details.slice(0,3)).toEqual([diagnostics[1],...tools]);
    expect(new Set(details).size).toBe(details.length);
  });
  it('keeps ordinary torso penetration separate from large costume advisories and missing old evidence', () => {
    const sample:PoseInspection={scope:'skeletal-proxies',torsoClearanceMeters:-.2,armClearanceMeters:-.1,stickClearanceMeters:.01,boneLengthErrorMeters:0,poseFloats:77};
    expect(summarizeProxyReview([0],[sample]).upperBodyCoreSamples).toBeUndefined();
    const clear={...sample,upperBodyCoreClearanceMeters:.003};
    expect(summarizeProxyReview([0,.1],[clear,{...clear,upperBodyCoreClearanceMeters:-.01}])).toMatchObject({upperBodyCoreSamples:2,upperBodyCoreIntersectingSamples:1,upperBodyCoreMinimumMeters:-.01,firstUpperBodyCoreIntersectionSeconds:.1});
    expect(()=>summarizeProxyReview([0],[{...clear,upperBodyCoreClearanceMeters:NaN}])).toThrow(/Invalid/);
  });
  it('samples exact impacts/preparation as well as regular times', () => {
    const times = reviewTimes(plan);
    expect(times).toContain(.123456);
    expect(times).toContain(.123456 - .06);
    expect(times[0]).toBe(-.5);
    expect(times.at(-1)).toBe(.45);
    expect(new Set(times).size).toBe(times.length);
  });
  it('includes explicit count-in contact, approach and recovery without adding unmapped cues', () => {
    const cuePlan={...plan,duration:2,interpretations:[{sourceEventId:'private-note',kind:'countIn'}],sourceEvents:[{...plan.sourceEvents![0],timeUs:712345}]} as PerformancePlan;
    const times=reviewTimes(cuePlan);
    for(const time of [.712345,.712345-.22,.712345+.22,2.25])expect(times).toContain(time);
    expect(reviewTimes({...cuePlan,interpretations:[]})).not.toContain(.712345);
  });
  it('compares shuffled absolute-time evaluation and detects history-dependent or invalid poses', () => {
    const times = reviewTimes(plan), order = reviewOrder(times.length);
    expect(order).not.toEqual(times.map((_, index) => index));
    expect([...order].sort((a,b) => a-b)).toEqual(times.map((_, index) => index));
    const ordered = times.map(time => Float32Array.of(time, time * 2));
    const shuffled = [...ordered].map(frame => frame.slice());
    expect(summarizePoseReview(times, ordered, shuffled)).toMatchObject({ maxOrderDifference: 0, nonfiniteValues: 0 });
    shuffled[2][0] += .25; shuffled[3][1] = NaN;
    const result = summarizePoseReview(times, ordered, shuffled);
    expect(result.maxOrderDifference).toBeCloseTo(.25, 7);
    expect(result.nonfiniteValues).toBe(1);
  });
  it('keeps private note streams and diagnostic text out of a downloaded aggregate report', () => {
    const prepared = {tracks:[0], channel:9, omittedSourceEventIds:['private-note']};
    const draft = {tracks:[1], channel:'all'};
    const report = createReviewSnapshot(plan, { id: 'local-rig' } as RigProfile, prepared, { fitState: 'manual', selection:draft }, { pose: [1,2,3] });
    prepared.tracks[0] = 5;
    expect(report.setup.selection).toEqual({tracks:[0],channel:'9'});
    expect(createReviewSnapshot(plan, report.profile, {tracks:[0],channel:null}, {}, {}).setup.selection.channel).toBe('all');
    expect(report.interpretation).toMatchObject({ unassignedHits: 1, diagnosticCounts: { unmapped: 1 } });
    const json = JSON.stringify(report);
    expect(json).not.toContain('private-note');
    expect(json).not.toContain('Private source detail');
    expect(json).not.toContain('"key":75');
  });
  it('records the first proxy intersection separately from pose determinism', () => {
    const sample: PoseInspection={scope:'skeletal-proxies',torsoClearanceMeters:.02,armClearanceMeters:.03,stickClearanceMeters:.01,boneLengthErrorMeters:1e-7,poseFloats:77};
    const result=summarizeProxyReview([0,.1,.2],[sample,{...sample,armClearanceMeters:-.01},{...sample,stickClearanceMeters:-.02}]);
    expect(result).toMatchObject({ firstIntersectionSeconds:.1,intersectingSamples:2,armsMinimumMeters:-.01,sticksMinimumMeters:-.02 });
    expect(()=>summarizeProxyReview([0],[{...sample,torsoClearanceMeters:NaN}])).toThrow(/Invalid/);
    expect(summarizeProxyReview([0],[{...sample,equipmentClearanceMeters:-.008,crossClearanceMeters:.02}])).toMatchObject({intersectingSamples:1,equipmentMinimumMeters:-.008,crossMinimumMeters:.02});
    expect(()=>summarizeProxyReview([0],[{...sample,crossClearanceMeters:NaN}])).toThrow(/Invalid/);
  });
  it('separates advisory body overlaps from whole-stick equipment and pair failures', () => {
    const sample:PoseInspection={scope:'skeletal-proxies',torsoClearanceMeters:-.04,armClearanceMeters:-.01,stickClearanceMeters:.01,equipmentClearanceMeters:-.02,boneLengthErrorMeters:0,poseFloats:77,toolEquipmentClearanceMeters:.003,toolPairClearanceMeters:.01};
    expect(summarizeProxyReview([0],[sample])).toMatchObject({intersectingSamples:1,toolSamples:1,toolIntersectingSamples:0,firstToolIntersectionSeconds:null});
    expect(summarizeProxyReview([0,.1,.2],[sample,{...sample,toolEquipmentClearanceMeters:-.004},{...sample,toolPairClearanceMeters:-.003}])).toMatchObject({toolSamples:3,toolIntersectingSamples:2,firstToolIntersectionSeconds:.1,toolEquipmentMinimumMeters:-.004,toolPairMinimumMeters:-.003});
    for(const field of ['toolEquipmentClearanceMeters','toolPairClearanceMeters'] as const)expect(()=>summarizeProxyReview([0],[{...sample,[field]:NaN}])).toThrow(/Invalid/);
    const {toolEquipmentClearanceMeters,toolPairClearanceMeters,...legacy}=sample;
    expect(summarizeProxyReview([0],[legacy]).toolIntersectingSamples).toBeUndefined();
    expect(summarizeProxyReview([0,.1],[{...legacy,toolEquipmentClearanceMeters:.003},{...legacy,toolPairClearanceMeters:.01}])).toMatchObject({toolSamples:0,toolIntersectingSamples:0,toolEquipmentMinimumMeters:.003,toolPairMinimumMeters:.01});
  });
  it('retains f32 tangent roundoff while counting physical penetrations beyond the packing tolerance', () => {
    // A point exactly on an authored 1.2m surface moves slightly past it when
    // packed for rendering. This must not become a whole-stick collision.
    const tangentClearance = 1.2 - Math.fround(1.2);
    expect(tangentClearance).toBeLessThan(0);
    const sample:PoseInspection={scope:'skeletal-proxies',torsoClearanceMeters:.02,armClearanceMeters:.03,stickClearanceMeters:.01,boneLengthErrorMeters:0,poseFloats:77,toolEquipmentClearanceMeters:tangentClearance,toolPairClearanceMeters:tangentClearance};
    const tangent=summarizeProxyReview([0],[sample]);
    expect(tangent).toMatchObject({packingToleranceMeters:POSE_CLEARANCE_TOLERANCE_METERS,toolSamples:1,toolIntersectingSamples:0,firstToolIntersectionSeconds:null,toolEquipmentMinimumMeters:tangentClearance,toolPairMinimumMeters:tangentClearance});
    const boundary={...sample,toolEquipmentClearanceMeters:-POSE_CLEARANCE_TOLERANCE_METERS};
    expect(summarizeProxyReview([0],[boundary]).toolIntersectingSamples).toBe(0);
    const result=summarizeProxyReview([0,.1,.2,.3],[sample,boundary,{...sample,toolEquipmentClearanceMeters:-4e-6},{...sample,toolPairClearanceMeters:-.001}]);
    expect(result).toMatchObject({toolSamples:4,toolIntersectingSamples:2,firstToolIntersectionSeconds:.2,toolEquipmentMinimumMeters:-4e-6,toolPairMinimumMeters:-.001});
  });
});
