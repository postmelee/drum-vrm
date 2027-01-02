"""Match the measured trunk to the rig's distributed thoracic bend."""

import numpy as np
from scipy.spatial.transform import Rotation

from arms import apply, rotate, rad
from fusion import unit, blur


def directions(hip_yaw, state):
    tilt, bank, lean, roll, yaw = state.T
    base = rotate(1, hip_yaw) @ rotate(2, bank) @ rotate(0, tilt)
    chest = rotate(1, yaw) @ rotate(2, roll) @ rotate(0, lean)
    # The three joints share a single relative rotation in the playback rig.
    arc = Rotation.from_matrix(base.transpose(0, 2, 1) @ chest).as_rotvec()
    middle = 0.15 * Rotation.from_rotvec(arc * 0.39).as_matrix()[:, :, 1]
    middle += 0.145 * Rotation.from_rotvec(arc * 0.75).as_matrix()[:, :, 1]
    spine = base[:, :, 1] * 0.105 + apply(base, middle) + chest[:, :, 1] * 0.075
    return np.column_stack((unit(spine), chest[:, :, 0], base[:, :, 0]))


def fit_spine(points, hip_yaw, tilt, bank, lean, roll, yaw):
    """Damped Gauss-Newton on orientation vectors so wrapping a turn costs nothing."""
    prior = np.column_stack([tilt, bank, lean, roll, yaw])
    state = prior.copy()
    target = np.column_stack(
        [
            unit(points[:, 3:5].mean(1) - points[:, 9:11].mean(1)),
            unit(points[:, 3] - points[:, 4]),
            unit(points[:, 9] - points[:, 10]),
        ]
    )
    confidence = np.repeat([1.0, 0.275, 0.19], 3)
    regular = np.diag([0.054, 0.068, 0.075, 0.09, 0.11])
    span = rad([27, 14, 23, 18, 16])
    limit = rad([[-44, -39, -60, -49, -83], [93, 39, 110, 49, 83]])
    for _ in range(4):
        reference = directions(hip_yaw, state)
        error = reference - target
        jac = np.stack(
            [(directions(hip_yaw, state + d) - reference) * 1e4 for d in np.eye(5) * 1e-4], axis=-1
        )
        # A foreshortened shoulder line may momentarily invert. Downweight
        # outliers and keep the pre-unwrapped pelvis turn as the reference.
        w = confidence / (1 + (error / 0.38) ** 2)
        j = jac.transpose(0, 2, 1) * w[:, None, :]
        gradient = apply(j, error) + (state - prior) @ regular
        step = np.linalg.solve(j @ jac + regular, gradient[..., None])[..., 0]
        correction = blur(state - prior - 0.83 * step, 0.73)
        state = prior + np.clip(correction, -span, span)
        state[:, 4] -= hip_yaw
        state = np.clip(state, *limit)
        state[:, 4] += hip_yaw
    return state.T
