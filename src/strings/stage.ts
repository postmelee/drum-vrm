import { playerBytes } from '../band/cast';
import * as T from 'three';
import { initializeWasm } from '../wasm-runtime';
import { plan_frets } from '../wasm/drum_engine';
import { bandDrive } from '../band/drive';
import { bytes, stored, stringDocuments } from '../band/embedded';
import { light } from '../band/gallery/light';
import { gripView } from '../band/grip-camera';
import { selectGear } from '../band/gear/catalog';
import { actor, FLOOR, liveLight, PlayerRig } from '../band/human';
import { stageLineup } from '../band/lineup';
import type { Show } from '../band/model';
import { stringPlayer } from '../band/players';
import { v } from '../band/space';
import { stringSession } from './session';

export type Angle = 'hands' | 'frets' | 'pick' | 'grip' | 'full';
type Solo = { room: T.Scene; player: ReturnType<typeof stringPlayer>; name: string };

export async function stringStage(canvas: HTMLCanvasElement, show: Show, params: URLSearchParams) {
  const gear = selectGear(show, params);
  const { placements, amps } = stageLineup(show, params.get('stage-order') ?? stored('stage-order'));
  const pulse = bandDrive(JSON.parse(stored('pulses')));
  await initializeWasm(await WebAssembly.compile(bytes('wasm')));
  const scene = new T.Scene();
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  const camera = new T.PerspectiveCamera(27, 1, 0.006, 20);
  const illuminate = light(scene, renderer);
  const floor = new T.Mesh(new T.PlaneGeometry(12, 12), new T.ShadowMaterial({ opacity: 0.38 }));
  floor.position.y = FLOOR;
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  // Leave each rig in its band coordinates. Only attach the one on
  // screen, preserving the floor, strap, amp and the singing pose.
  const solos: Solo[] = [];
  const readActor = playerBytes(show.models, bytes, 1, 1 + show.parts.length);
  const session = await stringSession(show, plan_frets, (i, part) => solos[i]?.player.replace(part), stringDocuments());
  let active: Solo | undefined;
  async function select(i: number) {
    const base = session.sources[i].base;
    if (!solos[i]) {
      const model = await actor(readActor(i + 1));
      liveLight(model.vrm);
      const room = new T.Scene();
      const rig = new PlayerRig(model.vrm, placements[i], i * 1.73 + 0.31);
      const player = stringPlayer(room, rig, base, i, show, amps[i], gear.strings[i]);
      player.replace(show.parts[i]);
      solos[i] = { room, player, name: show.labels?.[i + 1] || model.name || base.name };
    }
    if (active) scene.remove(active.room);
    active = solos[i];
    scene.add(active.room);
    const { rig } = active.player;
    illuminate(true, rig.world(v(0, rig.hipHeight, 0.2)));
    return active.name;
  }

  let angle: Angle = 'pick', azimuth = 0, elevation = 0, zoom = 1;
  const resize = () => {
    const width = Math.max(1, canvas.clientWidth), height = Math.max(1, canvas.clientHeight);
    const scale = Math.min(2, devicePixelRatio, 2160 / width);
    renderer.setSize(Math.round(scale * width), Math.round(scale * height), false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };
  function view(next: Angle = angle) {
    angle = next;
    azimuth = elevation = 0;
    zoom = 1;
  }
  function orbit(x: number, y: number, factor = 1) {
    azimuth -= x * 0.008;
    elevation = T.MathUtils.clamp(elevation - y * 0.008, -1.4, 1.4);
    zoom = T.MathUtils.clamp(zoom * factor, 0.45, 2.6);
  }

  function draw(t: number) {
    if (!active) return;
    const p = active.player;
    const { energy, accent } = pulse(t);
    p.update(t, energy, accent);
    p.rig.root.updateMatrixWorld(true);
    const all = angle === 'full';
    const basis = (all ? p.rig.root : p.root).getWorldQuaternion(new T.Quaternion());
    const direction = v(0.08, 0.08, 1);
    let target: T.Vector3, height: number, width: number;
    if (all) {
      const h = p.rig.hipHeight;
      target = p.rig.world(v(0.10, h * 0.98, 0));
      height = h * 2.3;
      width = 1.45;
    } else if (angle === 'hands') {
      target = p.root.localToWorld(v(p.scale * 0.43, -0.01, 0.02));
      height = 0.49;
      width = p.scale + 0.52;
    } else if (angle === 'frets') {
      target = p.fretFocus.getWorldPosition(v());
      height = 0.225;
      width = 0.325;
      direction.set(0.05, -0.28, 1);
    } else if (angle === 'grip') {
      const grip = gripView(p, t);
      target = grip.aim;
      direction.copy(grip.direction);
      height = grip.height;
      width = 0.19;
    } else {
      target = p.cameraTarget(t, false);
      height = 0.305;
      width = 0.392;
      direction.set(0.18, 0.08, 1);
    }
    // Keep the orbit relative to the instrument as the player sways.
    const polar = new T.Spherical().setFromVector3(direction);
    polar.theta += azimuth;
    polar.phi = T.MathUtils.clamp(polar.phi + elevation, 0.06, Math.PI - 0.06);
    polar.radius = Math.max(height, width / camera.aspect) / (2 * zoom * Math.tan(camera.fov * Math.PI / 360));
    camera.up.set(0, 1, 0).applyQuaternion(basis);
    camera.position.setFromSpherical(polar).applyQuaternion(basis).add(target);
    camera.lookAt(target);
    renderer.render(scene, camera);
  }
  return { select, resize, view, orbit, draw, session, gear, get active() { return active; } };
}
export type StringStage = Awaited<ReturnType<typeof stringStage>>;
