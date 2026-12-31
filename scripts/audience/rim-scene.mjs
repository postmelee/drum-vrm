import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { listeners } from '../../src/band/crowd/people.ts';
import { choreograph } from '../../src/band/crowd/choreography.ts';
import { pathReader } from '../../src/band/crowd/flow.ts';
import { actor, rolesFor } from './rim-actor.mjs';
import { follow, planSideFrame } from './side-frame.mjs';
import { exportCatch } from './rim-clip.mjs';

const v = (x, y, z) => new T.Vector3(x, y, z);
const position = b => v().setFromMatrixPosition(b.matrixWorld);
const up = v(0, 1, 0);
const { smoothstep, lerp } = T.MathUtils;

// Camera proxies only. The palms themselves are solved by the shared rig.
// Fit one view over the whole contact instead of switching at an occlusion.
function closeAngle(event, pair, axis, across) {
  const samples = [];
  // Hair tied below the neck can hide one wrist even with a clear head.
  // Sample the deformed rear contour rather than keying off a style name.
  const mesh = pair[0].mesh;
  const { position: rest, skinIndex } = mesh.geometry.attributes;
  const head = mesh.skeleton.bones.indexOf(pair[0].bones.Head);
  const contour = [];
  for (let i = 0; i < rest.count; i++) {
    if (rest.getZ(i) > -0.11 || rest.getY(i) > 1.61) continue;
    if ([0, 1, 2, 3].some(j => skinIndex.getComponent(i, j) === head)) contour.push(i);
  }
  for (const t of [
    event.start,
    lerp(event.start, event.time, 0.5),
    event.time,
    lerp(event.time, event.end, 0.5),
    event.end,
  ]) {
    for (const a of pair) a.pose(t, true);
    const hands = palms(pair[1].bones);
    const obstacles = [];
    for (const { bones: b, role } of pair) {
      obstacles.push([position(b.Neck), position(b.Head).addScaledVector(up, 0.095), 0.124]);
      for (const side of ['Left', 'Right']) {
        const shoulder = position(b[side + 'UpperArm']);
        const elbow = position(b[side + 'LowerArm']);
        obstacles.push([shoulder, elbow, 0.083]);
        if (role === 1) obstacles.push([elbow, elbow.clone().lerp(position(b[side + 'Hand']), 0.78), 0.042]);
      }
    }
    const hair = contour.map(i => mesh.getVertexPosition(i, v()).applyMatrix4(mesh.matrixWorld));
    const normals = ['LeftHand', 'RightHand'].map(n =>
      up.clone().transformDirection(pair[1].bones[n].matrixWorld),
    );
    samples.push({ hands, normals, obstacles, hair });
  }
  let direction,
    best = -Infinity;
  for (const high of [0.6, 0.84, 1.08, 1.3])
    for (const yaw of [-1.04, -0.78, -0.47, -0.19, 0, 0.19, 0.47, 0.78, 1.04]) {
      const d = axis
        .clone()
        .multiplyScalar(Math.cos(yaw))
        .addScaledVector(across, Math.sin(yaw))
        .multiplyScalar(Math.cos(high))
        .addScaledVector(up, Math.sin(high));
      let worst = 1,
        quality = 0;
      for (const { hands, normals, obstacles, hair } of samples) {
        const centre = hands[0].clone().lerp(hands[1], 0.5);
        const eye = centre.addScaledVector(d, 1.12);
        for (const [i, p] of hands.entries()) {
          const ray = new T.Ray(p, eye.clone().sub(p).normalize());
          let gap = 0.06;
          for (const [a, b, radius] of obstacles)
            gap = Math.min(gap, Math.sqrt(ray.distanceSqToSegment(a, b)) - radius);
          for (const h of hair) gap = Math.min(gap, ray.distanceToPoint(h) - 0.037);
          worst = Math.min(worst, gap);
          // Prefer a broad view of both hands over a foreshortened wrist edge.
          quality += gap + 0.064 * Math.min(0.72, normals[i].dot(ray.direction));
        }
      }
      const score = worst + 0.085 * quality - 0.021 * Math.abs(high - 0.92) - 0.012 * Math.abs(yaw);
      if (score > best) {
        direction = d;
        best = score;
      }
    }
  return direction;
}
function palms(bones) {
  return [
    v(0.053, -0.021, 0).applyMatrix4(bones.LeftHand.matrixWorld),
    v(-0.053, -0.021, 0).applyMatrix4(bones.RightHand.matrixWorld),
  ];
}

// A fork in the pressure chain can put a second-row head directly in
// front of a hand. Prefer a side angle where the pair and their neighbours
// separate in projection. Evaluate both the squeeze and the delayed sway.
function chainAngle(event, actors, axis, across) {
  const times = [event.start, event.time, event.end, Math.max(event.end, ...event.relays.map(h => h.time)) + 0.14];
  const samples = times.map(t =>
    actors
      .filter(a => a.role >= 0)
      .map(a => {
        a.pose(t, true);
        return position(a.bones.UpperChest);
      }),
  );
  let best = Infinity,
    direction;
  for (const yaw of [-0.63, -0.42, -0.22, -0.06, 0.15, 0.36, 0.57])
    for (const lift of [0.4, 0.75, 1.08]) {
      const d = across
        .clone()
        .multiplyScalar(Math.cos(yaw))
        .addScaledVector(axis, Math.sin(yaw))
        .addScaledVector(up, lift)
        .normalize();
      const right = up.clone().cross(d).normalize(),
        top = d.clone().cross(right);
      let loss = 0.9 * Math.abs(yaw) + 0.65 * lift;
      for (const points of samples) {
        for (let i = 0; i < points.length; i++)
          for (let j = 0; j < i; j++) {
            const offset = points[i].clone().sub(points[j]);
            const front = offset.dot(d) > 0;
            const overlap = 1 - smoothstep(Math.abs(right.dot(offset)), 0.09, 0.52);
            const above = 1 - smoothstep(Math.abs(top.dot(offset)), 0.1, 0.83);
            loss += overlap * above * ((front ? j : i) < 2 ? 4 : 1);
          }
      }
      if (loss < best) {
        direction = d;
        best = loss;
      }
    }
  return direction;
}

function stageLights(scene) {
  const key = new T.DirectionalLight(0xffeedc, 2.5);
  key.position.set(2.5, 5, 2);
  key.castShadow = true;
  Object.assign(key.shadow.camera, { left: -3.7, right: 3.7, top: 3.7, bottom: -3.7, near: 0.1, far: 14 });
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -0.00012;
  key.shadow.normalBias = 0.003;
  const blue = new T.DirectionalLight(0x66ccff, 3.3);
  const amber = new T.DirectionalLight(0xff9264, 2.25);
  const floor = new T.Mesh(
    new T.PlaneGeometry(90, 90),
    new T.MeshStandardMaterial({ color: 0x121923, roughness: 0.85 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.004;
  floor.receiveShadow = true;
  const grid = new T.GridHelper(20, 40, 0x56657a, 0x56657a);
  grid.material.transparent = true;
  grid.material.opacity = 0.14;
  scene.add(new T.HemisphereLight(0xe2efff, 0xe9b3a0, 1.28), key, blue, amber, floor, grid);
  return (axis, across) => {
    key.position.copy(across).multiplyScalar(2.6).addScaledVector(axis, 2.9).addScaledVector(up, 4.5);
    blue.position.copy(across).multiplyScalar(-4).addScaledVector(up, 2.8).addScaledVector(axis, -2.7);
    amber.position.copy(across).multiplyScalar(-2).addScaledVector(up, 1.4).addScaledVector(axis, 4.1);
  };
}

export function makeRimScene(canvas, cues, paths, invalidate) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(32, 1, 0.018, 65);
  scene.background = new T.Color(0x101721);
  scene.fog = new T.FogExp2(scene.background, 0.082);
  const light = stageLights(scene);
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.minPolarAngle = 0.05;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.addEventListener('change', invalidate);
  const people = listeners();
  const acts = choreograph(people, cues, paths);
  const path = pathReader(paths, people.length);
  let active,
    axis,
    centre,
    across,
    close,
    chain,
    sideFrame,
    actors = [],
    size = 1,
    reset = true;
  function select(event) {
    for (const a of actors) a.dispose();
    active = event;
    axis = v(event.nx, 0, event.nz).normalize();
    across = axis.clone().cross(up);
    centre = path(event.guard, event.time);
    light(axis, across);
    const roles = rolesFor(event);
    const main = [...roles.keys()].map(id => path(id, event.time));
    // Keep the same nearby bodies through a cut. Visibility never feeds back
    // into the floor paths, neighbour corrections or the contact plan.
    for (const { id } of people) {
      if (roles.has(id)) continue;
      const m = path(id, event.time);
      if (main.some(p => Math.hypot(m.x - p.x, m.z - p.z) < 1.24)) roles.set(id, -1);
    }
    actors = [...roles].map(([id, role]) => {
      const item = actor(people[id], role, acts[id], centre);
      scene.add(item.root);
      return { ...item, id };
    });
    close = closeAngle(event, actors.slice(0, 2), axis, across);
    chain = chainAngle(event, actors, axis, across);
    sideFrame = undefined;
    reset = true;
  }
  function resize(clean = false) {
    const w = Math.max(1, canvas.clientWidth),
      h = Math.max(1, canvas.clientHeight);
    renderer.setPixelRatio(clean ? 1 : Math.min(2, devicePixelRatio));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  function draw(event, t, { mode, ghosts, natural, clean }) {
    if (active !== event) select(event);
    const relay = mode === 'relay';
    let direction = across.clone().addScaledVector(axis, 0.14).addScaledVector(up, 0.19).normalize();
    if (mode === 'side')
      sideFrame ??= planSideFrame(event, actors.slice(0, 2), path, centre, direction, camera.fov);
    const focus = actors.filter(a => a.role >= 0 && (a.role < 2 || relay));
    for (const a of actors) {
      const ghost = !focus.includes(a);
      a.root.visible = !ghost || ghosts;
      if (a.root.visible) a.pose(t, natural || ghost, ghost);
    }
    const extent = new T.Box3();
    const subjects = [];
    for (const { id } of focus) {
      const p = follow(id, t, path, centre);
      extent.expandByPoint(p);
      subjects.push(p);
    }
    const target = extent.getCenter(v());
    const breadth = extent.getSize(v()).length();
    target.y = 0.93;
    let span = Math.max(2.22, (1.31 + breadth) / camera.aspect);
    if (mode === 'side') span = sideFrame(t, camera.aspect);
    if (mode === 'palms') {
      const [l, r] = palms(actors[1].bones);
      const following =
        smoothstep(t, event.start - 0.32, event.start) * smoothstep(-t, -event.end - 0.32, -event.end);
      target.y = 1.31;
      target.lerp(l.lerp(r, 0.5), following);
      span = lerp(
        Math.max(1.47, (0.84 + breadth) / camera.aspect),
        Math.max(0.54, 0.7 / camera.aspect),
        following,
      );
      direction = close;
    } else if (relay) {
      direction = chain;
      // Fit the closest shoes as well as the most distant heads.
      const right = up.clone().cross(chain).normalize(),
        top = chain.clone().cross(right);
      const tangent = Math.tan(T.MathUtils.degToRad(camera.fov / 2));
      for (const p of subjects)
        for (const y of [0, 1.92]) {
          const d = p.clone().setY(y).sub(target);
          const x = (Math.abs(d.dot(right)) + 0.55) / camera.aspect;
          const h = Math.abs(d.dot(top)) + 0.24;
          span = Math.max(span, 2 * (Math.max(x, h) + tangent * d.dot(chain)));
        }
    }
    const distance = span / (2 * Math.tan(T.MathUtils.degToRad(camera.fov / 2)));
    if (clean || reset) {
      camera.position.copy(target).addScaledVector(direction, distance);
      reset = false;
    } else {
      camera.position
        .sub(controls.target)
        .multiplyScalar(distance / size)
        .add(target);
    }
    size = distance;
    controls.target.copy(target);
    controls.minDistance = distance * 0.33;
    controls.maxDistance = distance * 3.5;
    if (clean) camera.lookAt(target);
    else controls.update();
    scene.fog.density = 0.31 / Math.max(3.8, camera.position.distanceTo(target));
    renderer.render(scene, camera);
  }
  return {
    resize,
    draw,
    clip: (event, natural) => exportCatch(event, people, acts, natural),
    reset: () => {
      reset = true;
    },
  };
}
