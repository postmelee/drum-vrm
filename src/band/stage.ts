import { PerspectiveCamera } from 'three';
import { DrumScene } from '../scene';
import { VRMHumanoidRigAdapter } from '../rig-vrm';
import { SharedHumanoidRigAdapter } from '../rig-shared';
import { FocusPass } from '../crash-focus';
import { StudioThrone } from '../studio-equipment';
import { StudioStage } from '../studio-stage';
import { Performance } from '../wasm/drum_engine';
import { initializeWasm } from '../wasm-runtime';
import { tempoTime } from '../tempo-sync';
import type { PerformancePlan } from '../types';
import { at, beatAt, before, ease, sat, type Show } from './model';
import { actor, PlayerRig, enableShadows, liveLight } from './human';
import { stringPlayer } from './players';
import { singer } from './vocal';
import { singerModel } from './roles';
import { cutList, direct, type View } from './director';
import { createVenue } from './venue';
import { sample } from './crowd/drive';
import { floorCuts, loadAudience } from './audience';
import { v } from './space';
import { applyKitModel } from './kits';
import { selectGear } from './selection';
import { parseBackline } from './backline';
import { createMonitor, neckCamera } from './monitor';
import { lineup } from './lineup';
import { auditFrames } from './frame-audit';
import { auditHands } from './audit';

export function bytes(id: string) {
  const src = document.getElementById(id)!;
  const decoded = atob(src.textContent!);
  src.remove();
  const out = new Uint8Array(decoded.length);
  for (let i = 0; i < decoded.length; i++) out[i] = decoded.charCodeAt(i);
  return out;
}
export function stored(id: string) {
  return new TextDecoder().decode(bytes(id));
}

export async function prepareStage(
  canvas: HTMLCanvasElement,
  show: Show,
  partNames: string[],
  params = new URLSearchParams(),
) {
  const gear = selectGear(show, params);
  await initializeWasm(await WebAssembly.compile(bytes('wasm')));
  const drum = new DrumScene(canvas);
  const perf = Performance.from_prepared_json(
    stored('prepared'),
    show.midiHash,
    JSON.stringify(show.profile),
  );
  const plan: PerformancePlan = JSON.parse(perf.plan_json());
  const models = await Promise.all(show.models.map((_, i) => actor(bytes('actor' + i))));
  const names = models.map((m, i) => show.labels?.[i] || m.name || `Performer ${i + 1}`);
  const kit = await parseBackline(bytes('kit').buffer);
  if (gear.kit !== 'original') applyKitModel(kit, gear.kit);
  await drum.setKitPreset('library', kit);
  drum.setPlan(plan);
  const body = new VRMHumanoidRigAdapter(models[0].vrm, 'band-drummer');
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
  enableShadows(scene);
  const camera = new PerspectiveCamera(32, 16 / 9, 0.025, 40);
  camera.layers.enable(10);
  models.forEach(m => liveLight(m.vrm));
  const model = singerModel(show);
  const solo = model !== undefined && show.vocalPlayer === undefined;
  const { placements, amps, front } = lineup(show.parts.length, !!show.voice.length, show.vocalPlayer);
  const venue = createVenue(scene, drum.renderer, [...placements, ...(solo ? [front] : [])]);
  const audience = document.getElementById('audience-cues') ? await loadAudience(scene, bytes) : undefined;
  const players = show.parts.map((part, index) => {
    const rig = new PlayerRig(models[index + 1].vrm, placements[index], index * 1.73 + 0.31);
    return stringPlayer(scene, rig, part, index, show, amps[index], gear.strings[index]);
  });
  const dedicated = solo ? singer(scene, new PlayerRig(models[model].vrm, front, 4.34), show) : undefined;
  // A performer who sings and plays has one humanoid update. Running the
  // solo singer pass here would replace both hands after string contact.
  const vocals = show.vocalPlayer === undefined ? dedicated : players[show.vocalPlayer].vocal;
  const shots = cutList(show, plan.hits);
  if (audience) floorCuts(shots, audience.cues, show);
  const original = shots.map(s => ({ ...s }));
  const accents = plan.hits.filter(h => ['kick', 'crash', 'snare'].includes(h.instrument));
  const hits = plan.hits;
  let current = { i: 0, aim: v(), focus: 0, lens: 'wide', player: 0 } as ReturnType<typeof direct>;
  const monitor = createMonitor(show, canvas, partNames);
  let view: View | undefined,
    orbit = false,
    compare = false,
    energy = 0,
    accent = 0,
    beat = 0;
  function envelope(t: number) {
    beat = beatAt(show, t);
    // Wind into the accent while leaving the exact contact clock intact.
    accent = 0;
    for (let k = before(accents, t + 0.055, at); k >= 0 && accents[k].time > t - 0.75; k--) {
      const dt = t - accents[k].time;
      const pulse = dt < 0 ? ease(1 + dt / 0.055) : (1 + 18 * dt) * Math.exp(-18 * dt);
      accent = Math.max(accent, (pulse * accents[k].velocity) / 127);
    }
    let sum = 0;
    for (let i = before(hits, t + 1.25, at); i >= 0 && hits[i].time > t - 1.25; i--)
      sum += (hits[i].velocity / 127) * (1 - Math.abs(t - hits[i].time) / 1.25);
    energy = sat(0.115 + sum / 10);
  }
  const lens = new FocusPass(drum.renderer);
  const exposure = () => drum.renderer.render(scene, camera);
  let clock = 0;
  const draw = () => {
    const distant = !orbit && !compare && ['wide', 'room', 'pit', 'rail', 'floor'].includes(current.lens);
    audience?.draw(clock, orbit || distant, distant && current.lens !== 'rail');
    drape?.apply();
    try {
      const blur = orbit
        ? 0
        : {
            fret: 0.26,
            pick: 0.23,
            hands: 0.18,
            pedal: 0.16,
            pair: 0.34,
            portrait: 0.37,
            drums: 0.25,
            overhead: 0.17,
            vocal: 0.47,
            wide: 0,
            room: 0,
            pit: 0,
            rail: 0,
            floor: 0,
          }[current.lens];
      if (blur) lens.render(drum.renderer, camera, 1 / current.focus, blur, exposure);
      else exposure();
    } finally {
      drape?.restore();
    }
  };
  const stage = new StudioStage(
    [
      envelope,
      t => drum.applyPose(perf.evaluate_rig_at(t), t),
      ...players.map(p => (t: number) => p.update(t, energy, accent)),
      t => dedicated?.update(t, energy, accent),
      t => venue.update(t, beat, energy, accent),
      t => {
        if (!orbit)
          current = direct(
            camera,
            shots,
            players,
            vocals,
            t,
            view,
            plan.kit,
            !!audience,
            audience ? sample(audience.cues.open, clock) : 0,
          );
      },
    ],
    draw,
  );

  function render(seconds: number, paint = true) {
    const t = tempoTime(seconds, show.sync, 'video');
    clock = seconds;
    stage.applyAt(t);
    if (paint && compare) {
      const shadows = drum.renderer.shadowMap;
      const auto = shadows.autoUpdate;
      try {
        monitor.paint(seconds, t, i => {
          const p = players[i];
          neckCamera(camera, p.root, p.scale);
          // The room and the actors stay still between these three lenses.
          shadows.autoUpdate = i === 0;
          draw();
        });
      } finally {
        shadows.autoUpdate = auto;
      }
    } else if (paint) draw();
    return {
      t,
      beat,
      shot: orbit ? Math.max(0, before(shots, t, at)) : current.i,
      aim: current.aim,
      player: current.player,
      lens: current.lens,
    };
  }
  let width = 1280,
    height = 720;
  function resize(w: number, h: number) {
    width = w;
    height = h;
    const size = compare ? monitor.resize(w, h) : { w, h };
    drum.resize(size.w, size.h);
    camera.aspect = size.w / size.h;
    camera.updateProjectionMatrix();
  }
  function setView(v?: View, boards = false) {
    view = boards ? { lens: 'wide', player: 0 } : v;
    orbit = false;
    if (compare === boards) return;
    compare = boards;
    canvas.hidden = compare;
    monitor.canvas.hidden = !compare;
    resize(width, height);
  }
  function measure() {
    return players.map(p => ({
      reach: p.rig.reachError,
      tip: p.rig.tipError,
      pinch: p.rig.pinchError,
      wrist: p.rig.local(p.rig.arms.left.end).toArray(),
      jack: p.root.localToWorld(p.root.position.clone().set(0, 0, 0)).toArray(),
    }));
  }
  return {
    camera,
    get canvas() {
      return compare ? monitor.canvas : canvas;
    },
    sceneCanvas: canvas,
    monitor: monitor.canvas,
    shots,
    audience,
    original,
    gear,
    players,
    vocals,
    names,
    plan,
    render,
    draw,
    resize,
    measure,
    setView,
    setOrbit: (b: boolean) => {
      orbit = b;
    },
    frames: (start: number, count: number, fps: number) => auditFrames(players, start, count, fps, render),
    audit: () => auditHands(players, show, t => stage.applyAt(t)),
    rig: shared,
    clearance,
    drawCalls: () => drum.renderer.info.render.calls,
  };
}
export type BandStage = Awaited<ReturnType<typeof prepareStage>>;
