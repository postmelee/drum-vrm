import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { choreograph } from '../../src/band/crowd/choreography.ts';
import { moments } from '../../src/band/crowd/moments.ts';
import { pathReader } from '../../src/band/crowd/flow.ts';
import { listeners } from '../../src/band/crowd/people.ts';
import { ease } from '../../src/band/model.ts';
import { actor } from './rim-actor.mjs';
import { focusPanes, focusPoint } from '../../src/band/crowd/focus-panes.ts';

const v = (...xyz) => new T.Vector3(...xyz);
function light(scene) {
  const key = new T.DirectionalLight(0xffead1, 2.36);
  const fill = new T.DirectionalLight(0x9fc6ff, 2.35);
  const rim = new T.DirectionalLight(0xffb397, 1.08);
  key.position.set(2.5, 4, 2.2);
  fill.position.set(-2.4, 2, -1);
  rim.position.set(1.8, 2, -2.8);
  key.target.position.set(0, 1, 0);
  key.castShadow = true;
  const s = key.shadow;
  Object.assign(s.camera, { left: -2.8, right: 2.8, top: 2.8, bottom: -2.8, near: 0.1, far: 11 });
  s.camera.updateProjectionMatrix();
  s.mapSize.set(1536, 1536);
  s.bias = -0.00014;
  s.normalBias = 0.002;
  const ground = new T.Mesh(
    new T.PlaneGeometry(50, 50),
    new T.MeshStandardMaterial({ color: 0x293848, roughness: 0.87 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  const grid = new T.GridHelper(28, 56, 0x718797, 0x718797);
  grid.material.transparent = true;
  grid.material.opacity = 0.19;
  scene.add(new T.HemisphereLight(0xdceaf9, 0x9b7985, 1.65), key, key.target, fill, rim, ground, grid);
  scene.fog = new T.FogExp2(0x17222f, 0.081);
  scene.background = new T.Color(0x192431);
  return grid;
}

function elbow(bones, side) {
  const point = name => v().setFromMatrixPosition(bones[side + name].matrixWorld);
  const joint = point('LowerArm');
  return Math.round(T.MathUtils.radToDeg(joint.clone().sub(point('UpperArm')).angleTo(point('Hand').sub(joint))));
}

export function focusScene(canvas, { duration, cues, paths }) {
  const people = listeners(),
    path = pathReader(paths, people.length);
  const normal = choreograph(people, cues, paths);
  const rows = moments(people, cues, paths, duration, normal);
  const enabled = !!(
    cues.withdrawals?.some(r => r.length) ||
    cues.gestureRoom?.some(r => r.some(a => a.length)) ||
    cues.idleRoom?.some(r => r.some(a => a.length)) ||
    cues.idleReach?.some(r => r.some(a => a.length))
  );
  // Selection changes the camera only. The same fitted poses, including
  // hidden surroundings, still determine a planted palm and its target.
  const raw = enabled
    ? choreograph(
        people,
        { ...cues, withdrawals: undefined, gestureRoom: undefined, idleRoom: undefined, idleReach: undefined },
        paths,
      )
    : normal;
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, stencil: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const scene = new T.Scene(),
    grid = light(scene);
  const camera = new T.PerspectiveCamera(36, 1, 0.02, 48);
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.minDistance = 0.46;
  controls.maxDistance = 9;
  controls.maxPolarAngle = Math.PI * 0.493;
  const centre = { x: 0, z: 0 };
  const cast = new Map();
  const fill = new T.DirectionalLight(0xfff3e3, 1.43);
  scene.add(camera);
  camera.add(fill, fill.target);
  fill.position.set(-1.4, 1, 0);
  fill.target.position.z = -3;
  let foreground;
  let acts = normal,
    skeleton;
  const markers = new T.InstancedMesh(
    new T.SphereGeometry(0.014, 10, 8),
    new T.MeshBasicMaterial({ color: 0xffd09e, transparent: true, depthTest: false, depthWrite: false }),
    32,
  );
  markers.frustumCulled = false;
  markers.renderOrder = 101;
  scene.add(markers);
  const hit = new T.Raycaster();
  let view = focusPanes(1, 1, false),
    last;
  function pick(x, y) {
    if (!last) return;
    const box = canvas.getBoundingClientRect();
    const point = focusPoint(
      view,
      ((x - box.left) * canvas.clientWidth) / box.width,
      ((y - box.top) * canvas.clientHeight) / box.height,
    );
    if (!point) return;
    // The two panes reuse the same skins. Pose the clicked version before
    // raycasting so a hand that moved cannot select the person behind it.
    if (view.panes.length > 1) poseCast(last.id, last.t, last.nearby, point.index === 1);
    hit.setFromCamera(point, camera);
    const meshes = [];
    for (const [id, a] of cast)
      if (a.root.visible) {
        a.mesh.userData.listener = id;
        a.mesh.computeBoundingSphere();
        meshes.push(a.mesh);
      }
    const hits = hit.intersectObjects(meshes, false);
    return (hits.find(h => h.object === foreground) ?? hits[0])?.object.userData.listener;
  }
  function resize(compare = false) {
    const w = Math.max(1, canvas.clientWidth),
      h = Math.max(1, canvas.clientHeight);
    renderer.setSize(w, h, false);
    view = focusPanes(w, h, compare);
    camera.aspect = view.panes[0].width / view.panes[0].height;
    const half = (36 * Math.PI) / 360;
    camera.fov = T.MathUtils.radToDeg(2 * Math.atan(Math.tan(half) * Math.max(1, 0.87 / camera.aspect)));
    camera.updateProjectionMatrix();
    return view.layout;
  }
  function reset(id, t, upper) {
    const brace = rows[id].some(m => m.number && t >= m.lo && t <= m.hi);
    const yaw = normal[id](t).mark.yaw + (brace ? 1.04 : 0.45);
    const distance = upper ? 2.28 : 3.81;
    const scale = people[id].scale;
    controls.target.set(0, 1.01 * scale, 0);
    camera.position
      .copy(controls.target)
      .addScaledVector(v(distance * Math.sin(yaw), distance * 0.16, distance * Math.cos(yaw)), scale);
    controls.update();
  }
  function joints(item) {
    if (skeleton?.root === item.root) return;
    skeleton?.removeFromParent();
    skeleton?.dispose();
    skeleton = new T.SkeletonHelper(item.root);
    skeleton.setColors(new T.Color(0x8af5d7), new T.Color(0xc6f8ff));
    Object.assign(skeleton.material, { transparent: true, depthTest: false, depthWrite: false });
    skeleton.renderOrder = 100;
    scene.add(skeleton);
  }
  function poseCast(id, t, nearby, fit) {
    acts = fit ? normal : raw;
    // Translate the floor under the camera. The spine can still lean,
    // bounce or turn relative to the planned ground path.
    const here = path(id, t);
    centre.x = here.x;
    centre.z = here.z;
    grid.position.set(-here.x % 0.5, 0.001, -here.z % 0.5);
    for (const p of people) {
      const pos = path(p.id, t),
        d = Math.hypot(pos.x - here.x, pos.z - here.z);
      let item = cast.get(p.id);
      if (p.id !== id && (nearby === 'hide' || d >= 2.1)) {
        if (item) {
          item.root.visible = false;
          if (d > 2.95) {
            item.dispose();
            cast.delete(p.id);
          }
        }
        continue;
      }
      if (!item) {
        item = actor(p, 1, s => acts[p.id](s), centre);
        cast.set(p.id, item);
        scene.add(item.root);
      }
      item.root.visible = true;
      const fade = ease((2.1 - d) / 0.48);
      const ghost = p.id !== id && nearby === 'ghost';
      item.pose(t, true, ghost);
      // Mask even a closer transparent neighbour over the selected
      // silhouette. Solid mode restores real occlusion for contact checks.
      const mat = item.mesh.material;
      mat.stencilWrite = nearby === 'ghost';
      mat.stencilRef = 1;
      mat.stencilFunc = ghost ? T.NotEqualStencilFunc : T.AlwaysStencilFunc;
      mat.stencilZPass = ghost ? T.KeepStencilOp : T.ReplaceStencilOp;
      if (ghost) mat.opacity = 0.28 * fade;
    }
    const item = cast.get(id);
    foreground = nearby === 'ghost' ? item.mesh : null;
    return item;
  }
  function drawPane(item, pane, bones) {
    const bottom = canvas.clientHeight - pane.top - pane.height;
    renderer.setViewport(pane.left, bottom, pane.width, pane.height);
    renderer.setScissor(pane.left, bottom, pane.width, pane.height);
    joints(item);
    skeleton.visible = markers.visible = bones;
    if (bones) {
      let index = 0;
      for (const bone of Object.values(item.bones)) {
        markers.setMatrixAt(index++, new T.Matrix4().copyPosition(bone.matrixWorld));
      }
      markers.count = index;
      markers.instanceMatrix.needsUpdate = true;
    }
    renderer.render(scene, camera);
    return [elbow(item.bones, 'Left'), elbow(item.bones, 'Right')];
  }
  function draw(id, t, { fit, bones, nearby, upper }) {
    const pair = view.panes.length === 2;
    const item = poseCast(id, t, nearby, pair || fit);
    last = { id, t, nearby };
    if (upper) {
      // Track only once. Following two different torsos independently
      // would hide the movement that made room for the elbow.
      const torso = v().setFromMatrixPosition(item.bones.Chest.matrixWorld);
      camera.position.add(torso).sub(controls.target);
      controls.target.copy(torso);
    }
    renderer.setScissorTest(pair);
    const angles = drawPane(item, view.panes.at(-1), bones);
    const before = pair ? drawPane(poseCast(id, t, nearby, false), view.panes[0], bones) : undefined;
    renderer.setScissorTest(false);
    return { angles, before };
  }
  function observer(fn) {
    controls.addEventListener('change', fn);
  }
  return { rows, enabled, draw, pick, reset, resize, observer };
}
