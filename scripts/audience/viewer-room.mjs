import * as T from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';

// A continuous sweep around the room keeps orbit views as useful as the front view.
// All grain and reflected light stay fixed to world space, even when scrubbing.
function grain() {
  const data = new Uint8Array(256 * 256);
  let seed = 7144;
  for (let i = 0; i < data.length; i++) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    data[i] = seed >>> 24;
  }
  const map = new T.DataTexture(data, 256, 256, T.RedFormat);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

const palette = `
  uniform sampler2D grain;
  varying vec3 p;
  const vec3 amber = vec3(1.0, 0.345, 0.12);
  const vec3 ice = vec3(0.115, 0.545, 0.94);
  float noise(vec2 uv){ return texture2D(grain, uv).r - 0.5; }
  float band(float x, float r) {
    float aa = max(0.0001, fwidth(x)*0.62);
    return 1.0 - smoothstep(r-aa, r+aa, abs(x));
  }
`;
const output = `
  gl_FragColor = vec4(rgb, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;

function wall(map) {
  const material = new T.ShaderMaterial({
    uniforms: { grain: { value: map } },
    side: T.BackSide,
    vertexShader: `
      varying vec3 p;
      void main(){
        p = (modelMatrix * vec4(position,1.)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(p,1.);
      }`,
    fragmentShader:
      palette +
      `
      void main(){
        float x = atan(p.x, -p.z) * 6.;
        float y = p.y;
        float s = abs(x);
        float f = fract(s*0.84);
        vec2 uv = vec2(x, y);
        vec3 color = mix(amber, ice, smoothstep(-1.6, 1.6, x));
        float fog = 0.65 + 0.4*noise(uv*.012) + .2*noise(uv*.047) + .1*noise(uv*.14);
        float plume = exp(-.56*abs(y-.05) - .26*abs(s-2.15)) * fog;
        vec3 rgb = vec3(.017, .023, .036) * (1. + noise(uv*.6)*.3);
        rgb += color * .30*plume;
        rgb *= .93 + .08*sin(f*3.14);
        rgb *= 1. - min(.42, band(abs(f-.5)-.499,.004) * .4);
        // Frosted diffusion behind the recessed light strips.
        float a = abs(s-4.05) - .17;
        float b = min(abs(a), abs(s-8.14));
        float end = smoothstep(-.1,.22,y)*(1.-smoothstep(1.98,2.55,y));
        rgb += color * (exp(-3.*b)*.05 + exp(-24.*b)*.27)*end;
        rgb += mix(color, vec3(1.),.22)*band(b,.014)*step(.16,y)*step(y,2.30)*1.4;
        rgb += color * (exp(-15.*abs(y-.08))*.12 + band(y-.08,.007)*.5);
        rgb *= max(.28, 1.-max(0.,y-1.)*.30);
        ` +
      output +
      `
      }`,
  });
  const mesh = new T.Mesh(new T.CylinderGeometry(6, 6, 9, 128, 1, true), material);
  mesh.position.y = 4.46;
  return mesh;
}

function floor(map) {
  const shader = {
    name: 'Rehearsal floor',
    uniforms: {
      color: { value: new T.Color() },
      tDiffuse: { value: null },
      textureMatrix: { value: new T.Matrix4() },
      grain: { value: null },
      lanes: { value: 1.08 },
      marks: { value: Array.from({ length: 6 }, () => new T.Vector2()) },
    },
    vertexShader: `
      uniform mat4 textureMatrix;
      varying vec3 p;
      varying vec4 reflection;
      void main(){
        p = (modelMatrix * vec4(position,1.)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(p,1.);
        reflection = textureMatrix * vec4(position, 1.);
      }`,
    fragmentShader:
      palette +
      `
      uniform sampler2D tDiffuse;
      uniform float lanes;
      uniform vec2 marks[6];
      varying vec4 reflection;
      void main(){
        vec2 uv = p.xz;
        float rough = noise(uv*.33)*.55 + noise(uv*1.3)*.45;
        float r = length(uv);
        float x = abs(p.x);
        vec3 side = mix(amber, ice, smoothstep(-1.5,1.5,p.x));
        vec2 deltaLane = vec2(x-lanes,p.z);
        if (lanes < 0.) {
          deltaLane = uv - marks[0];
          for(int i=1; i<6; i++){
            vec2 offset = uv - marks[i];
            if(dot(offset,offset) < dot(deltaLane,deltaLane)) deltaLane = offset;
          }
        }
        float d = length(deltaLane);
        vec3 rgb = vec3(.034,.046,.064) + vec3(.055,.061,.070)*exp(-.72*d*d);
        rgb += side*(.075*exp(-.42*length(vec2(x-2.5,p.z+2.0))));
        // Mark the fixed metre ring, with a higher contrast tick every quarter turn.
        float angle = atan(deltaLane.x, deltaLane.y);
        float tick = band(sin(angle*12.),.036);
        float ring = band(d-1.,.0027);
        rgb += mix(vec3(.62),side,.78)*.4 *
          (ring*.36 + tick * band(d-1.,.018) + band(sin(angle*2.),.018)*band(d-1.,.051));
        vec2 coord = reflection.xy/reflection.w;
        vec2 delta = vec2(.004,.019) * (1. + rough);
        coord += delta * vec2(rough,noise(uv*.68));
        vec3 mirror = texture2D(tDiffuse, coord).rgb * .22;
        for(int i=1; i<=3; i++){
          vec2 move = delta * float(i) * .72;
          mirror += .13 * (texture2D(tDiffuse,coord+move).rgb + texture2D(tDiffuse,coord-move).rgb);
          delta.x *= -1.;
        }
        rgb += min(mirror,vec3(1.6)) * (.087 + .055 * rough);
        rgb *= (1.+rough*.38) * (1.-smoothstep(2.1,6.,r)*.75);
        ` +
      output +
      `
      }`,
  };
  const options = { shader, textureWidth: 512, textureHeight: 320, multisample: 0, clipBias: 0.001 };
  const mesh = new Reflector(new T.PlaneGeometry(15, 15), options);
  mesh.material.uniforms.grain.value = map;
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}

export function lightRoom(scene) {
  const map = grain();
  const deck = floor(map);
  scene.background = new T.Color(0x10131a);
  const ground = new T.Mesh(new T.PlaneGeometry(12, 12), new T.ShadowMaterial({ opacity: 0.46 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = 0.0008;
  ground.receiveShadow = true;
  ground.renderOrder = 1;
  const surround = wall(map);
  scene.add(deck, surround, ground);
  scene.add(new T.HemisphereLight(0xe4efff, 0xb89995, 1.36));

  function key(color, scale, x, y, z) {
    const l = new T.DirectionalLight(color, scale);
    l.position.set(x, y, z);
    scene.add(l);
    return l;
  }
  const main = key(0xffead2, 2.22, -2.2, 5.7, 3.1);
  main.castShadow = true;
  Object.assign(main.shadow.camera, { left: -3, right: 3, top: 2.4, bottom: -2.4, near: 0.1, far: 13 });
  main.shadow.mapSize.set(2048, 2048);
  main.shadow.bias = -0.00035;
  main.shadow.normalBias = 0.008;
  main.shadow.radius = 6;
  key(0xddeeff, 0.36, 0.5, 0.85, 4.5);
  key(0xff9856, 4.55, -4, 2.7, -4);
  key(0x87d9ff, 5.25, 4, 2.1, -3.7);
  const data = document.createElement('canvas');
  data.width = data.height = 96;
  const ctx = data.getContext('2d');
  const paint = ctx.createRadialGradient(48, 48, 0, 48, 48, 48);
  paint.addColorStop(0, '#000');
  paint.addColorStop(0.42, '#0009');
  paint.addColorStop(1, '#0000');
  ctx.fillStyle = paint;
  ctx.fillRect(0, 0, 96, 96);
  const occlusion = new T.CanvasTexture(data);

  function attach(root, prefix = '') {
    const feet = ['LeftFoot', 'RightFoot'].map(name => {
      const foot = root.getObjectByName(prefix + name);
      const mark = new T.Mesh(
        new T.PlaneGeometry(0.24, 0.45),
        new T.MeshBasicMaterial({ map: occlusion, transparent: true, depthWrite: false }),
      );
      mark.geometry.rotateX(-Math.PI / 2);
      mark.renderOrder = 2;
      scene.add(mark);
      const here = new T.Vector3(),
        forward = new T.Vector3();
      return () => {
        mark.visible = root.visible && !!foot;
        if (!mark.visible) return;
        here.set(0, -0.095, 0.05).applyMatrix4(foot.matrixWorld);
        forward.set(0, 0, 1).transformDirection(foot.matrixWorld);
        mark.position.set(here.x, 0.002, here.z);
        mark.rotation.y = Math.atan2(forward.x, forward.z);
        const h = Math.max(0, here.y);
        mark.scale.setScalar(1 + 1.2 * h);
        mark.material.opacity = 0.75 * Math.exp(-h * 8);
      };
    });
    return () => feet.forEach(update => update());
  }
  function marks(positions) {
    positions.forEach((p, i) => deck.material.uniforms.marks.value[i].set(p.x, p.z));
  }
  let wide = false;
  function lanes(x) {
    const size = x === -2 ? 1.75 : 1;
    if (deck.scale.x !== size) {
      deck.scale.setScalar(size);
      ground.scale.setScalar(size);
      surround.scale.set(size, 1, size);
      main.position.set(-2.2, 5.7, 3.1).multiplyScalar(size);
      main.shadow.camera.far = 13 * size;
      wide = undefined;
    }
    deck.material.uniforms.lanes.value = x;
    if (wide === x < 0) return;
    wide = x < 0;
    const w = x === -2 ? 8 : wide ? 5 : 3,
      h = x === -2 ? 7 : wide ? 3.4 : 2.4;
    Object.assign(main.shadow.camera, { left: -w, right: w, top: h, bottom: -h });
    main.shadow.camera.updateProjectionMatrix();
  }
  return { attach, lanes, marks };
}
