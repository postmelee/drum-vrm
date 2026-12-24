import { readFileSync } from 'node:fs';
import { beforeAll, expect, it } from 'vitest';
import { makeDemo, makeInterpretationDemo } from '../src/demo';
import { createMeasuredInstrumentBody } from '../src/instrument-body';
import { disposeModel, resolvePieceVisual } from '../src/model-procedural';
import { sampleHihatOpening, resolveContactEvent, rigContactMarker, shoulderContact } from '../src/contact-events';
import { fittedCalibration } from '../src/automatic-fit';
import { DEFAULT_KIT } from '../src/kit-default';
import { fit_kit, initSync, inspect_midi, plan_midi, Performance } from '../src/wasm/drum_engine';
import { createRestRigPose, legacyPositionToNative, NativeHumanoidRigAdapter, stickGripSlide } from '../src/rig-humanoid';
import { SharedHumanoidRigAdapter } from '../src/rig-shared';
import { STICK_PROFILE } from '../src/stick-geometry';
import { outputFrameCount, pieceInstrument, type Hit, type KitFitProposal, type MidiInfo, type PerformancePlan, type PoseInspection, type Selection } from '../src/types';
import { WASM_FULL_SCORE_MS } from './wasm-integration';

beforeAll(() => {
  initSync({ module: readFileSync(new URL('../src/wasm/drum_engine_bg.wasm', import.meta.url)) });
});

it('the authored interpretation study preserves source notes while making count-in and pedal intent explicit', () => {
  const bytes = makeInterpretationDemo();
  const info = JSON.parse(inspect_midi(bytes)) as MidiInfo;
  expect(info.tracks[1].noteCount).toBe(91);
  expect(info.tracks[1].channels).toEqual([0]);
  const literal = new Performance(bytes, JSON.stringify({ tracks: [1], channel: 0, mappingProfile: 'logicDkdGm', countInNote75: true }));
  const interpreted = new Performance(bytes, JSON.stringify({ tracks: [1], channel: 0, mappingProfile: 'logicDkdGm', countInNote75: true, hihatPolicy: 'shortOpenClose', hihatOpenness: .2 }));
  try {
    const sourcePlan = JSON.parse(literal.plan_json()) as PerformancePlan;
    const plan = JSON.parse(interpreted.plan_json()) as PerformancePlan;
    expect(plan.duration).toBeCloseTo(8, 4);
    expect(plan.sourceEvents).toEqual(sourcePlan.sourceEvents);
    expect(plan.interpretations?.filter(event => event.kind === 'countIn')).toHaveLength(3);
    expect(plan.controls).toHaveLength(6);
    expect(plan.hits).toHaveLength(82);
    expect(plan.hits.filter(hit => hit.note === 32)[0].articulation).toBe('rimshotEdge');
    expect(new Set(plan.hits.filter(hit => hit.instrument === 'crash').map(hit => hit.pieceId))).toEqual(new Set(['crash', 'crashRight']));
    expect(plan.diagnostics.filter(diagnostic => diagnostic.code === 'UNMAPPED_NOTE')).toHaveLength(0);
    for (const control of plan.controls ?? []) {
      expect(interpreted.evaluate_hihat_at(control.openTimeUs / 1e6)).toBeCloseTo(.2, 9);
      expect(interpreted.evaluate_hihat_at(control.timeUs / 1e6)).toBe(0);
      expect(plan.hits.some(hit => hit.sourceEventId === control.sourceEventId)).toBe(false);
    }
  } finally { literal.free(); interpreted.free(); }
});

it('the original 30-second demo crosses the actual WASM boundary with complete expected events', () => {
  const bytes = makeDemo();
  const info = JSON.parse(inspect_midi(bytes)) as MidiInfo;
  expect(info.format).toBe(1);
  expect(info.ppq).toBe(480);
  expect(info.suggestedTracks).toEqual([1]);
  expect(info.tracks[1].channels).toEqual([9]);
  // 54 ordinary beats × 3 hits + 6 fill beats × 4 hits + 4 extra kicks + 3 pedal hits.
  expect(info.tracks[1].noteCount).toBe(193);
  const performance = new Performance(bytes, JSON.stringify({ tracks: [1], channel: 9 }));
  try {
    const plan = JSON.parse(performance.plan_json()) as PerformancePlan;
    expect(plan.duration).toBe(30);
    expect(plan.hits).toHaveLength(193);
    expect(plan.hits[0].time).toBe(0);
    expect(plan.hits.every(hit => hit.channel === 9 && hit.velocity > 0 && hit.time < 30)).toBe(true);
    expect(new Set(plan.hits.map(hit => hit.instrument))).toEqual(new Set([
      'kick', 'snare', 'hihat', 'openHat', 'pedalHat', 'crash', 'tomHigh', 'tomMid', 'tomLow',
    ]));
    expect(outputFrameCount(plan)).toBe(923);
    const pose = performance.evaluate_at(0);
    expect(pose).toHaveLength(57);
    expect(pose.every(Number.isFinite)).toBe(true);
    // The JS array is owned; another evaluation must not overwrite an earlier pose.
    const original = Array.from(pose);
    performance.evaluate_at(15);
    expect(Array.from(pose)).toEqual(original);
  } finally {
    performance.free();
  }
});

// Fitting depends on the body and equipment, not MIDI events. The browser
// measures the selected model before fitting; use that same geometry boundary
// here rather than repeatedly solving the legacy absent-geometry fallback.
const nativeFits = new Map<string, KitFitProposal>();
function measuredNativeFit(rig: NativeHumanoidRigAdapter, kit: PerformancePlan['kit']) {
  const measured = structuredClone(kit);
  for (const piece of measured) {
    if (['openHat', 'pedalHat'].includes(piece.id)) continue;
    const built = createMeasuredInstrumentBody(piece, resolvePieceVisual('studio', piece.id), 'studio', measured);
    try { piece.geometry = built.geometry; }
    finally { disposeModel(built.root); }
  }
  measured.find(piece => piece.id === 'openHat')!.geometry = structuredClone(measured.find(piece => piece.id === 'hihat')!.geometry);
  // Native startup retains its authored reference seat. Imported avatars have
  // a separate automatic-seat path; silently lowering the native fixture here
  // would exercise a different performance from the browser's reference rig.
  const seat = rig.getCalibration(), initialProfile = rig.setCalibration(seat, measured);
  const profile = JSON.stringify(initialProfile);
  const key = JSON.stringify([profile, measured]);
  let proposal = nativeFits.get(key);
  if (!proposal) {
    proposal = JSON.parse(fit_kit(profile, JSON.stringify(measured))) as KitFitProposal;
    expect(proposal.complete).toBe(true);
  }
  const fittedSeat = fittedCalibration(seat, { kit: proposal.kit, proposal, applied: true, message: '' });
  const candidate = rig.measureCalibration(fittedSeat, proposal.kit);
  expect(rig.getProfile()).toEqual(initialProfile);
  const fittedProfile = rig.setCalibration(fittedSeat, proposal.kit);
  expect(fittedProfile).toEqual(candidate);
  expect(fittedProfile.lengths).toEqual(initialProfile.lengths);
  if (!nativeFits.has(key)) {
    // Repeat against the accepted body/seat/pedal frame, as a subsequent fit
    // request would. Repeating only the original inputs checks determinism.
    const repeated = JSON.parse(fit_kit(JSON.stringify(fittedProfile), JSON.stringify(proposal.kit))) as KitFitProposal;
    expect(repeated.complete).toBe(true);
    expect(repeated.scale).toBe(1);
    expect(repeated.translation).toEqual([0, 0, 0]);
    expect(repeated.seatOffset ?? [0, 0, 0]).toEqual([0, 0, 0]);
    expect(repeated.pieceAdjustments).toEqual([]);
    for (const [index, piece] of repeated.kit.entries()) {
      expect(piece.id).toBe(proposal.kit[index].id);
      expect(piece.radius).toBeCloseTo(proposal.kit[index].radius, 12);
      piece.position.forEach((value, axis) => expect(value).toBeCloseTo(proposal.kit[index].position[axis], 12));
      expect(piece.pedalForward).toEqual(proposal.kit[index].pedalForward);
    }
    nativeFits.set(key, structuredClone(proposal));
  }
  // Each performance owns its layout; hand edits or target preparation in one
  // test must never mutate the fitted fixture reused by a different source.
  return { proposal: structuredClone(proposal), profile: JSON.stringify(fittedProfile) };
}

// Group by physical head across both hands. A rimshot anchors its entire run.
function expectedHeadRadii(plan: PerformancePlan) {
  const radii = new Map<number, number>();
  for (const piece of plan.kit) {
    const geometry = piece.geometry;
    const instrument = pieceInstrument(piece);
    if (!geometry || geometry.surface.radialProfile || !['snare', 'tomHigh', 'tomMid', 'tomLow'].includes(instrument)) continue;
    const radius = geometry.surface.radius * piece.radius / geometry.referenceRadius;
    const hits = plan.hits.filter(h => h.pieceId === piece.id && (h.articulation === 'center' || h.articulation === 'rimshot'));
    for (let start = 0, end = 0; start < hits.length; start = end) {
      end = start + 1;
      while (end < hits.length && hits[end].timeUs! - hits[end - 1].timeUs! <= 450_000) end++;
      const run = hits.slice(start, end);
      if (run.some(h => h.articulation === 'rimshot')) continue;
      const mean = run.reduce((sum, h) => sum + h.velocity, 0) / run.length;
      const fraction = instrument === 'snare' ? (mean < 80 ? .07 : mean < 96 ? .035 : 0) : (mean < 80 ? .035 : 0);
      for (const h of run) radii.set(h.id, Math.min(.012, radius * fraction));
    }
  }
  // The last floor note of each demo fill releases into a crash.
  // The previous floor note still uses its ordinary dynamic center.
  for (const hit of plan.hits) {
    if (hit.instrument !== 'tomLow' || !plan.hits.some(next =>
      next.instrument === 'crash' && next.timeUs! - hit.timeUs! === 125_000)) continue;
    const piece = plan.kit.find(k => k.id === hit.pieceId)!;
    const g = piece.geometry!;
    radii.set(hit.id, .4 * g.surface.radius * piece.radius / g.referenceRadius);
  }
  return radii;
}

function prepareNative(bytes: Uint8Array, selection: Selection, fitted = true) {
  // Match the browser worker: parse first, then prepare once with the measured
  // rig. The legacy constructor has separate coverage above; constructing it
  // here would also solve an unused unmeasured performance before the real one.
  const original = JSON.parse(plan_midi(bytes, JSON.stringify(selection))) as PerformancePlan;
  const rig = new NativeHumanoidRigAdapter();
  let profile = JSON.stringify(rig.getProfile());
  const input = structuredClone(original);
  if (fitted) {
    const fitted = measuredNativeFit(rig, input.kit), proposal = fitted.proposal;
    profile = fitted.profile;
    expect(proposal.complete).toBe(true);
    input.kit = proposal.kit;
    input.hits.forEach(hit => { hit.target = [...proposal.kit.find(piece => piece.id === hit.pieceId)!.position]; });
  }
  // Unmeasured source targets retain anchors plus the physical upper-hat state;
  // a fitted input is explicitly reset and will derive its timed contacts again.
  for (const hit of input.hits) {
    const expected = [...input.kit.find(piece => piece.id === hit.pieceId)!.position];
    if (!fitted && ['hihat', 'openHat'].includes(hit.instrument)) expected[1] += sampleHihatOpening(input.hihatMotion, hit.time) * (input.hihatMotion?.travelMeters ?? 0);
    hit.target.forEach((value, axis) => expect(value).toBeCloseTo(expected[axis], 12));
  }
  const performance = Performance.from_json_with_profile(JSON.stringify(input), profile);
  const plan = JSON.parse(performance.plan_json()) as PerformancePlan;
  const sourceFacts = (hit: Hit) => [hit.sourceEventId, hit.tick, hit.timeUs, hit.time, hit.note, hit.velocity];
  expect(plan.hits.map(sourceFacts)).toEqual(original.hits.map(sourceFacts));
  const headRadii = expectedHeadRadii(plan);
  for (const [index, hit] of plan.hits.entries()) {
    expect([hit.instrument, hit.pieceId]).toEqual([input.hits[index].instrument, input.hits[index].pieceId]);
    const piece = plan.kit.find(piece => piece.id === hit.pieceId)!, geometry = piece.geometry;
    const contact = plan.contactEvents!.find(event => event.hitId === hit.id && event.role === 'primary')!;
    const displacement = contact.mechanismOffset;
    if (!geometry || hit.instrument === 'kick' || hit.instrument === 'pedalHat') {
      // JSON's JS/Rust float round trip can change the last representable bit.
      hit.target.forEach((value, axis) => expect(value).toBeCloseTo(piece.position[axis] + displacement[axis], 12));
    } else if (geometry.surface.radialProfile) {
      const target = resolveContactEvent(contact, plan.kit, plan.hihatMotion)!.position;
      if (contact.toolPart === 'stickShoulder') {
        expect(contact.surfaceId).toBe('edge');
        rig.applyPose(performance.evaluate_rig_at(hit.time));
        const sample = rig.getContactSamples()[hit.limb!];
        const display = legacyPositionToNative(target);
        const measured = shoulderContact(contact, sample)!;
        expect(Math.hypot(...measured.map((value, k) => value - display[k]))).toBeLessThan(1e-6);
        expect(Math.hypot(...sample.actual.map((value, k) => value - display[k]))).toBeGreaterThan(.069);
      } else target.forEach((value, axis) => expect(value).toBeCloseTo(hit.target[axis], 12));
      expect(contact.localNormal?.every(Number.isFinite)).toBe(true);
    } else {
      if (contact.toolPart === 'stickBead') {
        expect(['sideStick', 'rimshot']).toContain(hit.articulation);
        rig.applyPose(performance.evaluate_rig_at(hit.time));
        const samples = rig.getContactSamples(), target = legacyPositionToNative(resolveContactEvent(contact, plan.kit)!.position);
        if (hit.articulation === 'rimshot') {
          hit.target.forEach((v, i) => expect(target[i]).toBeCloseTo(i === 0 ? -v : v, 10));
        }
        const marker = rigContactMarker(contact, samples)!;
        expect(Math.hypot(...marker.map((value, k) => value - target[k]))).toBeLessThan(1e-6);
        expect(Math.hypot(...samples[hit.limb!].actual.map((value, k) => value - target[k]))).toBeGreaterThan(.014);
      }
      const scale = piece.radius / geometry.referenceRadius;
      const center = piece.position.map((value, axis) => value + geometry.surface.center[axis] * scale);
      const delta = hit.target.map((value, axis) => value - center[axis] - displacement[axis]);
      expect(Math.abs(delta.reduce((dot, value, axis) => dot + value * geometry.surface.normal[axis], 0))).toBeLessThan(1e-9);
      expect(Math.hypot(...delta)).toBeLessThanOrEqual(geometry.surface.radius * scale * .95 + 1e-9);
      // The fast floor-tom exits are checked separately from center hits.
      const fraction = ({ bell: .12, inner: .38, outer: hit.instrument === 'ride' ? .64 : .62, edge: .86, rimshotEdge: .86, sideStick: .86, crash: .88, china: .88, splash: .88 } as Record<string, number>)[hit.articulation ?? ""] ?? (['hihat', 'openHat'].includes(hit.instrument) ? .62 : 0);
      expect(Math.hypot(...delta)).toBeCloseTo(headRadii.get(hit.id) ?? geometry.surface.radius * scale * fraction, 10);
    }
  }
  if (fitted) {
    // The worker prepares once, then the main thread restores the prepared
    // motion. Check that boundary instead of solving an unused second song.
    if (!plan.midiHash) throw new Error('Parsed MIDI must retain its source hash');
    const restored = Performance.from_prepared_json(performance.prepared_json(), plan.midiHash, profile);
    try {
      const restoredPlan = JSON.parse(restored.plan_json()) as PerformancePlan;
      expect(restoredPlan.hits).toEqual(plan.hits);
      expect(restoredPlan.contactEvents).toEqual(plan.contactEvents);
      for (const event of plan.contactEvents!.filter(e => e.toolPart === 'stickShoulder' || e.toolPart === 'stickBead').reverse()) {
        expect([...restored.evaluate_rig_at(event.time)]).toEqual([...performance.evaluate_rig_at(event.time)]);
      }
      for (const time of [plan.duration, 0, plan.duration / 2]) {
        expect(Array.from(restored.evaluate_rig_at(time))).toEqual(Array.from(performance.evaluate_rig_at(time)));
      }
    } finally { restored.free(); }
  }
  expect(plan.sourceEvents).toEqual(original.sourceEvents);
  if (fitted) expect(plan.hits.filter(hit => hit.limb === null)).toHaveLength(0);
  return { rig, performance, plan, close() { performance.free(); rig.dispose(); } };
}

// 120 BPM, 480 ticks to the first onset, 24 ticks of sustain.
function snarePhrase(note: number | number[], spacing = 504) {
  const notes = typeof note === 'number' ? [note, note, note, note] : note;
  const track = notes.flatMap((n, i) => {
    const delay = i ? spacing - 24 : 480;
    return [0x80 | (delay >> 7), delay & 0x7f, 0x99, n, 94, 24, 0x89, n, 0];
  });
  return new Uint8Array([
    77, 84, 104, 100, 0, 0, 0, 6, 0, 0, 0, 1, 1, 224,
    77, 84, 114, 107, 0, 0, 0, track.length + 4, ...track, 0, 0xff, 47, 0,
  ]);
}

it('slides a rigid tool through a supported cross-stick run and returns to matched grip on seek', () => {
  const selection: Selection = { tracks: [0], channel: 9, mappingProfile: 'logicDkdGm' };
  for (const note of [37, 40]) {
    const { performance, plan, rig, close } = prepareNative(snarePhrase(note), selection);
    try {
      expect(plan.hits.map(h => h.time)).toEqual([.5, 1.025, 1.55, 2.075]);
      const contacts = plan.hits.map(h =>
        (JSON.parse(performance.inspect_pose_at(h.time)) as PoseInspection).snareHoopContact!);
      const dual = plan.hits.filter((_, i) => contacts[i].dualContact);
      if (note === 40) {
        expect(contacts.every(c => c.butt === undefined)).toBe(true);
        expect(dual.length).toBeGreaterThan(0);
        for (const hit of dual) {
          expect(plan.contactEvents!.find(e => e.hitId === hit.id && e.role === 'primary')?.toolPart).toBe('stickBead');
        }
        continue;
      }
      expect(dual).toHaveLength(4);
      const first = plan.hits[0], limb = first.limb!;
      const event = plan.contactEvents!.find(e => e.hitId === first.id && e.role === 'primary')!;
      const support = legacyPositionToNative(resolveContactEvent(event, plan.kit)!.position);
      const profile = rig.getProfile();
      for (const { butt, gapMeters, headMarker, tipErrorMeters } of contacts) {
        if (!butt) throw new Error('Missing cross-stick measurement');
        expect(headMarker).toBe('stickBead');
        expect(tipErrorMeters).toBeLessThan(1e-6);
        expect(butt.status).toBe('contact');
        expect(butt.gripFromTipMeters).toBeGreaterThan(.07);
        expect(butt.gripFromTipMeters).toBeLessThan(butt.beadGripLimitMeters!);
        expect(butt.distanceFromTipMeters - butt.gripFromTipMeters).toBeCloseTo(.05, 6);
        expect(butt.beadGripLimitMeters).toBeCloseTo(.235974, 5);
        expect(butt.distanceFromTipMeters).toBeGreaterThan(.23);
        expect(butt.distanceFromTipMeters).toBeLessThan(butt.beadGripLimitMeters!);
        expect(Math.abs(butt.gapMeters)).toBeLessThan(1e-6);
        expect(butt.gapMeters).toBeCloseTo(gapMeters, 8);
        const gap = Math.hypot(...butt.stickPoint.map((value, i) => value - butt.hoopPoint[i]));
        expect(gap).toBeCloseTo(butt.gapMeters, 8);
      }
      expect(plan.hits.every(h => h.limb === first.limb && h.articulation === 'sideStick')).toBe(true);
      const shared = new SharedHumanoidRigAdapter(new NativeHumanoidRigAdapter());
      shared.setCalibration(rig.getCalibration(), plan.kit);
      try {
        for (const t of [1.82, 1.025, .7625, .5, 1.55, 1.2875, .55, 2.04, 2.075, 0, .5, 2.5]) {
          const pose = performance.evaluate_rig_at(t);
          const planted = t >= first.time && t <= plan.hits.at(-1)!.time;
          const extension = profile.tipOffsets[limb][2];
          const butt = contacts[0].butt!;
          const slide = stickGripSlide(pose, profile, limb);
          expect(slide).toBeCloseTo(planted ? extension - butt.gripFromTipMeters : 0, 6);
          rig.applyPose(pose);
          shared.applyAt(pose, plan, t);
          for (const samples of [rig.getContactSamples(), shared.getContactSamples()]) {
            const hand = samples[limb];
            expect(hand.errorMeters).toBeLessThan(1e-6);
            const at = (back: number) => hand.actual.map((v,k) => v - back * hand.shaftDirection![k]);
            const mid = at(.5 * (extension + STICK_PROFILE.buttLength));
            expect(Math.hypot(...mid.map((v,k) => v - hand.shaftMidpoint![k]))).toBeLessThan(1e-6);
            if (!planted) continue;
            const marker = rigContactMarker(event, samples)!;
            expect(Math.hypot(...support.map((v,k) => v - marker[k]))).toBeLessThan(1e-6);
            const hoop = legacyPositionToNative(butt.hoopPoint);
            const section = at(butt.distanceFromTipMeters);
            const gap = Math.hypot(...section.map((v,k) => v-hoop[k])) - STICK_PROFILE.terminal.at(-1)![1];
            if (plan.hits.some(h => h.time === t)) expect(Math.abs(gap)).toBeLessThan(1e-6);
            else expect(gap).toBeGreaterThan(.001);
          }
        }
      } finally { shared.dispose(); }
    } finally { close(); }
  }
}, WASM_FULL_SCORE_MS);

it.each([504, 432])('eases into and out of cross-stick between ordinary snare hits spaced %i ticks apart', spacing => {
  const { performance, plan, rig, close } = prepareNative(snarePhrase([38, 37, 37, 38], spacing),
    { tracks: [0], channel: 9, mappingProfile: 'logicDkdGm' });
  try {
    const profile = rig.getProfile();
    const frames = plan.hits.map(h => performance.evaluate_rig_at(h.time));
    const side = plan.hits[1].limb!;
    expect(plan.hits.every(h => h.limb === side)).toBe(true);
    const rate = 240;
    const slides = Array.from({ length: 3 * spacing / 4 + 1 }, (_, i) =>
      stickGripSlide(performance.evaluate_rig_at(plan.hits[0].time + i / rate), profile, side));
    const peak = Math.max(...slides);
    expect(peak).toBeGreaterThan(.12);
    expect(peak).toBeLessThan(.13);
    expect(Math.max(...slides.slice(1).map((x, i) => Math.abs(x - slides[i]) * rate))).toBeLessThan(.7);
    // Leave room for both normal strokes and settle before the first pivot.
    expect(slides[20]).toBe(0);
    expect(slides.at(-21)).toBe(0);
    expect(slides[spacing / 4 - 14]).toBeCloseTo(peak, 6);
    expect(slides[spacing / 2 + 14]).toBeCloseTo(peak, 6);
    for (const i of [3, 1, 2, 0, 2, 3]) {
      const hit = plan.hits[i], limb = hit.limb!;
      const frame = performance.evaluate_rig_at(hit.time);
      expect([...frame]).toEqual([...frames[i]]);
      rig.applyPose(frame);
      const hand = rig.getContactSamples()[limb];
      expect(hand.errorMeters).toBeLessThan(1e-6);
      const inspection = JSON.parse(performance.inspect_pose_at(hit.time)) as PoseInspection;
      const slide = stickGripSlide(frame, profile, limb);
      if (hit.note === 37) {
        expect(inspection.snareHoopContact?.butt?.status).toBe('contact');
        expect(slide).toBeGreaterThan(.1);
      } else {
        expect(inspection.snareHoopContact).toBeUndefined();
        expect(slide).toBe(0);
        expect(Math.hypot(...legacyPositionToNative(hit.target).map((v,k) => v - hand.actual[k]))).toBeLessThan(1e-6);
      }
    }
  } finally { close(); }
}, WASM_FULL_SCORE_MS);

it('retains the ordinary grip when a dense mixed phrase cannot support a safe slide', () => {
  const { performance, plan, rig, close } = prepareNative(snarePhrase([38, 37, 37, 38], 240),
    { tracks: [0], channel: 9, mappingProfile: 'logicDkdGm',
      handOverrides: { '0:0': 0, '0:2': 0, '0:4': 0, '0:6': 0 } });
  try {
    const profile = rig.getProfile();
    expect(plan.hits.every(h => h.limb === 0)).toBe(true);
    for (const h of plan.hits) {
      expect(stickGripSlide(performance.evaluate_rig_at(h.time), profile, h.limb!)).toBe(0);
      if (h.note === 37) {
        const inspection = JSON.parse(performance.inspect_pose_at(h.time)) as PoseInspection;
        expect(inspection.snareHoopContact?.dualContact).toBe(false);
      }
    }
  } finally { close(); }
}, WASM_FULL_SCORE_MS);

it('candidate seat and pedal measurements restore the accepted rig and equal the applied profile', () => {
  const rig = new NativeHumanoidRigAdapter();
  try {
    const acceptedKit = structuredClone(DEFAULT_KIT), baseSeat = rig.getAutomaticCalibration(acceptedKit);
    const acceptedProfile = rig.setCalibration(baseSeat, acceptedKit);
    const candidateKit = structuredClone(acceptedKit), pedal = candidateKit.find(piece => piece.id === 'pedalHat')!;
    pedal.pedalForward = [.6, 0, .8];
    pedal.position[0] += .025;
    const candidateSeat = { ...baseSeat, seatHeight: baseSeat.seatHeight - .04, seatForward: baseSeat.seatForward + .06 };
    const measured = rig.measureCalibration(candidateSeat, candidateKit);
    expect(rig.getCalibration()).toEqual(baseSeat);
    expect(rig.getProfile()).toEqual(acceptedProfile);
    // Omitting kit after a preview must retain the accepted pedal frame.
    expect(rig.setCalibration(baseSeat)).toEqual(acceptedProfile);
    const applied = rig.setCalibration(candidateSeat, candidateKit);
    expect(applied).toEqual(measured);
    expect(applied.lengths).toEqual(acceptedProfile.lengths);
    expect(applied.bodyGeometry?.legBoxes).toEqual(acceptedProfile.bodyGeometry?.legBoxes);
    expect(applied.bodyGeometry?.legRestFrames).toEqual(acceptedProfile.bodyGeometry?.legRestFrames);
    expect(applied.bodyGeometry?.footBoxes).toEqual(acceptedProfile.bodyGeometry?.footBoxes);
    expect(applied.contactRotations.slice(2)).toEqual(acceptedProfile.contactRotations.slice(2));
    expect(applied.bendPoles[2]).toEqual([.6, 0, .8]);
    expect(applied.bendPoles[3]).toEqual(acceptedProfile.bendPoles[3]);
    applied.roots.forEach((root, limb) => root.forEach((value, axis) => {
      expect(value - acceptedProfile.roots[limb][axis]).toBeCloseTo([0, -.04, .06][axis], 12);
    }));
    const pose = createRestRigPose(applied, candidateKit);
    rig.applyPose(pose);
    for (const limb of [2, 3]) {
      const actual = rig.getContactSamples()[limb].actual;
      const target = legacyPositionToNative(Array.from(pose.slice(limb * 12 + 9, limb * 12 + 12)) as [number, number, number]);
      expect(Math.hypot(...actual.map((value, axis) => value - target[axis]))).toBeLessThan(1e-6);
    }
  } finally { rig.dispose(); }
});

it('the browser reference demo keeps right-hand hats and left-hand backbeats with the actual native rig', () => {
  const session = prepareNative(makeDemo(), { tracks: [1], channel: 9 });
  try {
    const { rig, performance, plan } = session;
    const hats = plan.hits.filter(hit => hit.instrument === 'hihat' || hit.instrument === 'openHat');
    expect(hats.length).toBeGreaterThan(0);
    expect(hats.filter(hit => hit.limb !== 1).map(hit => [hit.time, hit.limb])).toEqual([]);
    const backbeats = plan.hits.filter(hit => hit.instrument === 'snare' && (hit.tick / 480) % 16 < 14);
    expect(backbeats.length).toBeGreaterThan(0);
    expect(backbeats.filter(hit => hit.limb !== 0).map(hit => [hit.time, hit.limb])).toEqual([]);
    // These crashes follow a fast floor-tom fill, not an uninterrupted hat beat.
    // Their source instrument and timestamp remain unchanged above; fitted
    // geometry chooses an explicit contact region on that instrument.
    const fillCrashes = plan.hits.filter(hit => hit.instrument === 'crash' && hit.time > 0);
    expect(fillCrashes.map(hit => [hit.time, hit.limb])).toEqual([[8, 0], [16, 0], [24, 0]]);

    const exits = fillCrashes.map(crash => plan.hits.find(hit =>
      hit.instrument === 'tomLow' && crash.timeUs! - hit.timeUs! === 125_000)!);
    for (const hit of exits) {
      const piece = plan.kit.find(k => k.id === hit.pieceId)!;
      expect(hit.target[0]).toBeLessThan(piece.position[0]);
      expect(hit.target[2]).toBeGreaterThan(piece.position[2]);
    }
    // Check anatomical hand-local contact markers, not screen-left/screen-right.
    for (const hit of [hats[0], backbeats[0], fillCrashes[0], ...exits]) {
      rig.applyPose(performance.evaluate_rig_at(hit.time));
      const sample = rig.getContactSamples()[hit.limb!];
      const event = plan.contactEvents!.find(e => e.hitId === hit.id && e.role === 'primary')!;
      const target = legacyPositionToNative(resolveContactEvent(event, plan.kit, plan.hihatMotion)!.position);
      const actual = event.toolPart === 'stickShoulder' ? shoulderContact(event, sample)! : sample.actual;
      expect(Math.hypot(...actual.map((value, axis) => value - target[axis]))).toBeLessThan(1e-6);
    }

    // A tilted measured head's contact center is not its layout anchor.
    // Recovery holds near that same region, with room for the two shafts.
    // Equipment routing may lift the waiting stick within its existing bound.
    const snare = backbeats[0].target;
    const ready = [snare[0], snare[1] + .035, snare[2]];
    const times = [.95, 1, 1.15, 2, 5];
    const poses = times.map(time => Array.from(performance.evaluate_rig_at(time)));
    for (const index of [4, 1, 3, 0, 2]) {
      const pose = performance.evaluate_rig_at(times[index]);
      expect(Array.from(pose)).toEqual(poses[index]);
      // It stays over the snare, and its settled horizontal location is stable
      // across backbeats/seeks. It need not hover at the exact impact point.
      expect(Math.hypot(pose[9] - ready[0], pose[11] - ready[2]))
        .toBeLessThan(plan.kit.find(piece => piece.id === 'snare')!.radius / 2);
      expect(Math.hypot(pose[9] - poses[0][9], pose[11] - poses[0][11])).toBeLessThan(1e-6);
      expect(pose[10]).toBeGreaterThanOrEqual(ready[1] - 1e-6);
      expect(pose[10]).toBeLessThanOrEqual(ready[1] + .20 + 1e-6);
      const inspection = JSON.parse(performance.inspect_pose_at(times[index]));
      expect(inspection.toolEquipmentClearanceMeters).toBeGreaterThanOrEqual(-1e-5);
      expect(inspection.toolPairClearanceMeters).toBeGreaterThanOrEqual(-1e-5);
    }
  } finally { session.close(); }
},WASM_FULL_SCORE_MS); // Fitted 193-hit plan and worker-to-main restoration.

it('an explicitly out-of-reach snare preserves source events and reports unavailable contacts', () => {
  // The product default may become playable as fitting improves. Use a real
  // impossible placement instead of depending on a defect in the default kit.
  const input = JSON.parse(plan_midi(makeDemo(), JSON.stringify({ tracks: [1], channel: 9 }))) as PerformancePlan;
  const originalEvents = structuredClone(input.sourceEvents);
  const originalHits = input.hits.map(hit => [hit.id, hit.tick, hit.timeUs, hit.note, hit.velocity]);
  input.kit.find(piece => piece.id === 'snare')!.position[2] += 3;
  input.hits.forEach(hit => { hit.target = [...input.kit.find(piece => piece.id === hit.pieceId)!.position]; });
  const rig = new NativeHumanoidRigAdapter();
  const performance = Performance.from_json_with_profile(JSON.stringify(input), JSON.stringify(rig.getProfile()));
  try {
    const plan = JSON.parse(performance.plan_json()) as PerformancePlan;
    expect(plan.sourceEvents).toEqual(originalEvents);
    expect(plan.hits.map(hit => [hit.id, hit.tick, hit.timeUs, hit.note, hit.velocity])).toEqual(originalHits);
    const unavailable = plan.hits.filter(hit => hit.pieceId === 'snare');
    expect(unavailable.length).toBeGreaterThan(0);
    expect(unavailable.every(hit => hit.limb === null)).toBe(true);
    expect(plan.diagnostics.some(item => item.code === 'RIG_UNREACHABLE_HIT')).toBe(true);
    for (const hit of unavailable) {
      const contacts = plan.contactEvents!.filter(event => event.hitId === hit.id);
      expect(contacts.length).toBeGreaterThan(0);
      expect(contacts.every(event => event.status === 'unassigned')).toBe(true);
    }
  } finally { performance.free(); rig.dispose(); }
}, 60_000);

const interpretationSelection: Selection = {
  tracks: [1], channel: 0, mappingProfile: 'logicDkdGm', countInNote75: true,
  hihatPolicy: 'shortOpenClose', hihatOpenness: .2,
};
// Both assertions compare against the same unedited performance. Share the
// data alone, releasing the live WASM instance and scene as soon as possible.
let unedited: PerformancePlan | undefined;
function interpretationBaseline() {
  if (!unedited) {
    const session = prepareNative(makeInterpretationDemo(), interpretationSelection);
    try { unedited = session.plan; }
    finally { session.close(); }
  }
  return structuredClone(unedited);
}

it('the browser interpretation study preserves groove roles without disabling two-hand solo rolls', () => {
  const { hits } = interpretationBaseline();
  const hats = hits.filter(hit => hit.instrument === 'hihat' || hit.instrument === 'openHat');
  expect(hats.filter(hit => hit.limb !== 1).map(hit => [hit.time, hit.limb])).toEqual([]);
  const backbeats = hits.filter(hit => hit.instrument === 'snare' && hit.tick < 10 * 480);
  expect(backbeats).toHaveLength(3);
  expect(backbeats.map(hit => hit.limb)).toEqual([0, 0, 0]);
  const soloRoll = hits.filter(hit => hit.instrument === 'snare' && hit.tick >= 11 * 480 && hit.tick < 17 * 480);
  expect(soloRoll).toHaveLength(24);
  expect(new Set(soloRoll.map(hit => hit.limb))).toEqual(new Set([0, 1]));
}, 60_000);

it('an explicit source-event hand edit overrides an automatic solo-roll hand choice', () => {
  const baseline = interpretationBaseline();
  // This unaccompanied solo roll permits either hand. The measured kit's
  // opposite-hand hi-hat is not guaranteed reachable merely because RH is.
  const roll = baseline.hits.find(hit => hit.instrument === 'snare' && hit.tick >= 11 * 480 && hit.tick < 17 * 480 && hit.limb === 1)!;
  expect(roll).toBeDefined();
  const session = prepareNative(makeInterpretationDemo(), { ...interpretationSelection, handOverrides: { [roll.sourceEventId!]: 0 } });
  try {
    expect(session.plan.hits.find(hit => hit.sourceEventId === roll.sourceEventId)?.limb).toBe(0);
    expect(session.plan.handOverrides).toEqual({ [roll.sourceEventId!]: 0 });
  } finally { session.close(); }
}, 60_000);
