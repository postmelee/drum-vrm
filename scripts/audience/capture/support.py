"""Reconstruct foot contacts and root travel without importing camera motion."""

import numpy as np

from arms import apply, deg, rad, rotate
from fusion import blur, norm, unit


def ease(k):
    t = np.clip(k, 0, 1)
    return t * t * (3 - 2 * t)


def ranges(mask):
    transitions = np.diff(np.r_[False, mask, False].astype(int))
    return zip(np.flatnonzero(transitions == 1), np.flatnonzero(transitions == -1))


def supports(ankle, heading):
    # Look for a low, slow ankle near the load line. Run-length hysteresis
    # avoids phantom footfalls where a shoe is hidden by the other leg.
    height = ankle[:, :, 1]
    gap = height - height.min(axis=1)[:, None]
    speed = norm(np.gradient(ankle, axis=0))
    radius = norm(ankle[:, :, [0, 2]])
    score = blur(gap + 1.04 * speed + 0.33 * np.maximum(0, radius - 0.22), 0.98)
    free = score.min(axis=1)
    planted = (score < np.minimum(0.177, free[:, None] + 0.064)) & (gap < 0.093)
    planted &= np.maximum(speed, radius * 0.23) < 0.181
    for side in range(2):
        for a, b in ranges(~planted[:, side]):
            if b - a <= 2 and a and b < len(planted) and gap[a:b, side].max() < 0.1:
                planted[a:b, side] = True
        for a, b in ranges(planted[:, side]):
            if b - a < 3:
                planted[a:b, side] = False
    # A long spell without support needs a new landing. Insert it where
    # the more extended leg can actually carry weight.
    for a, b in ranges(~planted.any(axis=1)):
        if b - a < 6:
            continue
        for t in range(a, b, 5):
            side = score[t : min(t + 5, b)].mean(axis=0).argmin()
            planted[t : min(t + 4, b), side] = True
    # A pivot is a release followed by a new anchor. Never slide a flat shoe.
    for side in range(2):
        for a, b in list(ranges(planted[:, side])):
            first = a
            for t in range(a + 1, b):
                travel = norm(ankle[t, side] - ankle[first, side])
                if (abs(heading[t] - heading[first]) > rad(74) or travel > 0.37) and t > first + 2:
                    planted[t - 1 : min(t + 2, b), side] = False
                    first = min(t + 2, b - 1)
    return release_edges(planted)


def release_edges(planted):
    # Decode a short pivot as a release, a passing shoe and a landing.
    # Keep at least two supporting samples in each neighbouring stance.
    for foot in planted.T:
        spans = list(ranges(foot))
        for k in range(1, len(spans)):
            a, b = spans[k - 1]
            c, d = spans[k]
            for _ in range(3 - (c - b)):
                if b - a > 2 and b - a >= d - c:
                    b -= 1
                    foot[b] = False
                elif d - c > 2:
                    foot[c] = False
                    c += 1
                else:
                    break
            spans[k] = c, d
    return planted


def influence(foot, a, b):
    # Never let the approach to one anchor move a shoe planted on another.
    # Shorten both easing ramps to the same gap, so the two contributions
    # partition unity even when a fast turn leaves only one frame in air.
    left = np.flatnonzero(foot[max(0, a - 3) : a][::-1])
    right = np.flatnonzero(foot[b : b + 3])
    enter = 1 + left[0] if len(left) else 4
    leave = 1 + right[0] if len(right) else 4
    j = np.arange(max(0, a + 1 - enter), min(len(foot), b + leave - 1))
    w = ease(1 - np.maximum((a - j) / enter, (j - b + 1) / leave))
    return j, w


def travel(ankle, planted):
    # Solve for one world-space point per support AND one pelvis offset
    # per frame. Acceleration is penalized more heavily than velocity.
    n = len(ankle)
    periods = [(i, a, b) for i in range(2) for a, b in ranges(planted[:, i])]
    cols = n + len(periods)
    eye = np.eye(cols)
    blocks = [eye[:n] / 0.121, np.diff(eye[:n], axis=0) / 0.056, np.diff(eye[:n], n=2, axis=0) / 0.014]
    targets = [np.zeros((len(a), 2)) for a in blocks]
    for k, (side, a, b) in enumerate(periods):
        blocks.append((eye[n + k] - eye[a:b]) / 0.054)
        targets.append(ankle[a:b, side][:, [0, 2]] / 0.054)
    A = np.vstack(blocks)
    normal = np.einsum("ij,ik->jk", A, A)
    rhs = np.einsum("ij,ik->jk", A, np.vstack(targets))
    x = np.linalg.solve(normal + 1e-7 * eye, rhs)
    ctr = x[:n]
    ctr *= np.minimum(1, 0.21 / np.maximum(norm(ctr), 0.01))[:, None]
    return ctr, periods, x[n:]


def legs(points, yaw, bank, times, extensions):
    n = len(yaw)
    outward = (rotate(1, yaw) @ rotate(2, bank))[:, :, 0]
    hip = 0.101 * outward[:, None, :] * np.array([1, -1])[None, :, None]
    femur = unit(points[:, 11:13] - points[:, 9:11])
    shin = unit(points[:, 13:15] - points[:, 11:13])
    target = hip + 0.4265 * (femur + shin)
    relative = points[:, 13:15] - points[:, 9:11]
    target = 0.81 * target + 0.19 * (hip + relative)
    target = blur(target, 0.69)
    planted = supports(target, yaw)
    root, periods, anchors = travel(target, planted)
    # In brief unsupported intervals, apply an arc with Earth gravity at
    # source timing. Pelvis and shoes share the same vertical displacement.
    flight = np.zeros(n)
    for a, b in ranges(~planted.any(axis=1)):
        if a and b < n:
            k = np.arange(1, b - a + 1)
            flight[a:b] = 4.905 * k * (b - a + 1 - k) / (30 * 30)
    y = target[:, :, 1]
    lowest = y.min(axis=1)
    h = blur(np.clip(0.095 - lowest, 0.585, 0.941), 1.05) + flight
    h += np.minimum(0.025, np.maximum(0, (-lowest - 0.74) * 0.13))
    feet = np.zeros((n, 2, 7))
    xz = target[:, :, [0, 2]] + root[:, None, :]
    # Do not change the support to solve a crossing. Give the free shoe
    # enough clearance to pass over the laces of the stationary one.
    lifted = np.maximum(0.012, y - lowest[:, None]) + flight[:, None]
    lifted += np.minimum(0.041, 0.175 * norm(np.gradient(target, axis=0)))
    direction = yaw[:, None] + np.array([0.14, -0.14])
    free_xz, free_direction = xz.copy(), direction.copy()
    for (i, a, b), anchor in zip(periods, anchors):
        mean = yaw[a:b].mean() + (0.135 if i == 0 else -0.135)
        # Project once into the common reach envelope of this stance.
        for _ in range(2):
            origin = root[a:b] + hip[a:b, i][:, [0, 2]]
            for o in origin:
                d = anchor - o
                anchor -= d * max(0, 1 - 0.515 / max(0.001, norm(d)))
        j, w = influence(planted[:, i], a, b)
        xz[j, i] += w[:, None] * (anchor - free_xz[j, i])
        direction[j, i] += w * (mean - free_direction[j, i])
        lifted[j, i] *= 1 - w
    separation = norm(xz[:, 0] - xz[:, 1])
    crowd = ease((0.206 - separation) / 0.116)
    for i in range(2):
        swing = lifted[:, i]
        other = lifted[:, 1 - i]
        extra = (0.145 * ease(swing / 0.052) * ease((swing - other + 0.023) / 0.042)) * crowd
        lift = blur(swing + extra, 0.7)
        lift[planted[:, i]] = 0
        height = np.where(planted[:, i], 0, np.maximum(0.002, lift))
        # The contact solver stays authoritative on the floor. Airborne
        # targets reserve a little slack for interpolation and impact recoil.
        orig = root + hip[:, i][:, [0, 2]]
        delta = xz[:, i] - orig
        vertical = height + 0.095 - h - hip[:, i, 1]
        ratio = np.minimum(1, 0.844 / np.maximum(0.01, np.hypot(vertical, norm(delta))))
        ratio = 1 - (1 - ratio) * ease(height / 0.084)
        xz[:, i] = orig + delta * ratio[:, None]
        height = height + vertical * (ratio - 1)
        # A missing ankle can hide the instant of knee extension. A
        # marked straight-leg interval keeps the fitted direction and
        # reserves 15 mm for the bend before returning to measured flexion.
        for side, on, off in extensions:
            if side != i:
                continue
            w = ease(np.minimum(times - on, off - times) / 0.122 + 1)
            if np.any((w > 0) & (height < 0.16)):
                raise ValueError("Mark extension only while a leg is airborne")
            rel = xz[:, i] - orig
            rise = height + 0.095 - h - hip[:, i, 1]
            # Filter angular travel on the arc. Filtering endpoints
            # alone shortens the leg just where it should be extending.
            direction3 = unit(np.column_stack((rel, rise)))
            straight = unit(blur(direction3, 1.15))
            xz[:, i] += w[:, None] * (0.843 * straight[:, :2] - rel)
            height += w * (0.843 * straight[:, 2] - rise)
        shoe = feet[:, i]
        shoe[:, 0] = xz[:, i, 0]
        shoe[:, 2] = xz[:, i, 1]
        shoe[:, 1] = height
        shoe[:, 4] = deg(direction[:, i])
        # The knee plane of a lateral kick may be tilted out of vertical.
        # Trust the measured plane in flexion and fade near a straight knee.
        # Fit the knee plane about the solved thigh-to-ankle axis. The
        # sum of segment lengths is fixed, so the measured difference of
        # their unit vectors gives the closest possible bend direction.
        target3 = (
            np.column_stack((xz[:, i, 0] - root[:, 0], height + 0.095 - h, xz[:, i, 1] - root[:, 1]))
            - hip[:, i]
        )
        cross = np.cross(femur[:, i] - shin[:, i], unit(target3))
        bend = norm(cross)
        side = unit(cross)
        basis = apply(rotate(1, -yaw), side)
        alignment = ease((basis[:, 0] + 0.31) / 0.66)
        load = ease(bend / 0.47) * (0.77 + 0.23 * ease(height / 0.16)) * alignment
        turn = blur(load * np.clip(np.arctan2(-basis[:, 2], basis[:, 0]), -1.15, 1.15), 1.14)
        elevation = blur(load * np.arcsin(np.clip(basis[:, 1], -0.8, 0.8)), 1.2)
        # At full extension the sign of a measured knee plane is
        # particularly unstable. Keep the plane moving through the turn.
        stable = ease((height - 0.42) / 0.33)
        bend_angle = yaw + turn
        bend_angle += stable * (blur(bend_angle, 2.0) - bend_angle)
        shoe[:, 5] = deg(bend_angle - direction[:, i])
        shoe[:, 6] = deg(elevation)
    return root, h, feet, len(periods)
