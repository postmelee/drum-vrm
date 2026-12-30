"""Observe one visible dancer in a local clip. Only joint coordinates leave the detector."""

import argparse
import hashlib
import json
import os
import struct
import subprocess
from contextlib import contextmanager
from pathlib import Path

import cv2
import mediapipe as mp
from mediapipe.tasks import python
from mediapipe.tasks.python import vision

# MediaPipe pose_landmarker_heavy, float16, version 1. Weights are not bundled.
MODEL = "64437af838a65d18e5ba7a0d39b465540069bc8aae8308de3e318aad31fcbc7b"
# Nose, then L/R ears, shoulders, elbows, wrists, hips, knees, ankles, heels, toes.
INDICES = [0, 7, 8, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32]


def variant(det, pixels, flipped=False):
    if flipped:
        pixels = cv2.flip(pixels, 1)
    image = mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(pixels, cv2.COLOR_BGR2RGB))
    result = det.detect(image)
    if not result.pose_world_landmarks:
        return None
    world = result.pose_world_landmarks[0]
    normalized = result.pose_landmarks[0]
    pose = []
    for i in INDICES:
        # Restore the original side labels after a second pass on the mirrored image.
        j = (i + (1 if i % 2 else -1)) if flipped and i else i
        w, u = world[j], normalized[j]
        values = (
            (-1 if flipped else 1) * w.x,
            -w.y,
            -w.z,
            (1 - u.x if flipped else u.x),
            u.y,
            u.visibility,
            u.presence,
        )
        pose.append([round(v, 5) for v in values])
    return pose


@contextmanager
def detectors(model, apple):
    if hashlib.sha256(model.read_bytes()).hexdigest() != MODEL:
        raise ValueError("Expected the pinned Pose Landmarker Heavy v1 task.")
    options = vision.PoseLandmarkerOptions(
        base_options=python.BaseOptions(model_asset_path=str(model)),
        running_mode=vision.RunningMode.IMAGE,
        num_poses=1,
        min_pose_detection_confidence=0.28,
        min_pose_presence_confidence=0.26,
        output_segmentation_masks=False,
    )
    with vision.PoseLandmarker.create_from_options(options) as detector:
        if not apple:
            yield detector, None
            return
        with subprocess.Popen(
            [os.fspath(apple.resolve(strict=True))], stdin=subprocess.PIPE, stdout=subprocess.PIPE
        ) as child:
            try:
                if child.stdout.readline().strip() != b"READY":
                    raise ValueError("No response from Vision")
                yield detector, child
            finally:
                child.stdin.close()
                if child.wait(timeout=30):
                    raise ValueError("Vision stopped unexpectedly")


def observe(detector, apple, frame, seconds, pixels):
    data = {
        "frame": frame,
        "t": seconds,
        "size": list(pixels.shape[:2][::-1]),
        "sample": [variant(detector, pixels), variant(detector, pixels, True)],
    }
    if apple:
        ok, compressed = cv2.imencode(".jpg", pixels, [cv2.IMWRITE_JPEG_QUALITY, 95])
        if not ok:
            raise ValueError("Vision input conversion failed")
        apple.stdin.write(struct.pack("<IdI", frame, seconds, len(compressed)))
        apple.stdin.write(compressed)
        apple.stdin.flush()
        joints = json.loads(apple.stdout.readline())
        if frame != joints["frame"]:
            raise ValueError("Vision frame mismatch")
        data.update(joints)
    return data


def track(args):
    if not args.video.is_file():
        raise ValueError("Choose a local video file.")
    video = cv2.VideoCapture(str(args.video.resolve()))
    try:
        fps = video.get(cv2.CAP_PROP_FPS)
        if not video.isOpened() or not 1 <= fps <= 240:
            raise ValueError("Expected a readable video with 1–240 frames per second.")
        with detectors(args.model, args.vision) as (det, apple), args.output.open("x") as out:
            previous = -1
            i = 0
            while True:
                ok, pixels = video.read()
                if not ok:
                    break
                t = video.get(cv2.CAP_PROP_POS_MSEC) / 1000
                if not t > previous:
                    t = max(i / fps, previous + 1 / fps)
                previous = t
                data = observe(det, apple, i, t, pixels)
                print(json.dumps(data, separators=(",", ":"), allow_nan=False), file=out, flush=True)
                i += 1
            if not i:
                raise ValueError("The clip produced no frames.")
            print(i, "observations")
    finally:
        video.release()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("video", type=Path)
    parser.add_argument("output", type=Path, help="New local NDJSON file")
    parser.add_argument("--model", type=Path, required=True)
    parser.add_argument(
        "--vision", type=Path, help="Optional executable compiled from vision.m on macOS"
    )
    cv2.setNumThreads(1)
    track(parser.parse_args())
