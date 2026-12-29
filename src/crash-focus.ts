import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { focusProgress, type CrashFocus } from './camera-track';
import type { Vec3 } from './types';

// A thin lens interpolates in reciprocal depth. The head bone is behind
// the face and the kit coordinates are reflected in the display root.
export function focusPlane(camera: THREE.PerspectiveCamera, target: Vec3, head: THREE.Vector3,
  focus: CrashFocus, time: number) {
  camera.updateMatrixWorld();
  const point = new THREE.Vector3(-target[0],target[1],target[2]);
  const near = Math.max(.1,-point.applyMatrix4(camera.matrixWorldInverse).z);
  const far = Math.max(.1,-head.clone().applyMatrix4(camera.matrixWorldInverse).z-.09);
  return THREE.MathUtils.lerp(1/near,1/far,focusProgress(focus,time));
}

// Gather a disk of samples from one color + depth exposure. Reject distant
// colors on the sharp foreground, but allow a soft near edge over the face.
const fragmentShader = `
uniform sampler2D image, depths;
uniform vec2 pixel, clipPlanes;
uniform float plane, aperture, radius;
varying vec2 coord;
float coc(vec2 uv) {
  float reciprocal = mix(clipPlanes.x,clipPlanes.y,texture2D(depths,uv).x);
  return clamp((reciprocal-plane)*aperture,-radius,radius);
}
void main() {
  float center = coc(coord);
  vec3 color = texture2D(image,coord).rgb;
  float weight = 1.0;
  vec2 dir = vec2(1.,0.);
  for(int i=0;i<40;i++){
    dir = mat2(-.737369,.67549,-.67549,-.737369)*dir;
    float distancePx = radius*sqrt((float(i)+.5)/40.);
    vec2 uv = coord + pixel*dir*distancePx;
    float sampleCoc = coc(uv);
    float reach = abs(max(sampleCoc,center));
    if (center > 0. && sampleCoc < center) reach = max(0.,sampleCoc);
    float amount = smoothstep(distancePx-.75,distancePx+.75,reach);
    color += texture2D(image,uv).rgb*amount;
    weight += amount;
  }
  gl_FragColor = vec4(color/weight,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class FocusPass {
  private readonly target: THREE.WebGLRenderTarget;
  private readonly material: THREE.ShaderMaterial;
  private readonly quad: FullScreenQuad;

  constructor(renderer: THREE.WebGLRenderer) {
    const hdr = renderer.extensions.has('EXT_color_buffer_float');
    this.target = new THREE.WebGLRenderTarget(1,1,{
      type:hdr ? THREE.HalfFloatType : THREE.UnsignedByteType,
      samples:2,
      depthTexture:new THREE.DepthTexture(1,1),
    });
    this.material = new THREE.ShaderMaterial({
      depthWrite:false, depthTest:false,
      uniforms:{
        image:{value:this.target.texture}, depths:{value:this.target.depthTexture},
        pixel:{value:new THREE.Vector2()}, clipPlanes:{value:new THREE.Vector2()},
        plane:{value:0}, aperture:{value:0}, radius:{value:0},
      },
      vertexShader:`varying vec2 coord;
        void main(){ coord=uv; gl_Position=vec4(position.xy,0.,1.); }`,
      fragmentShader,
    });
    this.quad = new FullScreenQuad(this.material);
  }

  render(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera,
    plane: number, blur: number, draw: () => void) {
    const {width,height} = renderer.domElement;
    this.target.setSize(width,height);
    const u = this.material.uniforms;
    u.pixel.value.set(1/width,1/height);
    u.clipPlanes.value.set(1/camera.near,1/camera.far);
    u.plane.value = plane;
    const scale = height*camera.zoom;
    u.radius.value = Math.max(1,scale*.021*blur);
    u.aperture.value = scale*.015*blur / Math.tan(camera.fov*Math.PI/360);
    const previous = renderer.getRenderTarget();
    try {
      renderer.setRenderTarget(this.target);
      draw();
    } finally {
      renderer.setRenderTarget(previous);
    }
    this.quad.render(renderer);
  }

  dispose() {
    this.target.dispose();
    this.material.dispose();
    this.quad.dispose();
  }
}
