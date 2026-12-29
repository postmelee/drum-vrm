import * as T from 'three';
import { DEFAULT_KIT } from '../../kit-default';
import { KitHardwareLayer } from '../../kit-hardware';
import { canonicalPieceId, resolvePieceVisual, disposeModel } from '../../model-procedural';
import { createMeasuredInstrumentBody } from '../../instrument-body';
import { pieceInstrument } from '../../types';
import { initializeWasm } from '../../wasm-runtime';
import { measureBackline, parseBackline } from '../backline';
import { applyKitModel, type KitId } from '../kits';

export function read(id: string) {
  const bin = atob(document.getElementById(id)!.textContent!);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export async function buildKit(id: KitId) {
  await initializeWasm(await WebAssembly.compile(read('engine')));
  const bodies = await parseBackline(read('drums').buffer);
  applyKitModel(bodies, id);
  const layout = structuredClone(DEFAULT_KIT);
  measureBackline(layout, bodies);
  const display = new T.Group();
  display.name = id;
  display.scale.x = -1;
  const hw = new KitHardwareLayer();
  hw.setLayout(layout);
  if (hw.root.userData.geometry.unresolvedPieceIds.length) {
    layout.find(p => p.id === 'tomHigh')!.position[1] += 0.01;
    hw.setLayout(layout);
  }
  if (hw.root.userData.geometry.unresolvedPieceIds.length) throw Error('Kit support layout unresolved');
  display.add(hw.root);
  for (const p of layout) {
    if (canonicalPieceId(p.id) !== p.id) continue;
    const part = createMeasuredInstrumentBody(
      p,
      resolvePieceVisual('library', p.id),
      'library',
      layout,
      bodies[pieceInstrument(p)],
    );
    part.ring.removeFromParent();
    disposeModel(part.ring);
    part.root.name = p.id;
    display.add(part.root);
  }
  Object.values(bodies).forEach(disposeModel);
  return display;
}

// Analytic high dynamic range light cards. Keeping the room independent of
// the orbit camera makes bright edges move across the lacquer when rotated.
function sweep() {
  const w = 768,
    h = 384;
  const pixels = new Float32Array(w * h * 4);
  const strips = [
    [0.03, 0.22, 1, 0.58, 0.125, 1.58, 1, 0.97, 0.94],
    [-0.15, -0.28, 1, 0.055, 0.67, 2.7, 1, 0.98, 0.94],
    [0.46, -0.404, 1, 0.36, 0.058, 4.7, 1, 0.94, 0.89],
    [-0.7, 0.48, 0.48, 0.34, 0.72, 4.4, 1, 0.96, 0.88],
    [0.62, 0.18, 0.81, 0.15, 0.58, 3.8, 0.85, 0.92, 1],
    [0.42, 0.86, -0.3, 0.67, 0.25, 5.8, 1, 0.98, 0.96],
    [-0.91, 0.04, -0.43, 0.105, 0.98, 3.3, 0.83, 0.89, 1],
    [0.27, -0.74, -0.62, 0.61, 0.25, 1.64, 1, 0.86, 0.76],
    [0.08, 0.22, -1, 0.09, 0.33, 2.26, 1, 0.91, 0.79],
  ].map(([x, y, z, w, h, i, r, g, b]) => {
    const d = new T.Vector3(x, y, z).normalize(),
      right = new T.Vector3(d.z, 0, -d.x).normalize(),
      up = d.clone().cross(right);
    return { d, right, up, w, h, i, r, g, b };
  });
  const dir = new T.Vector3();
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const a = (x / w - 0.5) * 2 * Math.PI,
        b = (y / h - 0.5) * Math.PI;
      dir.set(Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b));
      const floor = 0.039 + 0.091 * (1 + dir.y) + 0.08 * Math.sin(2 * a + 0.3) ** 2;
      let r = floor,
        g = floor,
        bl = floor;
      for (const s of strips) {
        const z = dir.dot(s.d);
        if (z < 0.45) continue;
        const u = Math.abs(dir.dot(s.right) / z / s.w),
          v = Math.abs(dir.dot(s.up) / z / s.h);
        const l = s.i * (1 - T.MathUtils.smoothstep(Math.max(u, v), 0.86, 1)) * (1 - 0.21 * v);
        r += l * s.r;
        g += l * s.g;
        bl += l * s.b;
      }
      const off = (y * w + x) * 4;
      pixels[off] = r;
      pixels[off + 1] = g;
      pixels[off + 2] = bl;
      pixels[off + 3] = 1;
    }
  const map = new T.DataTexture(pixels, w, h, T.RGBAFormat, T.FloatType);
  map.mapping = T.EquirectangularReflectionMapping;
  map.needsUpdate = true;
  return map;
}
export function light(scene: T.Scene, renderer: T.WebGLRenderer) {
  const studio = sweep(),
    pmrem = new T.PMREMGenerator(renderer);
  const hdr = pmrem.fromEquirectangular(studio);
  pmrem.dispose();
  studio.dispose();
  scene.environment = hdr.texture;
  scene.environmentIntensity = 0.69;
  renderer.toneMapping = T.NeutralToneMapping;
  renderer.toneMappingExposure = 1.03;
  const key = new T.DirectionalLight(0xfff5e9, 2.22);
  key.position.set(-3, 4, 5);
  const back = new T.DirectionalLight(0xf4f6ff, 1.8);
  back.position.set(3, 2, -4);
  scene.add(key, back, new T.HemisphereLight(0xfff9ee, 0xe5deef, 0.64));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.radius = 3.2;
  key.shadow.bias = -0.00011;
  key.shadow.normalBias = 0.00058;
  key.shadow.intensity = 0.66;
  scene.add(key.target);
  return (drums: boolean) => {
    const cam = key.shadow.camera;
    const w = drums ? 1.65 : 0.77;
    Object.assign(cam, { left: -w, right: w, bottom: -w, top: w, near: 4, far: 10 });
    cam.updateProjectionMatrix();
    key.target.position.set(drums ? 0 : 0.45, drums ? 0.65 : 0, drums ? 0.6 : 0);
  };
}
