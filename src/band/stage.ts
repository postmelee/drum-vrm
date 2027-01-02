import { playerBytes } from './cast';
import { PerspectiveCamera } from 'three';
import { FocusPass } from '../crash-focus';
import { StudioStage } from '../studio-stage';
import { tempoTime } from '../tempo-sync';
import { at, beatAt, before, type Show } from './model';
import { bandDrive } from './drive';
import { bytes, stored, stringDocuments } from './embedded';
import { plan_frets } from '../wasm/drum_engine';
import { stringSession } from '../strings/session';
import { actor, PlayerRig, enableShadows, liveLight } from './human';
import { stringPlayer } from './players';
import { singer } from './vocal';
import { singerModel } from './roles';
import { cutList, direct, type View } from './director';
import { createVenue } from './venue';
import { sample } from './crowd/drive';
import { floorCuts, loadAudience } from './audience';
import { v } from './space';
import { selectGear } from './selection';
import { createMonitor, neckCamera } from './monitor';
import type { ImportOptions } from './part-file';
import { prepareDrummer } from './drummer';
import { stageLineup } from './lineup';
import { auditFrames } from './frame-audit';
import { auditHands } from './audit';

export async function prepareStage(
  canvas: HTMLCanvasElement,
  show: Show,
  partNames: string[],
  params = new URLSearchParams(),
) {
  const gear = selectGear(show, params);
  let layout = stageLineup(show, params.get('stage-order') ?? stored('stage-order'));
  const readActor = playerBytes(show.models, bytes);
  const models = await Promise.all(show.models.map((_, i) => actor(readActor(i))));
  const names = models.map((m, i) => show.labels?.[i] || m.name || `Performer ${i + 1}`);
  const drum = await prepareDrummer(canvas, models[0].vrm, {
    midiHash: show.midiHash,
    profile: show.profile,
    wasm: show.wasm,
    wasmBytes: bytes('wasm'),
    models: show.models,
    midiSha256: show.midiSha256,
    drumTracks: show.drumTracks,
    midi: show.midiSha256 ? bytes('score-midi') : undefined,
    embedded: document.getElementById('drum-document') ? stored('drum-document') : undefined,
    prepared: stored('prepared'),
    kit: bytes('kit').buffer,
    model: gear.kit,
  });
  const { scene } = drum;
  enableShadows(scene);
  const camera = new PerspectiveCamera(32, 16 / 9, 0.025, 40);
  camera.layers.enable(10);
  models.forEach(m => liveLight(m.vrm));
  const model = singerModel(show);
  const solo = model !== undefined && show.vocalPlayer === undefined;
  const { placements, amps, front } = layout;
  const venue = createVenue(scene, drum.renderer, [...placements, ...(solo ? [front] : [])]);
  const audience = document.getElementById('audience-cues') ? await loadAudience(scene, bytes) : undefined;
  const players = show.parts.map((part, index) => {
    const rig = new PlayerRig(models[index + 1].vrm, placements[index], index * 1.73 + 0.31);
    return stringPlayer(scene, rig, part, index, show, amps[index], gear.strings[index]);
  });
  const strings = await stringSession(show, plan_frets,
    (index, part) => players[index].replace(part), stringDocuments());
  // Slot coordinates stay fixed, so the venue, ground shadows, drum kit and
  // vocalist never need rebuilding. Only the players changing slots move.
  function setStageOrder(value: string) {
    const next = stageLineup(show, value);
    players.forEach((p, i) => {
      if (layout.placements[i].x !== next.placements[i].x) p.relocate(next.placements[i], next.amps[i]);
    });
    layout = next;
  }
  const dedicated = solo ? singer(scene, new PlayerRig(models[model].vrm, front, 4.34), show) : undefined;
  // A performer who sings and plays has one humanoid update. Running the
  // solo singer pass here would replace both hands after string contact.
  const vocals = show.vocalPlayer === undefined ? dedicated : players[show.vocalPlayer].vocal;
  // Preserve the cut IDs and edited camera track even if the drummer omitted a hit.
  const shots = cutList(show, drum.original.hits);
  if (audience) floorCuts(shots, audience.cues, show, audience.contact);
  const original = shots.map(s => ({ ...s }));
  let drive = bandDrive(drum.plan.hits);
  async function setDrumPart(pick?: File | 'embedded', options?: ImportOptions) {
    await drum.replace(pick, options);
    drive = bandDrive(drum.plan.hits);
  }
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
    ({ energy, accent } = drive(t));
  }
  const lens = new FocusPass(drum.renderer);
  const exposure = () => drum.renderer.render(scene, camera);
  let clock = 0;
  const draw = () => {
    const distant =
      !orbit &&
      !compare &&
      ['wide', 'room', 'pit', 'rail', 'floor', 'contact', 'dancer', 'rim'].includes(current.lens);
    audience?.draw(clock, orbit || distant, distant && current.lens !== 'rail');
    drum.drape?.apply();
    try {
      const blur = orbit
        ? 0
        : {
            fret: 0.26,
            pick: 0.23,
            grip: 0.045,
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
            contact: 0,
            dancer: 0,
            rim: 0,
          }[current.lens];
      if (blur) lens.render(drum.renderer, camera, 1 / current.focus, blur, exposure);
      else exposure();
    } finally {
      drum.drape?.restore();
    }
  };
  const stage = new StudioStage(
    [
      envelope,
      drum.track,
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
            drum.plan.kit,
            !!audience,
            audience ? sample(audience.cues.open, clock) : 0,
            audience?.contact,
            clock,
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
    get stageOrder() {
      return layout.order;
    },
    setStageOrder,
    gear,
    strings,
    players,
    vocals,
    names,
    get plan() { return drum.plan; },
    get drumPart() { return drum.part; },
    embeddedPart: drum.embeddedHash,
    setDrumPart,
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
    get rig() { return drum.rig; },
    get clearance() { return drum.clearance; },
    drawCalls: () => drum.renderer.info.render.calls,
  };
}
export type BandStage = Awaited<ReturnType<typeof prepareStage>>;
