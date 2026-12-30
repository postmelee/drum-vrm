"""Fit a continuous five-angle shoulder and elbow chain, with a fixed forearm length."""

import numpy as np
from scipy.optimize import minimize

from fusion import blur, norm, unit

rad = np.radians
deg = np.degrees


def rotate(axis, a):
    a = np.asarray(a)
    s, c = np.sin(a), np.cos(a)
    r = np.zeros(a.shape + (3, 3))
    i, j = (axis + 1) % 3, (axis + 2) % 3
    r[..., axis, axis] = 1
    r[..., i, i] = r[..., j, j] = c
    r[..., i, j] = -s
    r[..., j, i] = s
    return r


def apply(rotation, p):
    return (rotation @ p[..., None])[..., 0]


def dot(a, b):
    return (a * b).sum(-1)


def arm(side, pitch, roll, yaw, upper, lower):
    # Match elbow direction AND offset to the wrist. The sweep is redundant
    # on purpose. A straight outstretched arm can pass the singularity of
    # a two-angle shoulder without swapping poles in the next frame.
    s = side
    upper = unit(upper)
    lower = unit(lower)
    unroll = rotate(2, -roll)
    elbow = apply(unroll, upper)
    out = np.arcsin(np.clip(s * elbow[:, 0], -1, 1))
    reach = pitch + np.arctan2(elbow[:, 2], -elbow[:, 1])
    reach = np.where(reach < rad(-92), reach + 2 * np.pi, reach)
    alt = (reach > rad(212)) | (out > rad(50)) & (abs(reach) > rad(108))
    out = np.where(alt, np.pi - out, out)
    reach = np.where(alt, reach - np.pi, reach)
    hand = apply(rotate(2, -s * out) @ rotate(0, reach - pitch) @ unroll, lower)
    swivel = np.arctan2(-s * hand[:, 0], hand[:, 2])
    fold = np.arccos(np.clip(dot(upper, lower), -1, 1))
    seed = np.column_stack((reach, out, fold, swivel, np.zeros(len(pitch))))
    seed[:, 3] = np.where(fold < 0.31, 0.3, seed[:, 3])
    seed = blur(seed, 0.92)
    bounds = np.radians([[-95, 220], [-49, 184], [2, 149], [-120, 143], [-64, 65]])
    preferred = rad([12, 22, 64, 19, 0])
    bias = np.array([0.003, 0.0015, 0.002, 0.005, 0.022])
    stiffness = np.array([0.026, 0.029, 0.022, 0.029, 0.058])
    acceleration = np.array([0.24, 0.28, 0.19, 0.31, 0.56])
    bank = rotate(2, roll)
    heading = rotate(1, yaw)
    undo = heading.transpose(0, 2, 1)

    # Suppress isolated detector reversals in the world frame. A moving
    # torso can compound the apparent speed of a local shoulder turn.
    # The soft hinge costs nothing below the per-sample travel budget.
    def hinge(d, limit, strength):
        excess = np.maximum(0, norm(d) - limit)
        return strength * np.sum(excess**2), strength * unit(d) * excess[:, None]

    def fk(x):
        lift, offset, bend, twist, sweep = x.T
        a = rotate(1, s * sweep) @ bank
        b = a @ rotate(0, pitch - lift)
        c = b @ rotate(2, s * offset)
        d = c @ rotate(1, -s * twist)
        u = -d[:, :, 1]
        v = -(d @ rotate(0, -bend))[:, :, 1]
        return a, b, d, u, v

    def objective(flat):
        x = flat.reshape((-1, 5))
        a, b, d, u, v = fk(x)
        # Angular velocity axes expressed in the torso frame provide a cheap
        # analytic Jacobian. Twist leaves the elbow unchanged.
        du = u - upper
        dv = v - lower
        wrist = du + 0.26 / 0.305 * dv
        f = np.sum(0.61 * du**2 + 0.42 * dv**2 + 0.57 * wrist**2)
        g = np.cross(v, 0.42 * dv + 0.57 * 0.26 / 0.305 * wrist)
        trace = apply(heading, 0.305 * u + 0.26 * v)
        shift = np.diff(trace, axis=0)
        cost, velocity_grad = hinge(shift, 0.223, 17.0)
        impulse, acc_grad = hinge(np.diff(shift, axis=0), 0.104, 10.0)
        f += cost + impulse
        velocity_grad[1:] += acc_grad
        velocity_grad[:-1] -= acc_grad
        force = np.zeros_like(trace)
        force[1:] += velocity_grad
        force[:-1] -= velocity_grad
        local = apply(undo, force)
        g += np.cross(v, 0.26 * local)
        h = np.cross(u, 0.61 * du + 0.57 * wrist + 0.305 * local) + g
        jac = np.column_stack(
            (
                -dot(h, a[:, :, 0]),
                s * dot(h, b[:, :, 2]),
                -dot(g, d[:, :, 0]),
                s * dot(h, u),
                s * h[:, 1],
            )
        )
        diff = x - preferred
        speed = np.diff(x, axis=0)
        acc = np.diff(speed, axis=0)
        f += np.sum(diff**2 * bias) + np.sum(speed**2 * stiffness) + np.sum(acc**2 * acceleration)
        jac += diff * bias
        excess, limit_grad = hinge(speed, 0.475, 2.4)
        f += excess
        v = speed * stiffness + limit_grad
        v[1:] += acc * acceleration
        v[:-1] -= acc * acceleration
        jac[1:] += v
        jac[:-1] -= v
        return f * 0.5, jac.ravel()

    best = minimize(
        objective,
        seed.ravel(),
        bounds=np.tile(bounds, (len(seed), 1)),
        jac=True,
        method="L-BFGS-B",
        options={"maxiter": 180, "ftol": 3e-9},
    )
    if not np.isfinite(best.fun):
        raise ValueError("Arm fit failed")
    angles = best.x.reshape((-1, 5))
    *_, u, v = fk(angles)
    wrist_error = norm(0.305 * (u - upper) + 0.26 * (v - lower))
    result = np.insert(deg(angles), 4, np.clip(-0.24 * deg(np.gradient(angles[:, 2])), -10, 12), axis=1)
    return result, wrist_error
