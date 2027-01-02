import * as THREE from 'three';
import { hardware } from './hardware';
import { grounding, practicals, type Placement } from './lighting';
import { curtain, decking, reflectionCards } from './surfaces';

export { stageY as STAGE_FLOOR, drumPlatform as RISER_BOUNDS } from './shapes';

/** Stage coordinates are metres, +Z faces the house. Optional positions are
 * only used for ambient contact at the feet. Poses cast their own shadows. */
export function createVenue(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  placements: readonly Placement[] = [],
) {
  const { background, environment, environmentIntensity, fog } = scene;
  const previousShadow = { enabled: renderer.shadowMap.enabled, type: renderer.shadowMap.type };
  const root = new THREE.Group();
  root.name = 'Live room';
  const cards = reflectionCards();
  scene.background = new THREE.Color(0x080a10);
  scene.environment = cards;
  scene.environmentIntensity = 0.58;
  scene.fog = new THREE.Fog(0x151a2d, 3.2, 20);
  scene.add(root);
  decking(root);
  curtain(root);
  const lights = practicals(root, hardware(root));
  grounding(root, placements);

  // One stable key map. The studio skin shader uses the hemisphere's red
  // channel as its paper white, so color the fill without pumping that cap.
  const sky = new THREE.HemisphereLight(0xfff9ff, 0xaf9e9a, 1.25);
  const key = new THREE.DirectionalLight(0xffddc4, 1.85);
  const rim = new THREE.DirectionalLight(0x7fd9ff, 1.4);
  key.position.set(-3.3, 5.2, 5.38);
  key.target.position.set(0, 0.42, 1.2);
  rim.position.set(2.45, 1.94, -3.7);
  root.add(sky, key, key.target, rim, rim.target);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  key.castShadow = true;
  const shadow = key.shadow;
  shadow.mapSize.set(2048, 2048);
  shadow.radius = 3.25;
  shadow.intensity = 0.74;
  shadow.normalBias = 0.0045;
  shadow.bias = -0.00023;
  Object.assign(shadow.camera, { left: -4.84, right: 4.84, bottom: -3.2, top: 3.2, near: 1, far: 14 });
  shadow.camera.updateProjectionMatrix();

  const amber = new THREE.Color(0xffc298),
    cream = new THREE.Color(0xffead2);
  const petrol = new THREE.Color(0x43d1ec),
    blue = new THREE.Color(0x8aabff);

  // Slow fades across 8–16 bars and a small, localized accent response.
  // No integration or randomness in the live path. Scrubbing and exporting
  // the same instant preserve the lighting, down to the haze phase.
  function update(t: number, beat: number, energy: number, accent: number) {
    const pulse = THREE.MathUtils.clamp(accent, 0, 1);
    const drive = THREE.MathUtils.smoothstep(energy, 0.12, 0.96);
    const arc = 0.5 - 0.5 * Math.cos((beat * Math.PI) / 32);
    const contrast = 0.5 + 0.5 * Math.sin((beat * Math.PI) / 18 + 0.62);
    key.color.copy(amber).lerp(cream, 0.32 + 0.36 * arc + 0.22 * drive);
    key.intensity = 1.62 + 0.34 * drive;
    rim.color.copy(petrol).lerp(blue, 0.65 * contrast);
    rim.intensity = 1.06 + 0.69 * drive + 0.18 * arc + 0.07 * pulse;
    lights.levels.value.set(
      0.62 + 0.21 * contrast + 0.3 * drive,
      0.61 + 0.24 * (1 - contrast) + 0.36 * drive,
      0.21 + 0.2 * (1 - arc) + 0.38 * drive + 0.075 * pulse,
    );
    lights.seconds.value = t;
  }

  function dispose() {
    root.removeFromParent();
    key.dispose();
    rim.dispose();
    root.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return;
      object.geometry.dispose();
      if (object.material instanceof THREE.MeshStandardMaterial) object.material.map?.dispose();
      object.material.dispose();
    });
    cards.dispose();
    Object.assign(scene, { background, environment, environmentIntensity, fog });
    Object.assign(renderer.shadowMap, previousShadow);
  }

  update(0, 0, 0, 0);
  return { update, dispose };
}
