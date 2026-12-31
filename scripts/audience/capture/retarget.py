"""Retarget local observations to the anonymous concert rig, without video or music."""

import argparse
import json
import re
from pathlib import Path

import numpy as np

from arms import apply, arm, rad, deg, rotate
from support import legs, ease
from spine import fit_spine
from fusion import blur, fuse, unit, norm

SLOTS = {"Windmill", "Rebound", "Slam", "NY_Mosh", "FL_Mosh", "NY_TwoStep", "FL_Stomp"}


def wrap(angle):
    return np.arctan2(np.sin(angle), np.cos(angle))


def facing(side):
    return np.arctan2(-side[:, 2], side[:, 0])


def orient(observation, clip):
    # Heading guides only disambiguate turns and rear views. They carry
    # no joint animations. Retain the observed rib-cage lead over the hips.
    points = observation.world
    side = unit(points[:, 3] - points[:, 4])
    pelvis = unit(points[:, 9] - points[:, 10])
    upper = facing(side)
    lower = facing(pelvis)
    twist = wrap(upper - lower)
    measured = lower + 0.21 * twist
    guide = observation.facing
    if guide is not None:
        angle = guide + np.clip(wrap(measured - guide), -1.07, 1.07) * 0.76
        twist = np.where(np.abs(twist) > rad(102), 0, twist)
    else:
        angle = np.unwrap(measured)
    angle = blur(angle, 1.13)
    turn = round((angle[-1] - angle[0]) / (2 * np.pi))
    if "direction" in clip:
        base = rad(float(clip["direction"]))
    else:
        base = (angle[0] + angle[-1] - turn * 2 * np.pi) * 0.5
    points = apply(rotate(1, -base), points)
    hips = angle - base
    yaw = hips + blur(np.clip(twist, -1.22, 1.22), 0.94) * 0.92
    trunk = unit(points[:, 3:5].mean(1))
    local = apply(rotate(1, -(0.7 * yaw + 0.3 * hips)), trunk)
    forward = blur(np.arctan2(local[:, 2], np.maximum(0.08, local[:, 1])), 0.82)
    lean = np.clip(1.28 * forward, rad(-51), rad(108))
    roll = blur(0.66 * np.arcsin(np.clip(side[:, 1], -0.97, 0.97)) - 0.59 * np.arcsin(local[:, 0]), 0.9)
    bank = blur(np.arcsin(np.clip(pelvis[:, 1], -0.64, 0.64)) * 0.56, 1.36)
    tilt = (0.51 + 0.34 * ease((np.abs(lean) - rad(47)) / rad(55))) * lean
    tilt, bank, lean, roll, yaw = fit_spine(points, hips, tilt, bank, lean, roll, yaw)
    ears = points[:, 1] - points[:, 2]
    head_turn = np.where(norm(ears) > 0.066, np.clip(wrap(facing(ears) - yaw), -0.94, 0.94), 0)
    head_yaw = yaw + blur(head_turn, 1.48) * 0.72
    neck = apply(rotate(1, -head_yaw), points[:, 0] - points[:, 3:5].mean(1))
    glance = np.arctan2(neck[:, 2], neck[:, 1]) - 0.67
    pitch = lean + np.clip(blur(wrap(glance - lean), 1.27), -0.83, 0.94)
    head_roll = blur(0.54 * roll - 0.41 * np.arctan2(neck[:, 0], np.maximum(0.12, neck[:, 1])), 1.2)
    head = np.stack([pitch, head_yaw, head_roll], axis=1)
    return points, hips, tilt, bank, yaw, lean, roll, head, base


def corrections(observation, clip):
    # Sparse support for image-edge truncation. Interpolate *only* inside
    # explicit local time spans. Keep corrections separate from detector data.
    for mark in clip.get("gaps", []):
        j = mark["joint"]
        if not isinstance(j, int) or j not in (5, 6, 7, 8, 11, 12, 13, 14):
            raise ValueError("Expected distal limb")
        keys = np.array(mark["keys"], float)
        if (
            keys.ndim != 2
            or len(keys) < 2
            or keys.shape[1] != 4
            or not np.isfinite(keys).all()
            or keys[0, 0] < observation.t[0] - 1e-6
            or keys[-1, 0] > observation.t[-1] + 1e-6
            or not np.all(np.diff(keys[:, 0]) > 0)
        ):
            raise ValueError("Provide increasing [seconds, x, y, z] estimates around a gap")
        a = observation.t
        span = (a >= keys[0, 0] - 1e-6) & (a <= keys[-1, 0] + 1e-6)
        weight = blur(span.astype(float), 0.88)
        target = np.column_stack([np.interp(a, keys[:, 0], k) for k in keys[:, 1:].T])
        point = observation.world[:, j]
        point += weight[:, None] * (target - point)


def retarget(rows, clip):
    name = clip["name"]
    slot = clip["move"]
    beats = clip.get("beats", 8)
    track = fuse(rows, clip)
    observed = track.world.copy()
    corrections(track, clip)
    points, hips, tilt, bank, yaw, lean, roll, head, base = orient(track, clip)
    root, height, feet, anchors = legs(points, hips, bank, track.t, clip.get("extension", []))
    pelvis = np.column_stack((root[:, 0], height, root[:, 1], deg(hips), deg(tilt), deg(bank)))
    arms = []
    residual = []
    for i, sign in enumerate((1, -1)):
        upper = points[:, 5 + i] - points[:, 3 + i]
        lower = points[:, 7 + i] - points[:, 5 + i]
        inverse = rotate(1, -yaw)
        params, err = arm(
            sign, lean * 0.59, roll * 0.83, yaw, apply(inverse, upper), apply(inverse, lower)
        )
        arms.append(params)
        residual.extend(err)
    frames = np.column_stack(
        [pelvis, deg(lean), deg(roll), deg(yaw), deg(head), *arms, feet[:, 0], feet[:, 1]]
    )
    if frames.shape[1] != 38 or not np.isfinite(frames).all():
        raise ValueError("Invalid rig values")
    result = dict(
        name=name,
        move=slot,
        beats=beats,
        seconds=round(track.t[-1] - track.t[0], 6),
        frames=frames.round(6).tolist(),
    )
    if "hand" in clip:
        side, on, off, x, z = clip["hand"]
        result["hand"] = [side, round(on - track.t[0], 6), round(off - track.t[0], 6), x, z]
    stats = dict(
        **track.stats,
        anchors=anchors,
        corrections=len(clip.get("gaps", [])),
        peak_shoe_m=round(float(feet[:, :, 1].max()), 3),
        wrist_fit_mm=np.round(1000 * np.percentile(residual, [50, 95]), 1).tolist(),
        heading_deg=np.round(deg([hips[0], hips[-1]]), 1).tolist(),
    )
    trace = dict(
        start=clip["start"],
        direction=float(deg(base)),
        edits=[[gap["joint"], gap["keys"][0][0], gap["keys"][-1][0]] for gap in clip.get("gaps", [])],
        points=observed.round(5).tolist(),
        confidence=track.confidence.round(3).tolist(),
    )
    return result, stats, trace


def output(path, data):
    with path.open("x") as f:
        json.dump(data, f, allow_nan=False, separators=(",", ":"))


def validate(plan):
    """Reject ambiguous edits before starting any fits or writing outputs."""
    if not isinstance(plan, list) or not 1 <= len(plan) <= 48:
        raise ValueError("Choose 1 to 48 motion clips")
    names = set()
    for clip in plan:
        name = clip.get("name")
        if not isinstance(name, str) or not re.fullmatch(r"[a-zA-Z][a-zA-Z0-9_]{0,30}", name):
            raise ValueError("Expected a simple clip name")
        if name.lower() in names:
            raise ValueError("Use unique clip names ignoring case")
        names.add(name.lower())
        if clip.get("move") not in SLOTS or clip.get("beats", 8) not in (4, 8):
            raise ValueError("Expected a valid move and 4 or 8 beats")
        start, end = clip["start"], clip["end"]
        if (
            not np.isfinite([start, end, clip.get("direction", 0)]).all()
            or start < 0
            or not 0.65 <= round(end - start, 6) <= 12
        ):
            raise ValueError("Expected valid cut times and heading")
        if "facing" in clip:
            pairs = np.asarray(clip["facing"], float)
            if (
                pairs.ndim != 2
                or pairs.shape[1] != 2
                or not np.isfinite(pairs).all()
                or not np.all(np.diff(pairs[:, 0]) > 0)
            ):
                raise ValueError("Expected increasing [seconds, heading] pairs")
        for side, on, off in clip.get("extension", []):
            if side not in (0, 1) or not start <= on <= off <= end:
                raise ValueError("Expected a leg and an airborne interval within the cut")
        if "hand" in clip:
            side, on, off, x, z = clip["hand"]
            if (
                side not in (0, 1)
                or not start + 0.61 - 1e-7 <= on <= off <= end - 0.61 + 1e-7
                or not np.hypot(x, z) <= 0.96
            ):
                raise ValueError("Expected a reachable support hand and 0.61 s of room on both ends")


def convert(args):
    plan = json.loads(args.cuts.read_text())
    validate(plan)
    if args.evidence and (args.output.resolve() == args.evidence.resolve() or args.evidence.exists()):
        raise ValueError("Choose a different, new diagnostics file")
    if args.output.exists():
        raise ValueError("Choose a new motion bank file")
    rows = sorted(
        (json.loads(line) for line in args.observations.read_text().splitlines() if line.strip()),
        key=lambda row: row["t"],
    )
    clips = []
    traces = {}
    for cut in plan:
        clip, stats, trace = retarget(rows, cut)
        clips.append(clip)
        traces[clip["name"]] = {**trace, "stats": stats}
        print(clip["name"], json.dumps(stats))
    output(args.output, dict(version=1, clips=clips))
    if args.evidence:
        output(args.evidence, traces)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("observations", type=Path)
    parser.add_argument("cuts", type=Path, help="JSON array of isolated motion intervals")
    parser.add_argument("output", type=Path, help="New private motion bank")
    parser.add_argument("--evidence", type=Path, help="Optional separate private fit diagnostics")
    convert(parser.parse_args())
