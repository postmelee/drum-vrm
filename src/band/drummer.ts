import type { VRM } from '@pixiv/three-vrm';
import { applyDrumEdits, checkPartSize } from '../drum-part';
import { sha256 } from '../performance-source';
import { NATIVE_REFERENCE_SEAT } from '../kit-default';
import { msg } from '../i18n';
import { bindTrack } from '../studio-stage';
import { DrumScene } from '../scene';
import { VRMHumanoidRigAdapter } from '../rig-vrm';
import { SharedHumanoidRigAdapter } from '../rig-shared';
import { StudioThrone } from '../studio-equipment';
import { Performance } from '../wasm/drum_engine';
import { initializeWasm } from '../wasm-runtime';
import type { PerformancePlan } from '../types';
import { applyKitModel } from './kits';
import { parseBackline } from './backline';
import { openDrumPart, type ImportedDrumPart, type PartSource } from './drum-import';
import { readPartFile, type ImportOptions } from './part-file';
import type { DrumTransfer } from './part-conversion';
import type { Show } from './model';
import type { GearSelection } from './gear/catalog';

type DrumSource = PartSource & Pick<Show, 'profile'> & {
  wasmBytes: Uint8Array<ArrayBuffer>;
  midi?: Uint8Array<ArrayBuffer>;
  prepared: string;
  embedded?: string;
  kit: ArrayBuffer;
  model: GearSelection['kit'];
};

// A replacement owns one evaluator and borrows the same body, stage and clock.
export async function prepareDrummer(canvas: HTMLCanvasElement, vrm: VRM, source: DrumSource) {
  await initializeWasm(await WebAssembly.compile(source.wasmBytes));
  const drum = new DrumScene(canvas);
  // Do not build two evaluators at startup when a part is already embedded.
  // Original hits still own the cut boundaries, even after an omitted stroke.
  let baseline: Performance | undefined;
  const defaultPlayer = () => baseline ??= Performance.from_prepared_json(
    source.prepared, source.midiHash, JSON.stringify(source.profile),
  );
  // The prepared input omits derived cues such as paced crossings and
  // choke grabs. Restore the evaluator's full plan when returning to it.
  let restored: PerformancePlan | undefined;
  const defaultPlan = (): PerformancePlan => restored ??= JSON.parse(defaultPlayer().plan_json());
  const original: PerformancePlan = source.embedded ? JSON.parse(source.prepared).plan : defaultPlan();
  const kit = await parseBackline(source.kit);
  if (source.model !== 'original') applyKitModel(kit, source.model);
  await drum.setKitPreset('library', kit);
  const body = new VRMHumanoidRigAdapter(vrm, 'vrm1:' + source.models[0]);
  const scene = drum.ensembleScene();
  const throne = new StudioThrone();
  scene.add(throne);

  let active: ImportedDrumPart | undefined;
  let recent: ImportedDrumPart | undefined;
  const embedded: DrumTransfer | undefined = source.embedded ? JSON.parse(source.embedded) : undefined;
  let clearance: ReturnType<DrumScene['fitStickFlights']>;
  let drape: ReturnType<StudioThrone['fit']>;
  const shared = () => drum.rig instanceof SharedHumanoidRigAdapter
    ? drum.rig : new SharedHumanoidRigAdapter(body);
  const { midi, midiHash, midiSha256, drumTracks, models, wasm } = source;
  const identity = { midiHash, midiSha256, drumTracks, models, wasm };

  async function install(part?: ImportedDrumPart) {
    const perf = part?.perf ?? defaultPlayer();
    const plan = part?.plan ?? defaultPlan();
    const rig = part?.motionMode === 'fitted' ? body : shared();
    // A previous display plan may include extra or shifted strikes. Clear
    // the source identity and pedal/swing tracks before fitting this plan.
    applyDrumEdits(drum, null, [], { accents: [], moves: [] }, []);
    drum.setPlan(plan);
    const profile = rig.setCalibration(part?.calibration ?? NATIVE_REFERENCE_SEAT, plan.kit);
    if (part && JSON.stringify(profile) !== JSON.stringify(part.profile)) {
      if (rig !== drum.rig && rig instanceof SharedHumanoidRigAdapter) rig.detachModel();
      throw Error(msg('The calibrated drummer does not match the saved motion.',
        '보정한 드러머의 체형이 저장된 동작과 다릅니다.'));
    }
    drum.setRig(rig, perf.evaluate_rig_at(0), 0);
    drum.setHitResponse(part?.hitResponse ?? { enabled: true, strength: 0.64 });
    drum.setGestures(part?.gestures ?? true);
    if (part) applyDrumEdits(drum, plan, part.strokeEdits ?? [],
      part.correction ?? { accents: [], moves: [] }, part.ending?.moves ?? []);
    const equipment = await drum.whenEquipmentReady();
    if (part) drum.followPerformanceKit(part.fixedCymbals);
    // Only reproduce a fit the performer accepted. The unedited stage keeps
    // its own automatic pass, and an ordinary import keeps the solo motion.
    const evaluate = (t: number) => perf.evaluate_rig_at(t);
    clearance = part?.stickFit ? await drum.adjustStickPaths(evaluate, part.stickFit)
      : part ? undefined : drum.fitStickFlights(equipment, evaluate);
    drum.applyPose(perf.evaluate_rig_at(0), 0);
    drape = throne.fit(body, true);
  }

  // Retain one validated evaluator while comparing it to the original take.
  // A file match reuses all edits. A motion match keeps only the evaluator.
  async function candidate(pick: File | 'embedded', options: ImportOptions) {
    let transfer: DrumTransfer | undefined;
    if (pick === 'embedded') transfer = embedded;
    else {
      checkPartSize(pick.size);
      if (recent || embedded) {
        const digest = await sha256(new Uint8Array(await pick.arrayBuffer()));
        options.signal?.throwIfAborted();
        if (recent?.digest === digest) return recent;
        if (embedded?.digest === digest) transfer = embedded;
      }
      transfer ??= await readPartFile({
        file: pick, source: identity, wasm: source.wasmBytes, midi,
        accepted: recent && {
          plan: recent.plan, profile: recent.profile,
          motionMode: recent.motionMode, motionSha256: recent.motionSha256,
        },
      }, options);
    }
    if (!transfer) throw Error(msg('No embedded drum part.', '포함된 드럼 파트가 없습니다.'));
    if (recent?.digest === transfer.digest) return recent;
    if (options.progress) {
      options.progress('install');
      await new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done())));
    }
    options.signal?.throwIfAborted();
    return openDrumPart(transfer, identity, { Performance }, recent);
  }

  let changing = false;
  async function replace(pick?: File | 'embedded', options: ImportOptions = {}) {
    if (changing) throw Error(msg('Drum setup in progress.', '드럼 파트를 적용하고 있습니다.'));
    changing = true;
    try {
      const next = pick && await candidate(pick, options);
      if (next && next === active) return;
      try {
        options.signal?.throwIfAborted();
        await install(next);
        options.signal?.throwIfAborted();
      } catch (error) {
        if (next && next.perf !== recent?.perf) next.perf.free();
        await install(active);
        throw error;
      }
      // Swapping edits can keep the same Rust handle. Release only a
      // displaced evaluator, after the new scene has installed successfully.
      if (next && next !== recent) {
        if (recent && recent.perf !== next.perf) recent.perf.free();
        recent = next;
      }
      active = next;
    } finally { changing = false; }
  }

  await replace(embedded ? 'embedded' : undefined);
  return {
    scene,
    renderer: drum.renderer,
    resize: (width: number, height: number) => drum.resize(width, height),
    original,
    embeddedHash: embedded?.digest,
    replace,
    get plan() { return active?.plan ?? defaultPlan(); },
    get part() {
      if (!active) return;
      return {
        sha256: active.digest, motionSha256: active.motionSha256, motionMode: active.motionMode,
        ...(active.stickFit ? { stickFit: active.stickFit } : {}),
        strokes: active.strokeEdits?.length ?? 0,
        accents: active.correction?.accents.length ?? 0,
        moves: active.correction?.moves.length ?? 0,
        ending: active.ending?.moves.length ?? 0,
        omissions: active.selection.omittedSourceEventIds?.length ?? 0,
        hands: Object.keys(active.selection.handOverrides ?? {}).length,
      };
    },
    get rig() { return drum.rig; },
    get clearance() { return clearance; },
    get drape() { return drape; },
    track: bindTrack(t => (active?.perf ?? defaultPlayer()).evaluate_rig_at(t), (pose, t) => drum.applyPose(pose, t)),
  };
}
