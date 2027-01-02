import * as T from 'three';
import { applyPose, makeRig } from '../../../scripts/audience/floor-rig.mjs';
import type { Listener } from './people.ts';
import type { choreograph } from './choreography.ts';
import { floorY, type house } from './room.ts';

// A texture row holds the 28 skin matrices of one person. Only the
// poses and world matrices change when the transport moves. Garment
// multipliers use a vertex mask, preserving the ink, skin and seams.
const attributes = `
attribute vec4 skinIndex, skinWeight;
attribute float fabric, dancer;
attribute vec3 topDye, legDye, hatDye;
uniform highp sampler2D jointPalette;
varying vec3 floorPoint;
mat4 joint(float bone){
 int x = int(bone) * 4, y = int(dancer);
 return mat4(texelFetch(jointPalette, ivec2(x,y), 0),
             texelFetch(jointPalette, ivec2(x+1,y), 0),
             texelFetch(jointPalette, ivec2(x+2,y), 0),
             texelFetch(jointPalette, ivec2(x+3,y), 0));
}
`;
const deform = `
mat4 skin = skinWeight.x * joint(skinIndex.x);
if(skinWeight.y>0.)skin += skinWeight.y * joint(skinIndex.y);
if(skinWeight.z>0.)skin += skinWeight.z * joint(skinIndex.z);
if(skinWeight.w>0.)skin += skinWeight.w * joint(skinIndex.w);
objectNormal = mat3(skin) * objectNormal;
`;
const dye = `
if(fabric>0.5) vColor.rgb *= fabric<1.5 ? topDye : (fabric<2.5 ? legDye : hatDye);
`;
const vertexPosition = `
transformed = (skin * vec4(transformed, 1.)).xyz;
vec3 pt = (instanceMatrix * vec4(transformed,1.)).xyz;
// Falloff from the stage towards the rear, with a pool of light over
// the open floor. Darken clothes under neighbouring shoulders.
float pool = 1.-smoothstep(1.8,4.6,length((pt.xz-vec2(0.,7.95))*vec2(1.,1.32)));
float rear = smoothstep(5.,14.,pt.z);
float light = (.235 + .29 * smoothstep(-.92,.53,pt.y) + .29*pool) * (1.-.71*rear);
vColor.rgb = min(vColor.rgb,vec3(1.)) * light;
floorPoint=pt;
`;

// Grazing light catches faces, raised fists and shoulders against the
// unlit part of the floor. The directions are fixed to the stage.
const edgeLight = `
vec3 nHouse = normalize((vec4(normal,0.)*viewMatrix).xyz);
float sky = .45+.55*smoothstep(-.14,.54,nHouse.y);
float graze = pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),2.2);
float lamp = sky * (.08+.92*graze) * (1.-.77*smoothstep(6.,14.,floorPoint.z));
vec3 houseBlue=vec3(.054,.32,.65)*max(0.,dot(nHouse,normalize(vec3(-.7,.73,-.87))));
vec3 houseWarm=vec3(.68,.22,.06)*max(0.,dot(nHouse,normalize(vec3(.94,.57,-.74))));
outgoingLight += (houseBlue+houseWarm)*lamp*housePower;
#include <opaque_fragment>
`;

export function skinBatches(
  root: T.Group,
  meshes: T.SkinnedMesh[],
  people: Listener[],
  acts: ReturnType<typeof choreograph>,
  room: ReturnType<typeof house>,
) {
  const rig = makeRig(),
    joints = Object.values(rig.bones);
  const names = joints.map(b => b.name);
  const matrices = new Float32Array(people.length * joints.length * 16);
  const texture = new T.DataTexture(matrices, joints.length * 4, people.length, T.RGBAFormat, T.FloatType);
  const material = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.855 });
  const power = { value: 1 };
  material.onBeforeCompile = shader => {
    shader.uniforms.jointPalette = { value: texture };
    shader.uniforms.housePower = power;
    shader.fragmentShader =
      'varying vec3 floorPoint;\nuniform float housePower;\n' +
      shader.fragmentShader.replace('#include <opaque_fragment>', edgeLight);
    shader.vertexShader = shader.vertexShader
      .replace('#include <skinning_pars_vertex>', attributes)
      .replace('#include <color_vertex>', '#include <color_vertex>\n' + dye)
      .replace('#include <skinnormal_vertex>', deform)
      .replace('#include <skinning_vertex>', vertexPosition);
  };
  const batches = meshes.map((mesh, i) => {
    const group = people.filter(p => p.style === i);
    if (!group.length) return;
    if (mesh.skeleton.bones.length !== names.length || mesh.skeleton.bones.some((b, j) => b.name !== names[j]))
      throw Error('Unexpected audience joint order');
    const g = mesh.geometry,
      mask = new Float32Array(g.attributes.position.count);
    const defaults = mesh.userData.baseColors;
    if (defaults?.length !== 3) throw Error('Missing audience garment colours');
    for (const [k, key] of ['shirt', 'pants', 'cap'].entries()) {
      for (const [start, count] of mesh.userData.wardrobe[key]) mask.fill(k + 1, start, start + count);
    }
    g.setAttribute('fabric', new T.BufferAttribute(mask, 1));
    g.setAttribute(
      'dancer',
      new T.InstancedBufferAttribute(
        Float32Array.from(group, p => p.id),
        1,
      ),
    );
    for (const [k, part] of (['shirt', 'pants', 'cap'] as const).entries()) {
      const base = new T.Color(defaults[k]);
      const colors = group.flatMap(p => {
        const c = new T.Color(p[part]);
        return [c.r / base.r, c.g / base.g, c.b / base.b];
      });
      g.setAttribute(['topDye', 'legDye', 'hatDye'][k], new T.InstancedBufferAttribute(new Float32Array(colors), 3));
    }
    const batch = new T.InstancedMesh(g, material, group.length);
    batch.frustumCulled = false;
    batch.name = mesh.name;
    batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
    root.add(batch);
    return { batch, group };
  });
  const size = new T.Vector3(),
    transform = new T.Matrix4(),
    bone = new T.Matrix4(),
    foot = new T.Matrix4();
  const bind = meshes[0].skeleton.boneInverses;
  return (time: number, level: number) => {
    power.value = 0.22 + 0.46 * level;
    for (const entry of batches) {
      if (!entry) continue;
      const { batch, group } = entry;
      for (const [slot, p] of group.entries()) {
        const { pose, mark } = acts[p.id](time);
        applyPose(rig, pose);
        transform.makeRotationY(mark.yaw).scale(size.setScalar(p.scale));
        transform.setPosition(mark.x, floorY, mark.z);
        batch.setMatrixAt(slot, transform);
        for (let j = 0; j < joints.length; j++) {
          bone.multiplyMatrices(joints[j].matrixWorld, bind[j]).toArray(matrices, (p.id * joints.length + j) * 16);
        }
        room.body(p.id, transform, rig.bones);
        room.put(p.id * 2, foot.multiplyMatrices(transform, rig.bones.LeftFoot.matrixWorld));
        room.put(p.id * 2 + 1, foot.multiplyMatrices(transform, rig.bones.RightFoot.matrixWorld));
      }
      batch.instanceMatrix.needsUpdate = true;
    }
    texture.needsUpdate = true;
  };
}
