import * as THREE from 'three';
import { V } from './hardware';
import { wireMesh } from './wire';

export interface Platform {
  halfWidth: number;
  front: number;
  back: number;
  top: number;
}

const radius = 0.00345;
const fps = 30;
const substeps = 4;
const dt = 1 / (fps * substeps);
const legs = 48;
const last = 3 * legs;
const stride = last + 3;

/** Conservative shoe capsules follow the planted stance of PlayerRig.begin.
 * The radius includes the 16 mm stance variation and space for interpolation
 * between cable links. No avatar-specific mesh or bone name is required. */
function shoeCapsules(root: THREE.Object3D) {
  return [-1, 1].map(sign => {
    const ankle = V(0.17 * sign, 0, sign * 0.086 - 0.035);
    const along = V(sign * Math.sin(0.18), 0, Math.cos(0.18));
    const heel = root.localToWorld(ankle.clone().addScaledVector(along, -0.04));
    const toe = root.localToWorld(ankle.addScaledVector(along, 0.155));
    const dx = toe.x - heel.x,
      dz = toe.z - heel.z;
    return { heel, dx, dz, inverse: 1 / (dx * dx + dz * dz) };
  });
}

/** Place slack on the deck, away from the player's heels. Past this initial
 * condition the cable is driven only by contact, gravity and moving sockets. */
function initialRoute(
  a: THREE.Vector3,
  b: THREE.Vector3,
  ground: number,
  seed: number,
  player?: THREE.Object3D,
  platform?: Platform,
) {
  const s = Math.sin(seed * 41.33);
  const left = player
    ? player.localToWorld(V(-0.47, 0, 0.19)).setY(ground)
    : a
        .clone()
        .setY(ground)
        .add(V(-0.29, 0, 0.085));
  const turn = player ? player.localToWorld(V(-0.52, 0, -0.39)).setY(ground) : left;
  const right = b
    .clone()
    .setY(ground)
    .add(V(0, 0, 0.23));
  const across = right.clone().sub(turn).setY(0);
  const transverse = V(across.z, 0, -across.x).normalize();
  const bulge = Math.min(0.3 + 0.055 * s, 0.35 * across.length());
  // If the direct path crosses the front of a riser, start outside
  // its corner instead of projecting an initially tangled chain through it.
  const around =
    platform &&
    Math.abs(turn.x) < platform.halfWidth &&
    left.z > platform.front &&
    Math.abs(right.x) > platform.halfWidth &&
    right.z < platform.front;
  const floorPath = [];
  if (around) {
    const side = Math.sign(right.x);
    if (player && side > 0 && turn.z < platform.front + 0.06) {
      // No aisle between heels and riser. Keep the lead in front of the shoes.
      turn.copy(player.localToWorld(V(-0.33, 0, 0.44))).setY(ground);
      floorPath.push(
        player.localToWorld(V(0.24, 0, 0.43)).setY(ground),
        player.localToWorld(V(0.55, 0, 0.15)).setY(ground),
      );
    } else {
      turn.z = Math.max(turn.z, platform.front + 0.11);
      floorPath.push(V(side * (platform.halfWidth - 0.19), ground, platform.front + 0.14));
    }
    floorPath.push(
      V(side * (platform.halfWidth + 0.28), ground, platform.front + 0.1),
      V(side * (platform.halfWidth + 0.37), ground, platform.front - 0.22),
    );
  } else {
    floorPath.push(
      turn.clone().addScaledVector(across, 0.29).addScaledVector(transverse, bulge),
      turn
        .clone()
        .addScaledVector(across, 0.7)
        .addScaledVector(transverse, -0.7 * bulge),
    );
  }
  const curve = new THREE.CatmullRomCurve3([
    a,
    a.clone().add(V(-0.035, -0.35 * (a.y - ground), 0.01)),
    left.clone().add(V(0.12, 0.07, -0.025)),
    left,
    ...(player ? [turn] : []),
    ...floorPath,
    right,
    right.clone().add(V(0, 0.09, -0.13)),
    b.clone().add(V(0, -0.4 * (b.y - ground), 0.018)),
    b,
  ]);
  return { line: curve.getSpacedPoints(legs), length: curve.getLength() };
}

/** Fixed-step position-based dynamics. The solver advances four times per
 * stored frame, including a warm start. Sampling never advances its state. */
export function cableTrajectory(
  duration: number,
  source: (t: number) => THREE.Vector3,
  end: THREE.Vector3,
  floor: number,
  seed: number,
  player?: THREE.Object3D,
  platform?: Platform,
) {
  if (!Number.isFinite(duration) || duration < 0 || duration > 600) throw Error('Invalid cable duration');
  const ground = floor + radius,
    frames = Math.ceil(duration * fps);
  const sockets = Array.from({ length: frames + 1 }, (_, i) => source(Math.min(i / fps, duration)).clone());
  const shoes = player ? shoeCapsules(player) : [];
  const route = initialRoute(sockets[0], end, ground, seed, player, platform);
  const rest = route.length / legs;
  const samples = new Float32Array((frames + 1) * stride);
  const p = new Float64Array(stride);
  route.line.forEach((v, i) => v.toArray(p, i * 3));
  end.toArray(p, last);
  const prior = p.slice();
  const pin = new THREE.Vector3();

  function step() {
    pin.toArray(p);
    for (let i = 3; i < last; i += 3) {
      const x = p[i],
        y = p[i + 1],
        z = p[i + 2];
      const onGround = y <= ground + 0.0001;
      const retention = onGround ? 0.62 : 0.993;
      p[i] += retention * (x - prior[i]);
      p[i + 1] += 0.993 * (y - prior[i + 1]) - 9.81 * dt * dt;
      p[i + 2] += retention * (z - prior[i + 2]);
      prior[i] = x;
      prior[i + 1] = y;
      prior[i + 2] = z;
    }
    // Soft lower bound on the chord across a bend. A folded cable
    // straightens locally without imposing an arbitrary resting curve.
    for (let i = 0; i < last - 3; i += 3) {
      const j = i + 6;
      const x = p[j] - p[i],
        y = p[j + 1] - p[i + 1],
        z = p[j + 2] - p[i + 2];
      const length2 = x * x + y * y + z * z;
      const min = 1.954 * rest;
      if (length2 >= min * min) continue;
      const d = 0.22 * (1 - min / Math.sqrt(length2 + 1e-15));
      if (i) {
        p[i] += x * d;
        p[i + 1] += y * d;
        p[i + 2] += z * d;
      }
      if (j < last) {
        p[j] -= x * d;
        p[j + 1] -= y * d;
        p[j + 2] -= z * d;
      }
    }
    for (let pass = 0; pass < 14; pass++) {
      // Sweep in both directions. The two endpoints have zero inverse mass.
      const step = pass % 2 ? -3 : 3;
      for (let i = step > 0 ? 0 : last - 3; i >= 0 && i < last; i += step) {
        const j = i + 3;
        const x = p[j] - p[i],
          y = p[j + 1] - p[i + 1],
          z = p[j + 2] - p[i + 2];
        const stretch = 1 - rest / Math.sqrt(x * x + y * y + z * z + 1e-15);
        const d = i && j < last ? stretch * 0.5 : stretch;
        if (i) {
          p[i] += x * d;
          p[i + 1] += y * d;
          p[i + 2] += z * d;
        }
        if (j < last) {
          p[j] -= x * d;
          p[j + 1] -= y * d;
          p[j + 2] -= z * d;
        }
      }
      for (let i = 3; i < last; i += 3) {
        // The head protrudes 12 mm from the cabinet. Reserve a shallow wedge
        // at the plug to allow either direction of inward cabinet yaw.
        if (i >= last - 42 && Math.abs(p[i] - end.x) < 0.39)
          p[i + 2] = Math.max(p[i + 2], end.z - 0.005 + 0.145 * Math.abs(p[i] - end.x));
        if (p[i + 1] < ground + 0.18) {
          for (const { heel, dx, dz, inverse } of shoes) {
            const qx = p[i] - heel.x,
              qz = p[i + 2] - heel.z;
            const along = Math.max(0, Math.min(1, (qx * dx + qz * dz) * inverse));
            const x = qx - along * dx,
              z = qz - along * dz;
            const d2 = x * x + z * z;
            if (d2 < 0.108 * 0.108) {
              const push = 0.108 / Math.sqrt(d2 + 1e-15) - 1;
              p[i] += x * push;
              p[i + 2] += z * push;
            }
          }
        }
        if (platform && p[i + 1] < platform.top) {
          const offset = 0.04;
          const side = platform.halfWidth + offset - Math.abs(p[i]);
          const front = platform.front + offset - p[i + 2],
            back = p[i + 2] - platform.back + offset;
          if (side > 0 && front > 0 && back > 0) {
            if (side < front && side < back) p[i] += p[i] < 0 ? -side : side;
            else p[i + 2] += front < back ? front : -back;
          }
        }
        if (p[i + 1] >= ground) continue;
        const depth = ground - p[i + 1];
        p[i + 1] = ground;
        // Coulomb-like projection bounded by normal correction.
        const dx = prior[i] - p[i],
          dz = prior[i + 2] - p[i + 2];
        const friction = Math.min(1, (0.65 * depth) / Math.sqrt(dx * dx + dz * dz + 1e-15));
        p[i] += dx * friction;
        p[i + 2] += dz * friction;
      }
    }
  }

  pin.copy(sockets[0]);
  for (let i = 0; i < 180; i++) step();
  samples.set(p);
  for (let frame = 1; frame <= frames; frame++) {
    for (let j = 1; j <= substeps; j++) {
      pin.lerpVectors(sockets[frame - 1], sockets[frame], j / substeps);
      step();
    }
    samples.set(p, frame * stride);
  }

  const line = Array.from({ length: legs + 1 }, () => new THREE.Vector3());
  function evaluate(t: number) {
    const time = THREE.MathUtils.clamp(t, 0, duration);
    const frame = Math.min(Math.floor(time * fps), frames);
    const first = frame * stride,
      next = Math.min(frame + 1, frames) * stride;
    const fraction = frame === frames ? 0 : (time * fps - frame) / Math.min(1, duration * fps - frame);
    for (let i = 0; i <= legs; i++) {
      line[i].fromArray(samples, first + i * 3).lerp(pin.fromArray(samples, next + i * 3), fraction);
    }
    // Keep sub-frame shutter samples attached to the exact posed connector.
    pin.subVectors(source(t), line[0]);
    for (let i = 0; i < 6; i++) {
      line[i].addScaledVector(pin, 1 - i / 6);
      if (i) line[i].y = Math.max(line[i].y, ground);
    }
    line[legs].copy(end);
    return line;
  }
  return { evaluate, rest, ground };
}

export function createCable(
  duration: number,
  start: (t: number) => THREE.Vector3,
  end: THREE.Vector3,
  floor: number,
  seed: number,
  player?: THREE.Object3D,
  platform?: Platform,
) {
  const route = (socket: THREE.Vector3) =>
    cableTrajectory(duration, start, socket, floor, seed, player, platform);
  let path = route(end);
  const line = Array.from({ length: 2 * legs + 1 }, () => new THREE.Vector3());
  const material = new THREE.MeshStandardMaterial({ color: 0x181822, roughness: 0.39 });
  const { mesh, write } = wireMesh(1, line.length, 7, material);
  mesh.name = 'Instrument cable';
  mesh.castShadow = mesh.receiveShadow = true;
  const root = new THREE.Group();
  root.add(mesh);
  function update(t: number) {
    const points = path.evaluate(t);
    // Catmull–Rom at half steps, clamped above the stage plane.
    for (let i = 0; i < legs; i++) {
      line[2 * i].copy(points[i]);
      const mid = line[2 * i + 1]
        .addVectors(points[i], points[i + 1])
        .multiplyScalar(0.5625)
        .addScaledVector(points[Math.max(0, i - 1)], -0.0625)
        .addScaledVector(points[Math.min(legs, i + 2)], -0.0625);
      mid.y = Math.max(mid.y, path.ground);
    }
    line[2 * legs].copy(points[legs]);
    write(0, line, radius);
  }
  update(0);
  // Keep the existing tube and material. Recompute the rest route, shoe
  // contacts and moving pins in the new frame before the next stage sample.
  function reroute(socket: THREE.Vector3) {
    path = route(socket);
  }
  return { root, update, reroute };
}
