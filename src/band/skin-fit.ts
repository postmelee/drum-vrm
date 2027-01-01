import { Matrix4, SkinnedMesh, Vector3, type Object3D } from 'three';
import type { VRM, VRMHumanBoneName } from '@pixiv/three-vrm';
import type { TabPart } from './model';
import type { Side } from './human';
import type { addStrings } from './gear/neck';
import { hammerSupport, timeIn } from './motion';
import { handBearings, type HandProfile } from './fret-profile';
import { neutral, shapesFor, poseCost, type GripCheck, type GripShape } from './palm';

type Triangle = [Vector3, Vector3, Vector3];
export type Surfaces = Triangle[][];

/** Minimum signed distance to the full 6 mm bearing segment under a pad.
 * A narrow triangle can fall between even closely spaced point samples.
 * Negative means penetration, Infinity means no projection. */
export function padGap(faces: Triangle[], q: Vector3) {
  const a = q.clone(),
    b = q.clone();
  a.x -= 0.003;
  b.x += 0.003;
  return clearance([a, b], faces);
}

// Capture only triangles driven principally by each selected digit. This works
// for split skin/glove meshes and doesn't rely on model names or axis signs.
export function collectPads(vrm: VRM, side: Side = 'left', digits = ['Index', 'Middle', 'Ring', 'Little']) {
  const bones = new Map<Object3D, number>();
  digits.forEach((digit, i) => {
    const first = digit === 'Thumb' ? 'Metacarpal' : 'Intermediate';
    for (const joint of ['Proximal', first, 'Distal']) {
      const raw = vrm.humanoid.getRawBoneNode((side + digit + joint) as VRMHumanBoneName);
      if (raw) bones.set(raw, i);
    }
  });
  const surfaces: Surfaces = digits.map(() => []);
  const readers: ((m: Matrix4) => void)[] = [];
  vrm.scene.traverse(mesh => {
    if (!(mesh instanceof SkinnedMesh)) return;
    const ids = mesh.skeleton.bones.map(b => bones.get(b) ?? -1);
    if (!ids.some(i => i >= 0)) return;
    const g = mesh.geometry,
      { skinIndex, skinWeight } = g.attributes;
    if (!skinIndex || !skinWeight) return;
    const owner = new Int8Array(skinIndex.count).fill(-1);
    for (let i = 0; i < owner.length; i++) {
      let largest = 0.24;
      for (let j = 0; j < 4; j++) {
        const w = skinWeight.getComponent(i, j);
        if (w > largest) {
          largest = w;
          owner[i] = ids[skinIndex.getComponent(i, j)];
        }
      }
    }
    const points = new Map<number, Vector3>();
    function vertex(i: number) {
      if (!points.has(i)) points.set(i, new Vector3());
      return points.get(i)!;
    }
    const index = (i: number) => (g.index ? g.index.getX(i) : i);
    const count = g.index?.count ?? owner.length;
    for (let i = 0; i + 2 < count; i += 3) {
      const a = index(i),
        b = index(i + 1),
        c = index(i + 2);
      const f =
        owner[a] === owner[b] || owner[a] === owner[c] ? owner[a] : owner[b] === owner[c] ? owner[b] : -1;
      if (f >= 0) surfaces[f].push([vertex(a), vertex(b), vertex(c)]);
    }
    if (!points.size) return;
    const m = new Matrix4();
    readers.push(inverse => {
      mesh.skeleton.update();
      m.multiplyMatrices(inverse, mesh.matrixWorld);
      points.forEach((p, i) => mesh.getVertexPosition(i, p).applyMatrix4(m));
    });
  });
  return (instrument: Object3D) => {
    const inverse = instrument.matrixWorld.clone().invert();
    for (const read of readers) read(inverse);
    return surfaces;
  };
}

/** Orthographic board-normal clearance. Clip the projected wire segment
 * against each triangle's barycentric half planes. Depth is linear over
 * the clipped segment, so one of its endpoints gives the smallest gap. */
export function clearance(line: Vector3[], triangles: Surfaces[number]) {
  let gap = Infinity;
  for (const [a, b, c] of triangles) {
    const x0 = Math.min(a.x, b.x, c.x),
      x1 = Math.max(a.x, b.x, c.x);
    if (x0 > line[line.length - 1].x || x1 < line[0].x) continue;
    const y0 = Math.min(a.y, b.y, c.y),
      y1 = Math.max(a.y, b.y, c.y);
    const dx = b.x - a.x,
      dy = b.y - a.y,
      hx = c.x - a.x,
      hy = c.y - a.y;
    const det = dx * hy - dy * hx;
    if (Math.abs(det) < 1e-12) continue;
    for (let j = 1; j < line.length; j++) {
      const p = line[j - 1],
        q = line[j];
      if (x0 > q.x || x1 < p.x || Math.max(p.y, q.y) < y0 || Math.min(p.y, q.y) > y1) continue;
      const r = ((p.x - a.x) * hy - (p.y - a.y) * hx) / det;
      const s = (dx * (p.y - a.y) - dy * (p.x - a.x)) / det;
      const dr = ((q.x - p.x) * hy - (q.y - p.y) * hx) / det;
      const ds = (dx * (q.y - p.y) - dy * (q.x - p.x)) / det;
      let lo = 0,
        hi = 1;
      for (const [start, delta] of [
        [r, dr],
        [s, ds],
        [1 - r - s, -dr - ds],
      ]) {
        if (delta > 0) lo = Math.max(lo, -start / delta);
        else if (delta < 0) hi = Math.min(hi, -start / delta);
        else if (start < 0) hi = -1;
      }
      if (lo > hi) continue;
      const d = a.z - p.z + r * (b.z - a.z) + s * (c.z - a.z);
      const step = p.z - q.z + dr * (b.z - a.z) + ds * (c.z - a.z);
      gap = Math.min(gap, d + step * (step < 0 ? hi : lo));
    }
  }
  return gap;
}

// A silent centreline can miss the rounded side of a pad by microns.
// Reserve both edges of the vibration envelope near the bearing. Scale
// it down towards the nut and fret crown just like the rendered wire.
function lateralRoom(line: Vector3[], faces: Surfaces, owner: number) {
  let nearest = Infinity;
  const end = line.at(-1)!.x;
  for (const side of [-1, 1]) {
    const edge = line.map(p => {
      const width = 0.00006 + 0.00152 * Math.sin((Math.PI * p.x) / end);
      return new Vector3(p.x, p.y + side * width, p.z + width * 0.3);
    });
    for (const [i, tris] of faces.entries())
      if (i + 1 !== owner) nearest = Math.min(nearest, clearance(edge, tris));
  }
  return nearest;
}

export type PadFit = { shape: GripShape; unwind: number; depth: number[]; slope: number[]; side?: number[]; back?: number; slack?: number[] };
// One entry per first occurrence, scoped to a single measured rig. A new
// grip cannot reuse the old calibration if its approach or release changed.
export type FitCache = Map<number, { signature: string; fit: PadFit; fallback: boolean }>;

export function blankGrip(shape: GripShape = neutral, unwind = 0): PadFit {
  return { shape, unwind, depth: [0, 0, 0, 0], slope: [0, 0, 0, 0] };
}
const clamp = (v: number, limit: number) => Math.max(-limit, Math.min(limit, v));

// Support the hand a little higher while the outer fingers are curved.
// This is also the unweighted wrist pose used between phrases.
export const arched: GripShape = [0.15, 0.042, 0.07, 0.013, -0.004, -0.025, 0.008, -0.06, 0];

// A held outer finger can crowd its neighbour even with clear fingertips.
// Lower and turn the knuckles as a unit. The small yaw opens a path
// for the free finger when the grip changes around the held pad.
const lowered: GripShape = [0.06, 0.048, 0.07, 0.017, -0.004, -0.025, 0.008, 0, -0.16];
// For narrower spacing, roll the palm as well and relax the forearm
// correction. The contact solver still has the last word on both poses.
const rolled: GripShape = [0.045, 0.05, 0.07, 0.016, -0.004, -0.025, 0.008, -0.2, -0.16];

// A long barre can bear the load on the index. Turn the remaining
// knuckles towards the strings, or tuck closer for a wide outer reach.
const longBarre: GripShape = [0.5, 0.048, 0.07, 0.018, 0.005, -0.0245, 0.006, 0.45, 0.21];
const tuckedBarre: GripShape = [0.215, 0.048, 0.07, 0.018, 0.001, -0.025, 0.011, 0.255, 0.28];

// When every fingertip is occupied, turn the palm toward the nut
// and let the pad approach a ringing course on a steeper arc.
const overOpen: GripShape = [0, 0.042, 0.07, 0.021, -0.004, -0.025, 0.008, 0, -0.18];

/** Calibrate each distinct grip once. Include open strings, since they
 * constrain the rest of the hand even when their fingers are free. */
export function fitPads(
  read: ReturnType<typeof collectPads>,
  root: Object3D,
  instrument: Object3D,
  wire: ReturnType<typeof addStrings>,
  part: TabPart,
  offsets: PadFit[],
  pose: (time: number) => void,
  inspect: () => GripCheck,
  overlaps?: (faces: Surfaces) => number,
  memory?: FitCache,
  profile?: HandProfile,
) {
  const cache = new Map<string, PadFit>();
  let fallback = 0,
    attempts = 0;
  for (const [i, f] of part.frames.entries()) {
    // A silent target has no sounding course to keep a curled finger
    // clear of the rest of the neck. Check the preceding open strings
    // during the approach as well.
    const previous = part.frames[i - 1];
    const open =
      previous && previous.end >= f.time - 0.02
        ? previous.notes.filter(n => !n.fret && !n.dead).map(n => n.string)
        : [];
    // Strings get farther apart toward the bridge and frets get
    // farther apart toward the nut. Include the far end of a released
    // slide while the starting grip still supports all its courses.
    const slideEnd = f.end - Math.min(0.0001, (f.end - f.time) * 0.02);
    const entrance = f.notes.some(n => n.into && n.fret);
    const release =
      f.notes.some(n => n.slide === 3 || n.slide === 4) && timeIn(part.frames, slideEnd).move === 0;
    // A bend can move just one pad of a chord across a skin fold.
    // Only score samples that still belong to the loaded grip.
    const phases: number[] = [];
    if (f.notes.length > 1 && f.notes.some(n => n.bend.length)) {
      for (let j = 1; j < 8; j++) {
        const t = f.time + (f.end - f.time) * j / 8;
        if (!timeIn(part.frames, t).move) phases.push(j / 8);
      }
    }
    const support = hammerSupport(previous, f);
    const key = JSON.stringify([
      support && [support.string, support.fret, support.finger],
      f.position,
      release,
      phases,
      open,
      f.notes.map(n => [n.string, n.fret, n.finger, n.into, n.slide, n.dead, n.vibrato, n.bend]),
    ]);
    const prev = cache.get(key);
    if (prev) {
      offsets[i] = prev;
      continue;
    }
    const signature = memory ? JSON.stringify([previous, f, part.frames[i + 1]]) : '';
    const fitted = memory?.get(i);
    if (fitted && fitted.signature === signature) {
      offsets[i] = fitted.fit;
      cache.set(key, fitted.fit);
      if (fitted.fallback) fallback++;
      continue;
    }
    const targets = [1, 2, 3, 4].map(j =>
      f.notes.filter(n => n.finger === j).sort((a, b) => a.string - b.string),
    );
    // Fret on the edge of the pad when a neighbouring course is
    // ringing beyond this stop. The wire itself never moves sideways.
    const side = targets.map(notes => {
      if (notes.length !== 1 || !profile) return 0;
      const n = notes[0];
      const risk = (other: number) => f.notes.some(m =>
        m.string === other && m.finger !== n.finger && (!m.dead || n.dead) && m.fret < n.fret);
      return (Number(risk(n.string + 1)) - Number(risk(n.string - 1))) *
        (0.00055 + 0.00125 * profile.wide);
    });
    const muted = f.notes.length > 1 && f.notes.every(n => n.dead);
    const mayRoll = side.some(Boolean);
    // Fret crowns cause sharper changes in pad depth during slides.
    for (let j = 1; j <= 32; j++) {
      if (entrance) phases.push(j / 128);
      if (release) phases.push(0.75 + j / 128);
    }
    const sample = (time = f.time) => {
      pose(time);
      root.updateMatrixWorld(true);
      return read(instrument);
    };
    let cost = Infinity,
      selected = blankGrip();
    // Try a less flexed wrist, then a smaller correction. Preserve the
    // loaded barre support and all alternatives for difficult reaches.
    const candidates = shapesFor(f).map(shape => ({ shape, unwind: 0 }));
    if (targets.every(notes => notes.length <= 1))
      candidates.unshift({ shape: neutral, unwind: 1 }, { shape: neutral, unwind: 0.56 });
    else if (targets.some(notes => notes.length > 1 && notes.at(-1)!.string - notes[0].string > 1))
      candidates.unshift({ shape: longBarre, unwind: 0 }, { shape: tuckedBarre, unwind: 0 });
    if (open.length && targets.every(notes => notes.length === 1))
      candidates.push({ shape: overOpen, unwind: 0.56 });
    if (profile) {
      const extra = handBearings(profile, targets.some(a => a.length > 1), f.notes.some(n => !n.fret));
      if (profile.wide > 0.5) candidates.unshift(...extra);
      else candidates.push(...extra);
    }
    const choices = candidates.map(c => ({ ...c, guard: false }));
    let triedArch = false;
    for (let k = 0; k < choices.length; k++) {
      const { shape, unwind, guard } = choices[k];
      attempts++;
      const fit = (offsets[i] = blankGrip(shape, unwind));
      if (guard) fit.side = side;
      let best = Infinity,
        choice = blankGrip(shape, unwind);
      // Fit the pad depths and equalise pressure at either end of a barre.
      for (let step = 0; step < 12; step++) {
        const faces = sample();
        let worst = 0,
          loss = 0;
        const current = { shape, unwind, depth: fit.depth.slice(), slope: fit.slope.slice(), back: fit.back, side: fit.side };
        // Move the thumb on the far side only. Its pad thickness and
        // projection have no fixed relation to the length of the index.
        if (profile) {
          const { thumb } = inspect();
          if (Number.isFinite(thumb)) {
            const miss = thumb - 0.00018;
            loss += miss * miss * 0.25;
            worst = Math.max(worst, Math.abs(miss) * 0.3);
            fit.back = clamp((fit.back ?? 0) + 0.9 * miss, 0.012);
          }
        }
        for (const [j, notes] of targets.entries()) {
          if (!notes.length) continue;
          const gaps = notes.map(n => padGap(faces[j], wire.pads[n.string - 1]));
          const valid = gaps.filter(Number.isFinite);
          loss += 0.002 * (notes.length - valid.length);
          if (!valid.length) continue;
          const correction = (Math.min(...valid) + Math.max(...valid)) * 0.5;
          worst = Math.max(worst, ...valid.map(Math.abs));
          loss += valid.reduce((v, x) => v + x * x, 0);
          const gain = step < 3 ? 0.78 : step < 7 ? 0.43 : 0.23;
          fit.depth[j] = clamp(fit.depth[j] - gain * correction, profile ? 0.008 : 0.0055);
          if (valid.length === notes.length && notes.length > 1) {
            const tilt = valid[0] - valid.at(-1)!;
            fit.slope[j] = clamp(fit.slope[j] + gain * tilt, profile ? Math.min(0.014, profile.digit * 0.21) : 0.005);
          }
        }
        if (loss < best) {
          best = loss;
          choice = current;
        }
        if (worst < 0.00007) break;
      }
      offsets[i] = choice;
      const faces = sample();
      let crossed = 0,
        reserve = 0,
        gap = 0;
      for (const n of f.notes) {
        if (n.finger > 0) {
          const pad = padGap(faces[n.finger - 1], wire.pads[n.string - 1]);
          gap = Math.max(gap, Math.abs(pad));
        }
        if (n.dead) continue;
        const line = wire.speakingSurface(n.string, n.fret + part.capo > 0);
        for (const [j, tris] of faces.entries())
          if (j + 1 !== n.finger) crossed = Math.min(crossed, clearance(line, tris));
        if (profile && f.notes.length > 1 && !crossed)
          reserve = Math.min(reserve, lateralRoom(line, faces, n.finger));
      }
      let drag = 0;
      for (const string of open) {
        const line = wire.speakingSurface(string, false);
        const landing = f.notes.find(n => n.string === string)?.finger;
        for (const [j, tris] of faces.entries())
          if (j + 1 !== landing) drag = Math.min(drag, clearance(line, tris) - 0.00025);
      }
      let penalty = poseCost(inspect(), gap, crossed) - drag * 5000 + Math.min(1.5, -reserve * 1500);
      if (!guard && mayRoll && (reserve < 0 || crossed < 0 || muted)) {
        choices.splice(k + 1, 0, { shape, unwind, guard: true });
        if (muted) penalty += 0.18;
      }
      // A good pad fit can still fold a free digit into a loaded one.
      // Try a small roll first, then the other normal alternatives. A
      // hard wire obstruction still outweighs any finger preference.
      if (overlaps && penalty < cost && overlaps(faces)) {
        penalty += 3;
        if (!triedArch && targets.every(notes => notes.length <= 1)) {
          choices.splice(k + 1, 0, { shape: arched, unwind: 1, guard: false }, { shape: arched, unwind: 0.77, guard: false });
          // Try the lower bearings only after the normal poses failed.
          // Clear grips finish the search early and never change.
          if (targets.some(notes => !notes.length))
            choices.push({ shape: lowered, unwind: 0.9, guard: false }, { shape: rolled, unwind: 0, guard: false });
          triedArch = true;
        }
      }
      if (phases.length && penalty < cost) {
        // A successful attack can still run into another course partway
        // through a slide or bend. Score the worst point, not the sum.
        let risk = 0;
        for (const phase of phases) {
          if (penalty + risk >= cost) break;
          const t = Math.min(slideEnd, f.time + (f.end - f.time) * phase);
          const projected = sample(t);
          let obstruction = 0,
            miss = 0;
          for (const n of f.notes) {
            if (n.finger > 0)
              miss = Math.max(miss, Math.abs(padGap(projected[n.finger - 1], wire.pads[n.string - 1])));
            if (n.dead) continue;
            const line = wire.speakingSurface(n.string, n.fret + part.capo > 0);
            for (const [j, tris] of projected.entries())
              if (j + 1 !== n.finger) obstruction = Math.min(obstruction, clearance(line, tris) - 0.0002);
          }
          risk = Math.max(risk, poseCost(inspect(), miss, obstruction));
        }
        penalty += risk;
      }
      if (penalty < cost) {
        selected = choice;
        cost = penalty;
      }
      if (!cost) break;
    }
    if (cost > 0) fallback++;
    offsets[i] = selected;
    cache.set(key, selected);
    memory?.set(i, { signature, fit: selected, fallback: cost > 0 });
  }
  return { shapes: cache.size, attempts, fallback };
}
