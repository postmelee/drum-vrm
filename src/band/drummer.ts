import type { VRM } from '@pixiv/three-vrm';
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
import type { Show } from './model';
import type { GearSelection } from './gear/catalog';

type DrumSource = Pick<Show, 'midiHash' | 'profile'> & {
  wasm: Uint8Array<ArrayBuffer>;
  prepared: string;
  kit: ArrayBuffer;
  model: GearSelection['kit'];
};

// Adapt one prepared drum part to the band clock. DrumScene owns the shared
// render surface. Neither studio's controls or project loader run here.
export async function prepareDrummer(canvas: HTMLCanvasElement, vrm: VRM, source: DrumSource) {
  await initializeWasm(await WebAssembly.compile(source.wasm));
  const drum = new DrumScene(canvas);
  const perf = Performance.from_prepared_json(
    source.prepared,
    source.midiHash,
    JSON.stringify(source.profile),
  );
  const plan: PerformancePlan = JSON.parse(perf.plan_json());
  const kit = await parseBackline(source.kit);
  if (source.model !== 'original') applyKitModel(kit, source.model);
  await drum.setKitPreset('library', kit);
  drum.setPlan(plan);
  const body = new VRMHumanoidRigAdapter(vrm, 'band-drummer');
  const shared = new SharedHumanoidRigAdapter(body);
  shared.setCalibration(shared.getCalibration(), plan.kit);
  drum.setRig(shared, perf.evaluate_rig_at(0), 0);
  drum.setHitResponse({ enabled: true, strength: 0.64 });
  const equipment = await drum.whenEquipmentReady();
  const clearance = drum.fitStickFlights(equipment, t => perf.evaluate_rig_at(t));
  const scene = drum.ensembleScene();
  const throne = new StudioThrone();
  scene.add(throne);
  const drape = throne.fit(body, true);
  return {
    scene,
    renderer: drum.renderer,
    resize: (width: number, height: number) => drum.resize(width, height),
    plan,
    rig: shared,
    clearance,
    drape,
    track: bindTrack(t => perf.evaluate_rig_at(t), (pose, t) => drum.applyPose(pose, t)),
  };
}
