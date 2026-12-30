// Optional local macOS 14+ cross-check. Input is a little-endian frame number,
// presentation time, byte count and encoded image. No files are written.
// The 2D and 3D arrays share the shoulder-to-ankle order used by track.py.
// The first three 3D points are the head centre, crown and shoulder centre.
#import <Foundation/Foundation.h>
#import <Vision/Vision.h>
#include <math.h>
#include <stdio.h>
static NSNumber *small(double n) {
  return [NSNumber numberWithDouble:isfinite(n) ? round(n * 100000.0) / 100000.0 : 0.0];
}
int main(void) {
  @autoreleasepool {
    NSArray *joints2 = @[
      VNHumanBodyPoseObservationJointNameNose, VNHumanBodyPoseObservationJointNameLeftEar,
      VNHumanBodyPoseObservationJointNameRightEar, VNHumanBodyPoseObservationJointNameLeftShoulder,
      VNHumanBodyPoseObservationJointNameRightShoulder, VNHumanBodyPoseObservationJointNameLeftElbow,
      VNHumanBodyPoseObservationJointNameRightElbow, VNHumanBodyPoseObservationJointNameLeftWrist,
      VNHumanBodyPoseObservationJointNameRightWrist, VNHumanBodyPoseObservationJointNameLeftHip,
      VNHumanBodyPoseObservationJointNameRightHip, VNHumanBodyPoseObservationJointNameLeftKnee,
      VNHumanBodyPoseObservationJointNameRightKnee, VNHumanBodyPoseObservationJointNameLeftAnkle,
      VNHumanBodyPoseObservationJointNameRightAnkle
    ];
    NSArray *joints3 = @[
      VNHumanBodyPose3DObservationJointNameCenterHead, VNHumanBodyPose3DObservationJointNameTopHead,
      VNHumanBodyPose3DObservationJointNameCenterShoulder,
      VNHumanBodyPose3DObservationJointNameLeftShoulder,
      VNHumanBodyPose3DObservationJointNameRightShoulder,
      VNHumanBodyPose3DObservationJointNameLeftElbow, VNHumanBodyPose3DObservationJointNameRightElbow,
      VNHumanBodyPose3DObservationJointNameLeftWrist, VNHumanBodyPose3DObservationJointNameRightWrist,
      VNHumanBodyPose3DObservationJointNameLeftHip, VNHumanBodyPose3DObservationJointNameRightHip,
      VNHumanBodyPose3DObservationJointNameLeftKnee, VNHumanBodyPose3DObservationJointNameRightKnee,
      VNHumanBodyPose3DObservationJointNameLeftAnkle, VNHumanBodyPose3DObservationJointNameRightAnkle
    ];
    printf("READY\n");
    fflush(stdout);
    uint32_t index, len;
    double t;
    while (fread(&index, 4, 1, stdin) == 1 && fread(&t, 8, 1, stdin) == 1 &&
           fread(&len, 4, 1, stdin) == 1) {
      @autoreleasepool {
        if (len > 32000000 || !len)
          return 2;
        NSMutableData *image = [NSMutableData dataWithLength:len];
        if (fread(image.mutableBytes, len, 1, stdin) != 1)
          return 3;
        VNImageRequestHandler *handler = [[VNImageRequestHandler alloc] initWithData:image options:@{}];
        VNDetectHumanBodyPose3DRequest *world = [[VNDetectHumanBodyPose3DRequest alloc] init];
        VNDetectHumanBodyPoseRequest *screen = [VNDetectHumanBodyPoseRequest new];
        NSError *err = nil;
        [handler performRequests:@[ screen, world ] error:&err];
        NSMutableArray *points = [NSMutableArray new], *metric = [NSMutableArray new];
        VNHumanBodyPoseObservation *two = screen.results.firstObject;
        VNHumanBodyPose3DObservation *three = world.results.firstObject;
        if (two)
          for (NSString *name in joints2) {
            VNRecognizedPoint *p = [two recognizedPointForJointName:name error:NULL];
            [points addObject:@[ small(p.location.x), small(1 - p.location.y), small(p.confidence) ]];
          }
        if (three)
          for (NSString *name in joints3) {
            VNHumanBodyRecognizedPoint3D *p = [three recognizedPointForJointName:name error:NULL];
            VNPoint *v = [three pointInImageForJointName:name error:NULL];
            simd_float4 x = p.position.columns[3];
            [metric addObject:@[ small(x.x), small(x.y), small(x.z), small(v.x), small(1 - v.y) ]];
          }
        NSData *out = [NSJSONSerialization dataWithJSONObject:@{
          @"frame" : @(index),
          @"t" : @(t),
          @"two" : points,
          @"three" : metric
        }
                                                      options:0
                                                        error:NULL];
        fwrite(out.bytes, 1, out.length, stdout);
        putchar('\n');
        fflush(stdout);
      }
    }
  }
  return 0;
}
