import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { listeners } from '../../src/band/crowd/people.ts';
import { choreograph } from '../../src/band/crowd/choreography.ts';
import { pathReader } from '../../src/band/crowd/flow.ts';
import { region } from './traffic.mjs';
import { makeRig, applyPose } from './rig.mjs';
import { dress } from './wardrobe.mjs';
import { dressHouse, houseStyles } from './house-skin.mjs';

const colors = [0x66dfca, 0xff6942];
const v = (x, y, z) => new T.Vector3(x, y, z);
function lane(color) {
  const material = new T.MeshBasicMaterial({ color, transparent: true, opacity: 0.75, depthWrite: false });
  const ring = new T.Mesh(new T.RingGeometry(0.14, 0.153, 48), material);
  ring.rotation.x = -Math.PI / 2;
  return ring;
}
function actor(person, slot) {
  const { root, bones } = makeRig();
  const style = person.style;
  const mesh =
    style < houseStyles.length ? dressHouse(root, bones, style) : dress(root, bones, style - houseStyles.length);
  const color = colors[slot] ?? 0x959bac;
  mesh.frustumCulled = false;
  mesh.castShadow = slot < 2;
  const attr = mesh.geometry.attributes.color;
  // Use matching identification colors for shirt, feet, path and timeline.
  const base = new T.Color(mesh.userData.baseColors[0]);
  const target = new T.Color(color).multiplyScalar(0.55);
  for (const [start, count] of mesh.userData.wardrobe.shirt) {
    for (let i = start; i < start + count; i++) {
      const weight = Math.min(
        1.42,
        (0.01 + attr.getX(i) + attr.getY(i) + attr.getZ(i)) / (0.01 + base.r + base.g + base.b),
      );
      attr.setXYZ(i, weight * target.r, weight * target.g, weight * target.b);
    }
  }
  const children = new T.Group();
  children.add(root);
  if (slot >= 2) {
    mesh.material.transparent = true;
    mesh.material.opacity = 0.27;
    mesh.material.depthWrite = false;
    mesh.material.color.set(0xabbccc);
    mesh.material.side = T.FrontSide;
  }
  const support = [lane(color), lane(color)];
  const arrow = new T.ArrowHelper(v(1, 0, 0), v(), 1, color, 0.18, 0.13);
  const skeleton = new T.SkeletonHelper(root);
  skeleton.material.vertexColors = false;
  skeleton.material.color.set(color);
  skeleton.material.depthTest = false;
  skeleton.material.depthWrite = false;
  skeleton.material.transparent = true;
  skeleton.material.opacity = 0.95;
  skeleton.renderOrder = 10;
  skeleton.frustumCulled = false;
  children.add(...support, arrow, skeleton);
  const here = v();
  function draw(time, act, pair, hit, options) {
    const { pose, mark } = act(time);
    // IK is solved at the origin in metres, before the actor's placement and scale.
    root.position.set(0, 0, 0);
    root.rotation.set(0, 0, 0);
    root.scale.setScalar(1);
    root.updateMatrixWorld(true);
    applyPose({ root, bones }, pose);
    root.position.set(mark.x - pair.x, 0, mark.z - pair.z);
    root.scale.setScalar(person.scale);
    root.rotation.y = mark.yaw;
    root.updateMatrixWorld(true);
    skeleton.visible = !!hit && options.bones;
    let mask = 0;
    for (const [i, side] of ['Left', 'Right'].entries()) {
      const ring = support[i],
        shoe = pose.feet[i];
      const planted = shoe[1] < 0.001;
      if (planted) mask |= 1 << i;
      ring.visible = !!hit && options.guides && planted;
      if (!ring.visible) continue;
      const foot = bones[side + 'Foot'];
      here.set(0, -0.095, shoe[3] > 1 ? 0.195 : shoe[3] < -1 ? -0.078 : 0.052).applyMatrix4(foot.matrixWorld);
      ring.position.set(here.x, 0.012, here.z);
      ring.scale.setScalar(person.scale * (Math.abs(shoe[3]) > 1 ? 0.62 : 1));
    }
    const elapsed = time - pair.time;
    arrow.visible = !!hit && options.guides && elapsed >= 0 && elapsed < 0.58;
    if (arrow.visible) {
      const n = v(hit.nx, 0, hit.nz);
      arrow.position.copy(root.position).addScaledVector(n, 0.26);
      arrow.position.y = 0.048;
      arrow.setDirection(n);
      const len =
        (0.25 + Math.min(0.89, (0.39 * hit.impulse) / hit.mass)) *
        Math.min(1, 0.6 + elapsed * 6, 6 * (0.58 - elapsed));
      arrow.setLength(len, Math.min(len * 0.35, 0.14), Math.min(len * 0.33, 0.12));
    }
    return mask;
  }
  function dispose() {
    children.removeFromParent();
    children.remove(arrow, skeleton);
    arrow.dispose();
    skeleton.dispose();
    mesh.skeleton.dispose();
    children.traverse(o => {
      o.geometry?.dispose();
      o.material?.dispose();
    });
  }
  return { draw, dispose, group: children };
}
export function makeScene(canvas, cues, paths) {
  const renderer = new T.WebGLRenderer({
    canvas,
    alpha: false,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(35, 1, 0.025, 60);
  scene.background = new T.Color(0x0d1116);
  scene.fog = new T.FogExp2(scene.background, 0.059);
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.minDistance = 1.45;
  controls.maxDistance = 16;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.minPolarAngle = 0.012;
  controls.target.set(0, 0.9, 0);
  const hemi = new T.HemisphereLight(0xe9f0ff, 0xd0a99b, 1.43);
  const key = new T.DirectionalLight(0xffeee0, 2.12);
  key.position.set(3.4, 6, 3.1);
  key.castShadow = true;
  Object.assign(key.shadow.camera, { left: -4, right: 4, bottom: -4, top: 4, near: 0.1, far: 18 });
  key.shadow.mapSize.set(1536, 1536);
  key.shadow.normalBias = 0.015;
  key.shadow.bias = -0.00028;
  const rim = new T.DirectionalLight(0xaad5ff, 2.7);
  rim.position.set(-2.8, 2.9, -4.8);
  const floor = new T.Mesh(
    new T.CircleGeometry(24, 96),
    new T.MeshStandardMaterial({ color: 0x151c25, roughness: 1 }),
  );
  floor.rotation.x = -Math.PI * 0.5;
  floor.position.y = -0.004;
  floor.receiveShadow = true;
  const grid = new T.GridHelper(20, 40, 0x6f8597, 0x435567);
  grid.material.transparent = true;
  grid.material.opacity = 0.23;
  scene.add(hemi, key, rim, floor, grid);
  const perimeter = new T.LineLoop(
    new T.BufferGeometry().setFromPoints(
      Array.from({ length: 180 }, (_, i) => {
        const a = (2 * Math.PI * i) / 180;
        return v(region.rx * Math.cos(a), 0.012, region.rz * Math.sin(a));
      }),
    ),
    new T.LineBasicMaterial({ color: 0xa5bfd1, transparent: true, opacity: 0.6, depthWrite: false, fog: false }),
  );
  perimeter.visible = false;
  scene.add(perimeter);
  const people = listeners(),
    acts = choreograph(people, cues, paths),
    where = pathReader(paths, people.length);
  const mapFocus = v(),
    mapSize = v();
  let pair,
    hits = [],
    actors = [],
    trails = [],
    initialAngle,
    zoom = 1;
  function resize() {
    const w = Math.max(1, canvas.clientWidth),
      h = Math.max(1, canvas.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  function reset(top = false) {
    const angle = initialAngle;
    const distance = pair?.trip ? 5.08 : 4.16;
    camera.position
      .copy(controls.target)
      .add(
        top
          ? pair?.trip
            ? v(0, 5, 0.07)
            : v(0.03 * Math.sin(angle), 5, 0.03 * Math.cos(angle))
          : v(distance * Math.sin(angle), pair?.trip ? 2.85 : 1.32, distance * Math.cos(angle)),
      );
    zoom = 1;
    controls.update();
  }
  function select(event, from, to) {
    pair = event;
    controls.maxDistance = pair.trip ? 44 : 16;
    const ids = [pair.a, pair.b];
    hits = ids.map((id, i) => cues.impacts[id].find(h => h.time === pair.time && h.other === ids[1 - i]));
    for (const a of actors) a.dispose();
    for (const line of trails) {
      line.removeFromParent();
      line.geometry.dispose();
      line.material.dispose();
    }
    actors = [...ids, ...pair.around].map((id, i) => {
      const item = actor(people[id], i);
      scene.add(item.group);
      return { ...item, id };
    });
    perimeter.position.set(region.x - pair.x, 0, region.z - pair.z);
    trails = (pair.trip ? [pair.a] : ids).map((id, i) => {
      const points = Array.from({ length: 91 }, (_, k) => {
        const m = where(id, pair.time + from + ((to - from) * k) / 90);
        return v(m.x - pair.x, 0.009, m.z - pair.z);
      });
      if (pair.trip) {
        const extents = new T.Box3().setFromPoints(points);
        const half = v(region.rx, 0, region.rz);
        extents.expandByPoint(perimeter.position.clone().sub(half));
        extents.expandByPoint(perimeter.position.clone().add(half));
        extents.getCenter(mapFocus);
        extents.getSize(mapSize);
      }
      const curve = new T.CatmullRomCurve3(points);
      const line = new T.Mesh(
        new T.TubeGeometry(curve, 90, pair.trip ? 0.014 : 0.008, 6, false),
        new T.MeshBasicMaterial({
          color: colors[i],
          transparent: true,
          opacity: pair.trip ? 0.84 : 0.52,
          depthWrite: false,
          fog: !pair.trip,
        }),
      );
      scene.add(line);
      return line;
    });
    const a = where(pair.a, pair.time),
      b = where(pair.b, pair.time);
    initialAngle = Math.atan2(b.z - a.z, a.x - b.x);
    // Front view with a small offset so shoulders and reaching wrists stay readable.
    initialAngle += 0.19;
    reset();
    return hits;
  }
  // Follow the centre of the pair, using absolute scene time. Preserve the
  // free orbital view and user zoom even as the actors run apart.
  function draw(time, options) {
    const relative = camera.position.clone().sub(controls.target);
    const xs = v(),
      zs = v();
    for (const [t, k] of [
      [time - 0.26, 0.24],
      [time, 0.52],
      [time + 0.26, 0.24],
    ]) {
      const a = where(pair.a, t),
        b = where(pair.b, t);
      xs.addScaledVector(v(a.x - pair.x, 0, a.z - pair.z), k);
      zs.addScaledVector(v(b.x - pair.x, 0, b.z - pair.z), k);
    }
    // During an entire visit, stay with the mint shirt even if its
    // strongest contact has already run back into the other side.
    // Looking straight down pulls out to the whole counting ellipse.
    const width = xs.distanceTo(zs);
    let scale;
    if (pair.trip) {
      const above = T.MathUtils.smoothstep(relative.y / relative.length(), 0.78, 0.985);
      controls.target.copy(xs).lerp(zs, 0.36 * (1 - T.MathUtils.smoothstep(width, 0.8, 2.1)));
      controls.target.y = 0.85;
      controls.target.lerp(mapFocus, above);
      // A tall screen needs room even for the part of the visit beyond the ellipse.
      const height = Math.max(mapSize.z + 1, (mapSize.x + 1) / camera.aspect);
      const distance = 2.0 + height / (2 * Math.tan(T.MathUtils.degToRad(camera.fov * 0.5)));
      scale = T.MathUtils.lerp(Math.max(1, 0.754 / camera.aspect), distance / 5, above);
    } else {
      controls.target.copy(xs).lerp(zs, 0.5);
      controls.target.y = 0.86 * Math.min(1, Math.hypot(relative.x, relative.z) / 1.75);
      scale = Math.max(1, (1.24 + width) / Math.min(4.2, 2.46 * camera.aspect), (0.24 + width) * 0.35);
    }
    perimeter.visible = !!pair.trip && options.guides;
    camera.position.copy(controls.target).addScaledVector(relative, scale / zoom);
    zoom = scale;
    controls.update();
    scene.fog.density = pair.trip ? Math.min(0.059, 0.52 / controls.getDistance()) : 0.059;
    for (const path of trails) path.visible = options.guides;
    const masks = actors.map((a, i) => {
      a.group.visible = i < 2 || options.neighbours;
      return a.group.visible ? a.draw(time, acts[a.id], pair, hits[i], options) : 0;
    });
    renderer.render(scene, camera);
    return masks;
  }
  return { select, draw, resize, reset, controls };
}
