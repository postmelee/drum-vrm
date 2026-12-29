import { msg } from './i18n';
import * as THREE from 'three';
import { VRMLookAtBoneApplier, type VRM } from '@pixiv/three-vrm';
import { NormalizedHumanoidRigAdapter } from './rig-humanoid';
import { disposeModelSource } from './model-procedural';
import type { Vec3 } from './types';
import { studioShading } from './vrm-materials';

/** VRM 0.0/1.0 normalized retargeting with a stateless secondary-motion policy.
 * The importer aligns v0 source roots before normalized rest capture.
 * Spring state is reset before each pose; update(0) applies humanoid, node
 * constraints, expressions and material updates without spring integration. */
export class VRMHumanoidRigAdapter extends NormalizedHumanoidRigAdapter {
  readonly vrm: VRM;
  private readonly eyeOffset: THREE.Vector3;
  private readonly shade: (studio: boolean) => void;
  constructor(vrm: VRM, id: string) {
    if (vrm.meta?.metaVersion !== '1' && vrm.meta?.metaVersion !== '0') throw new Error(msg("Only VRM 0.0 and 1.0 humanoids are supported.", "VRM 0.0과 1.0 휴머노이드만 지원합니다."));
    if (vrm.meta.metaVersion === '0' && vrm.lookAt) {
      // VRM0FacingBasis already turned the source toward +Z. A second
      // half turn in the look-at applier would invert vertical eye motion.
      vrm.lookAt.faceFront.set(0, 0, 1);
      const applier = vrm.lookAt.applier;
      if (applier instanceof VRMLookAtBoneApplier) applier.faceFront.copy(vrm.lookAt.faceFront);
    }
    const expressions = vrm.expressionManager;
    const blink = expressions?.getExpression('blink') ? ['blink']
      : expressions?.getExpression('blinkLeft') && expressions.getExpression('blinkRight') ? ['blinkLeft', 'blinkRight'] : [];
    const restHead = vrm.humanoid.getRawBoneNode('head');
    const eyeOffset = vrm.lookAt?.offsetFromHeadBone.clone() ?? new THREE.Vector3(0, .06, 0);
    if (restHead) eyeOffset.multiply(restHead.getWorldScale(new THREE.Vector3())).applyQuaternion(restHead.getWorldQuaternion(new THREE.Quaternion()));
    super(vrm.humanoid, vrm.scene, id, {
      springs: new Set(Array.from(vrm.springBoneManager?.joints ?? [], joint => joint.bone)),
      beforePose: gesture => {
        vrm.springBoneManager?.reset();
        if (vrm.lookAt) {
          vrm.lookAt.autoUpdate = false; vrm.lookAt.target = null;
          vrm.lookAt.yaw = gesture?.eyeYaw ?? 0; vrm.lookAt.pitch = gesture?.eyePitch ?? 0;
        }
        expressions?.resetValues();
        if (gesture) for (const name of blink) expressions?.setValue(name, gesture.blink);
      },
      afterPose: () => vrm.update(0),
      disposeSource: () => {
        const skeletons = new Set<THREE.Skeleton>(); vrm.scene.traverse(node => { if (node instanceof THREE.SkinnedMesh) skeletons.add(node.skeleton); });
        skeletons.forEach(skeleton => skeleton.dispose()); disposeModelSource(vrm.scene);
      },
    });
    this.shade = studioShading(vrm);
    this.vrm = vrm; this.eyeOffset = eyeOffset; vrm.firstPerson?.setup(); this.refreshModelVisibility();
  }
  override setVisualOptions(options: { bodyColor?: string; studio?: boolean }): void {
    super.setVisualOptions(options);
    if (options.studio !== undefined) this.shade(options.studio);
  }
  override getPlayerPosition(): Vec3 { return [-this.profile.head[0] + this.eyeOffset.x, this.profile.head[1] + this.eyeOffset.y, this.profile.head[2] + this.eyeOffset.z + .035]; }
}
