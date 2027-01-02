"""Robust joint tracks from one or two estimators, independent of the venue and music."""

from dataclasses import dataclass

import numpy as np
from scipy.ndimage import gaussian_filter1d, median_filter
from scipy.linalg import solveh_banded

LENGTHS = [
    (3, 4, 0.38),
    (9, 10, 0.224),
    (3, 9, 0.485),
    (4, 10, 0.485),
    (3, 5, 0.305),
    (4, 6, 0.305),
    (5, 7, 0.26),
    (6, 8, 0.26),
    (9, 11, 0.43),
    (10, 12, 0.43),
    (11, 13, 0.43),
    (12, 14, 0.43),
]
BOTH = np.array([0, 2, 1, 4, 3, 6, 5, 8, 7, 10, 9, 12, 11, 14, 13])


def norm(v):
    return np.linalg.norm(v, axis=-1)


def unit(v):
    return v / np.maximum(1e-8, norm(v))[..., None]


def blur(x, sigma):
    return gaussian_filter1d(x, sigma, axis=0, mode="nearest")


def fill(array, mask):
    """Interpolate unreliable samples. Hold at edges, never import points across cuts."""
    if not mask.any():
        raise ValueError("Insufficient observable frames")
    steps = np.arange(len(mask))
    x = array.reshape(len(array), -1)
    return np.stack([np.interp(steps, steps[mask], col[mask]) for col in x.T], axis=1).reshape(
        array.shape
    )


def align_apple(body, pixels):
    # Vision's metric pelvis lives in its own coordinate frame. Recover a proper
    # camera basis from the paired 2D projections (orthographic Procrustes).
    xyz = body[3:, :3]
    screen = pixels[3:]
    M = np.linalg.lstsq(xyz - xyz.mean(0), screen - screen.mean(0), rcond=None)[0].T
    u, _, vt = np.linalg.svd(M, full_matrices=False)
    xy = u @ vt
    result = body[:, :3] @ np.vstack([xy, np.cross(*xy)]).T
    # Ear slots are missing. The first point is head centre, not the nose.
    result[:3] = result[0]
    return result


def projection(world, screen, weight):
    scales = []
    for a, b, _ in LENGTHS:
        delta = norm(world[a, :2] - world[b, :2])
        if min(weight[a], weight[b]) > 0.18 and delta > 0.12:
            scales.append(norm(screen[a] - screen[b]) / delta)
    return np.median(scales) if len(scales) >= 3 else 0


def observe(frame):
    # All positions use metres relative to the centre of the pelvis. Only the
    # first two coordinates of a 2D observation receive data weights.
    world = np.zeros((4, 15, 3))
    uv = np.zeros((4, 15, 2))
    scores = np.zeros((4, 15))
    avail = np.zeros(4, dtype=bool)
    pixels = np.array(frame["size"]) * np.array([1, -1])
    scale = []
    for k, raw in enumerate([*frame["sample"], frame.get("three"), frame.get("two")]):
        if not raw:
            continue
        a = np.asarray(raw, float)[:15]
        if a.ndim != 2 or a.shape[0] != 15 or a.shape[1] < (7, 7, 5, 3)[k] or not np.isfinite(a).all():
            continue
        uv[k] = a[:, 3:5] * pixels if k < 3 else a[:, :2] * pixels
        if k < 2:
            world[k] = a[:, :3]
            scores[k] = np.clip(a[:, 5], 0, 1) ** 0.62 * np.clip(a[:, 6], 0, 1)
        elif k == 2:
            world[k] = align_apple(a, uv[k])
            uv[k, :3] = uv[k, 0]
            scores[k] = 0.48
            scores[k, :3] = [0.24, 0, 0]
        else:
            scores[k] = np.clip(a[:, 2] * 1.38, 0, 1)
        hips, shoulders = uv[k, 9:11].mean(0), uv[k, 3:5].mean(0)
        if (
            min(scores[k, 9:11]) < 0.08
            or min(scores[k, 3:5]) < 0.06
            or shoulders[1] < hips[1] - abs(pixels[1]) * 0.1
        ):
            scores[k] = 0
            continue
        if k < 3:
            world[k] -= world[k, 9:11].mean(0)
            ratios = [
                norm(world[k, a] - world[k, b]) / d
                for a, b, d in LENGTHS
                if min(scores[k, [a, b]]) > 0.12
            ]
            ref = np.median(ratios) if ratios else 0
            if not 0.55 < ref < 1.7:
                scores[k] = 0
                continue
            world[k] /= ref
            sc = projection(world[k], uv[k], scores[k])
            if 0.13 < sc / max(abs(pixels)) < 2:
                scale.append(sc)
        avail[k] = True
        uv[k] -= hips
    return world, uv, scores, avail, np.median(scale) if scale else 0


def track_labels(points, weight, ids, facing):
    # Each bilateral chain has eight candidate tracks per frame. A short
    # occlusion can invert both left/right predictions without inverting time.
    # Choose the temporally consistent path first, then fuse *all* estimates.
    ids = np.asarray(ids)
    obs = np.concatenate([points[:, :, ids], points[:, :, BOTH[ids]]], axis=1)
    w = np.concatenate([weight[:, :, ids], weight[:, :, BOTH[ids]]], axis=1)
    m = len(ids)
    levels = np.mean(w[:, :, :, 0], axis=-1)
    error = 0.46 * (1 - levels) + np.array([0, 0, 0.24, 0.105, 0.24, 0.24, 0.46, 0.34])
    error[levels < 0.06] += 8
    if facing is not None and ids[0] != 1:
        side = obs[:, :, 0] - obs[:, :, 1]
        direction = np.column_stack((np.cos(facing), np.zeros(len(facing)), -np.sin(facing)))
        confidence = np.where(w[:, :, 0, 2] > 0.08, 1, 0.45)
        error += confidence * 0.62 * (1 - (unit(side) * direction[:, None]).sum(-1))
    path = np.zeros(error.shape, dtype=int)
    scale = np.array([0.105, 0.105, 0.176, 0.176, 0.245, 0.245])[:m]
    for i in range(1, len(points)):
        delta = obs[i - 1, :, None] - obs[i, None]
        # The camera estimates depth less reliably than image-plane travel.
        rel = np.minimum(w[i - 1, :, None], w[i, None]) * [1, 1, 0.35]
        d = np.sqrt(np.sum(rel * delta**2, axis=-1)) / scale
        cost = np.mean(np.minimum(5, d * d), axis=-1) + 0.032 * (1 - np.eye(8))
        scores = error[i - 1, :, None] + cost
        path[i] = np.argmin(scores, axis=0)
        error[i] += scores.min(axis=0)
    choice = [np.argmin(error[-1])]
    for k in range(len(path) - 1, 0, -1):
        choice.append(path[k, choice[-1]])
    choice = np.array(choice[::-1])
    ix = np.arange(len(choice))
    anchor = obs[ix, choice]
    conf = w[ix, choice]
    anchor = fill(anchor, np.mean(conf[..., 0], axis=-1) > 0.06)
    dist = np.sum(np.minimum(w, conf[:, None]) * [1, 1, 0.45] * (obs - anchor[:, None]) ** 2, axis=-1)
    dist = np.sum(dist / scale**2, axis=-1)
    flip = dist[:, 4:] + 0.65 < dist[:, :4]
    use = flip[..., None, None]
    return np.where(use, obs[:, 4:], obs[:, :4]), np.where(use, w[:, 4:], w[:, :4]), int(flip.sum())


def smooth(series, weight, strength):
    # Solve weighted data fidelity + squared second differences with a
    # symmetric pentadiagonal matrix. Low-confidence gaps carry no force.
    n = len(series)
    main = np.full(n, 6.0)
    main[[0, 1, -2, -1]] = [1, 5, 5, 1]
    side = np.full(n, -4.0)
    side[[0, -2]] = -2
    bands = np.array([main, side, np.ones(n)]) * strength
    bands[0] += weight + 1e-8
    return solveh_banded(bands, series * weight, lower=True, check_finite=False)


@dataclass
class Observation:
    t: np.ndarray
    world: np.ndarray
    confidence: np.ndarray
    stats: dict
    facing: np.ndarray | None


def fuse(rows, clip):
    # Source intervals are explicit cuts. Never borrow a hand or a planted
    # shoe from a different shot. Equal-rate resampling is local to a clip.
    start, end = float(clip["start"]), float(clip["end"])
    duration = round(end - start, 6)
    if not 0 <= start or not 0.65 <= duration <= 12:
        raise ValueError("Choose a clip lasting 0.65–12 seconds.")
    data = [row for row in rows if start - 1e-5 <= row["t"] <= end + 1e-5]
    times = np.array([b["t"] for b in data])
    if (
        len(times) < 12
        or np.any(np.diff(times) <= 0)
        or np.max(np.diff(np.r_[start, times, end])) > 0.25
    ):
        raise ValueError(
            "Use a continuous cut with at least 12 observations, without gaps above 250 ms."
        )
    # Count the same number of frames as Math.round on the exported duration.
    # Python rounds exact ties to even, which loses a frame on a 0.75 s cut.
    t = np.linspace(start, end, int(duration * 30 + 0.5) + 1)
    keep = np.min(abs(t[:, None] - times[None]), axis=1) < 0.032
    world, px, scores, valid, meters = [np.stack(x) for x in zip(*(observe(row) for row in data))]
    measured = valid[:, :3].any(1) & (meters > 0)
    if measured.mean() < 0.45:
        raise ValueError("Insufficient metric coverage. Choose a clearer single dancer.")
    scales = blur(median_filter(fill(meters, measured), size=7, mode="nearest"), 2.6)
    scale = np.clip(scales, scales.mean() * 0.54, scales.mean() * 1.84)
    # Blend measured image placement with scale-normalized metric estimates.
    # Very large image errors often come from limbs touching the image border.
    screen = px / scale[:, None, None, None]
    world[:, :3, :, :2] += 0.56 * np.clip(screen[:, :3] - world[:, :3, :, :2], -0.19, 0.19)
    world[:, 3, :, :2] = screen[:, 3]
    weight = np.repeat(scores[:, :, :, None], 3, axis=-1)
    weight[:, 3, :, 2] = 0
    weight[:, :, 0, 2] *= 0.68
    weight[norm(world) > 1.32] = 0
    guide = clip.get("facing")
    facing = np.radians(np.interp(times, *np.array(guide).T)) if guide else None
    changes = 0
    for idx in ([1, 2], [3, 4, 5, 6, 7, 8], [9, 10, 11, 12, 13, 14]):
        x, w, c = track_labels(world, weight, idx, facing)
        world[:, :, idx], weight[:, :, idx] = x, w
        changes += c
    ref = (weight * world).sum(axis=1) / np.maximum(0.001, weight.sum(axis=1))
    ref = median_filter(ref, size=(5, 1, 1), mode="nearest")
    grid = np.zeros((len(t), 15, 3))
    trust = np.zeros_like(grid)
    for iteration in range(3):
        delta = (world - ref[:, None]) / [0.115, 0.115, 0.19]
        robust = weight / (1 + 0.53 * delta**2)
        signal = np.sum(robust * world, axis=1)
        w = robust.sum(axis=1)
        for j in range(15):
            for d in range(3):
                # At other frame rates a resampled point can straddle an absent
                # estimate. Interpolate across that gap, never toward the pelvis.
                weights = w[:, j, d]
                valid_samples = weights > 1e-6
                values = (
                    np.interp(
                        t, times[valid_samples], signal[valid_samples, j, d] / weights[valid_samples]
                    )
                    if valid_samples.any()
                    else np.zeros_like(t)
                )
                conf = np.interp(t, times, w[:, j, d])
                conf[~keep] *= 0.21
                trust[:, j, d] = conf
                strength = (1.72 if j < 5 or j in (9, 10) else 0.82) * (1.65 if d == 2 else 1)
                grid[:, j, d] = smooth(values, conf, strength)
                ref[:, j, d] = np.interp(times, t, grid[:, j, d])
    grid -= grid[:, 9:11].mean(1, keepdims=True)
    if not np.isfinite(grid).all():
        raise ValueError("Ill-conditioned pose")
    guide_radians = np.radians(np.interp(t, *np.array(guide).T)) if guide else None
    stats = dict(
        observed=int(len(times)),
        usable_depth=int(measured.sum()),
        estimates=valid.sum(0).tolist(),
        bilateral_reassignments=changes,
        resampled=int(len(t)),
        occluded_ankles=int((trust[:, 13:15, 0] < 0.32).sum()),
    )
    return Observation(t, grid, trust, stats, guide_radians)
